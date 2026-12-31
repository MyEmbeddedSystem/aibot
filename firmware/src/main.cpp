// AI Bot: nhận kịch bản qua MQTT để đổi màn hình và cử động tại chỗ; giữ WiFi + OTA.
// Nối dây: docs/WIRING.md.
#include <Arduino.h>
#include <ArduinoOTA.h>
#include <ESP8266WiFi.h>
#include <WiFiManager.h>

#include "scenes.h"
#ifdef MOTOR_TEST
#include "motortest.h"
#else
#include "link.h"
#endif

const char *AP_NAME = "ESP12S-Setup";
const char *AP_PASS = "12345678";
const char *HOSTNAME = "esp12s";
const unsigned long LOST_WIFI_MS = 30000;

WiFiManager wm;
unsigned long lastConnectedAt = 0;
bool otaErrorShown = false;
unsigned long otaErrorAt = 0;

void stopAll() {
#ifdef MOTOR_TEST
  stopMotors();
#else
  stopScript();
#endif
}

// Thử WiFi đã lưu; không được thì phát AP và mở trang http://192.168.4.1
void connectWifi() {
  stopAll();  // hàm này chặn vòng lặp, không để motor chạy tiếp
  showMessage("AI BOT", "Dang ket noi WiFi...");
  while (!wm.autoConnect(AP_NAME, AP_PASS)) {
    Serial.println("Chua ket noi duoc, thu lai WiFi da luu...");
    showMessage("AI BOT", "Thu lai WiFi...");
  }
  lastConnectedAt = millis();
  Serial.printf("Da ket noi: %s, IP: %s\n", WiFi.SSID().c_str(), WiFi.localIP().toString().c_str());
}

void setupOta() {
  ArduinoOTA.setHostname(HOSTNAME);
  ArduinoOTA.setPassword(OTA_PASS);
  ArduinoOTA.onStart([]() {
    stopAll();
    showMessage("OTA", "Dang nap code...");
  });
  ArduinoOTA.onProgress([](unsigned int done, unsigned int total) {
    if (total >= 100) tft.fillRect(12, 150, done / (total / 100) * 2, 20, ST77XX_GREEN);
  });
  ArduinoOTA.onEnd([]() { showMessage("OTA", "Xong, khoi dong lai"); });
  ArduinoOTA.onError([](ota_error_t e) {
    Serial.printf("OTA: loi %u\n", e);
    showMessage("OTA", "Loi " + String(e));
    otaErrorShown = true;
    otaErrorAt = millis();
  });
  ArduinoOTA.begin();
}

void setup() {
  digitalWrite(MOTOR_STBY_PIN, LOW);
  pinMode(MOTOR_STBY_PIN, OUTPUT);
  Serial.begin(115200);
  Serial.println();

  beginDisplay();
  beginMotors();  // sau beginDisplay(): SPI chiếm IO12 làm MISO

  WiFi.mode(WIFI_STA);
  WiFi.hostname(HOSTNAME);
  wm.setConnectTimeout(20);
  wm.setConfigPortalTimeout(180);
  wm.setAPCallback([](WiFiManager *) {
    showMessage("CAI WIFI", String("WiFi: ") + AP_NAME, String("Pass: ") + AP_PASS,
                "Mo: " + WiFi.softAPIP().toString());
  });

  connectWifi();
  setupOta();
#ifdef MOTOR_TEST
  beginMotorTest();
#else
  beginLink();
#endif
  resetScene();
}

void loop() {
  ArduinoOTA.handle();  // phải được gọi liên tục thì mới nạp qua WiFi được

  if (WiFi.status() == WL_CONNECTED) {
    lastConnectedAt = millis();
  } else if (millis() - lastConnectedAt > LOST_WIFI_MS) {
    connectWifi();
    resetScene();
  }

  if (otaErrorShown) {
    if (millis() - otaErrorAt < 3000) return;
    otaErrorShown = false;
    resetScene();
  }

#ifdef MOTOR_TEST
  updateMotors();
  server.handleClient();
  keepDisplayAlive(motorsOn());
#else
  updateLink();
  updateVideo(brokerIp);
  updateScript();
  keepDisplayAlive(moving());
#endif
  if (!motorsOn()) updateScene();  // bánh đang quay thì giữ nguyên hình
  delay(1);
}
