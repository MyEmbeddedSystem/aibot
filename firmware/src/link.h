// Kết nối MQTT. IP của PC hay đổi nên không ghi cứng: PC phát gói UDP "aibot-mqtt" mỗi 2 giây,
// ESP nghe được thì nối tới địa chỉ đã gửi gói đó.
#pragma once
#include <ESP8266WiFi.h>
#include <PubSubClient.h>
#include <WiFiUdp.h>

#include "script.h"

const uint16_t BEACON_PORT = 4210, MQTT_PORT = 1883;
const char BEACON[] = "aibot-mqtt";
const char *const TOPIC_SCRIPT = "aibot/script", *const TOPIC_STOP = "aibot/stop", *const TOPIC_SPI = "aibot/spi";
const char *const TOPIC_DONE = "aibot/done", *const TOPIC_ONLINE = "aibot/online", *const TOPIC_INFO = "aibot/info";

WiFiUDP beacon;
WiFiClient tcp;
PubSubClient mqtt(tcp);
IPAddress brokerIp;
unsigned long beaconAt = 0, triedAt = 0;

void onMqtt(char *topic, uint8_t *payload, unsigned int length) {
  if (!strcmp(topic, TOPIC_STOP)) {
    stopScript();
  } else if (!strcmp(topic, TOPIC_SPI)) {
    char text[12] = "";
    memcpy(text, payload, min(length, (unsigned int)sizeof(text) - 1));
    spiHz = constrain(atol(text), 500000L, 20000000L);
    wakeDisplay();
  } else if (!strcmp(topic, TOPIC_SCRIPT)) {
    static Script next;  // quá lớn để đặt trên stack
    if (parseScript(payload, length, next)) queueScript(next);
  }
}

void beginLink() {
  beacon.begin(BEACON_PORT);
  tcp.setTimeout(1500);
  mqtt.setBufferSize(1536);
  mqtt.setSocketTimeout(2);
  mqtt.setCallback(onMqtt);
  onScriptDone = [](long id) { mqtt.publish(TOPIC_DONE, String(id).c_str()); };
}

void updateLink() {
  while (beacon.parsePacket()) {
    char data[sizeof(BEACON)] = "";
    beacon.read(data, sizeof(data) - 1);
    if (strcmp(data, BEACON)) continue;
    beaconAt = millis();
    if (!mqtt.connected()) brokerIp = beacon.remoteIP();
  }
  if (mqtt.loop()) return;
  // connect() chặn vòng lặp: chỉ thử khi PC đang phát tín hiệu và xe đứng yên
  if (!beaconAt || millis() - beaconAt > 6000 || millis() - triedAt < 3000 || moving()) return;
  triedAt = millis();
  mqtt.setServer(brokerIp, MQTT_PORT);
  if (!mqtt.connect("aibot", "aibot", MQTT_PASS, TOPIC_ONLINE, 0, true, "0")) return;
  mqtt.subscribe(TOPIC_SCRIPT);
  mqtt.subscribe(TOPIC_STOP);
  mqtt.subscribe(TOPIC_SPI);
  mqtt.publish(TOPIC_ONLINE, "1", true);
  const String info = "ip " + WiFi.localIP().toString() + ", chay " + millis() / 1000 + "s, reset: " +
                      ESP.getResetReason() + ", heap " + ESP.getFreeHeap();
  mqtt.publish(TOPIC_INFO, info.c_str(), true);
}
