// Hỏi chip màn hình qua SDA (ST7789 cho đọc 2 chiều), xem kết quả: http://<IP>/
// Nạp: pio run -e lcdprobe -t upload
#include <Arduino.h>
#include <ArduinoOTA.h>
#include <ESP8266WebServer.h>
#include <ESP8266WiFi.h>
#include <WiFiManager.h>

uint8_t SCL_PIN = 14, SDA_PIN = 13, DC_PIN = 0;  // đổi khi dò: ?scl=13&sda=14&dc=0
uint8_t CS_PIN = 4;  // đổi khi dò: http://<IP>/?cs=5
WiFiManager wm;
ESP8266WebServer server(80);

void clockBit() {
  digitalWrite(SCL_PIN, HIGH); delayMicroseconds(2);
  digitalWrite(SCL_PIN, LOW); delayMicroseconds(2);
}

void sendByte(uint8_t v, uint8_t scl, uint8_t sda) {
  for (int8_t i = 7; i >= 0; i--) {
    digitalWrite(sda, (v >> i) & 1); delayMicroseconds(2);
    digitalWrite(scl, HIGH); delayMicroseconds(2);
    digitalWrite(scl, LOW); delayMicroseconds(2);
  }
}

void command(uint8_t cmd) {
  pinMode(SDA_PIN, OUTPUT);
  digitalWrite(DC_PIN, LOW);
  digitalWrite(CS_PIN, LOW);
  sendByte(cmd, SCL_PIN, SDA_PIN);
  digitalWrite(DC_PIN, HIGH);
}

void write(uint8_t cmd) { command(cmd); digitalWrite(CS_PIN, HIGH); }

uint32_t readReg(uint8_t cmd, uint8_t dummy, uint8_t bits, bool pullup) {
  command(cmd);
  pinMode(SDA_PIN, pullup ? INPUT_PULLUP : INPUT);
  delayMicroseconds(5);
  for (uint8_t i = 0; i < dummy; i++) clockBit();
  uint32_t v = 0;
  for (uint8_t i = 0; i < bits; i++) {
    digitalWrite(SCL_PIN, HIGH); delayMicroseconds(3);
    v = (v << 1) | digitalRead(SDA_PIN);
    digitalWrite(SCL_PIN, LOW); delayMicroseconds(3);
  }
  digitalWrite(CS_PIN, HIGH);
  pinMode(SDA_PIN, OUTPUT);
  return v;
}

uint8_t pinArg(const char *name, uint8_t fallback) {
  return server.hasArg(name) ? server.arg(name).toInt() : fallback;
}

String selectPins() {
  SCL_PIN = pinArg("scl", 14); SDA_PIN = pinArg("sda", 13);
  DC_PIN = pinArg("dc", 0); CS_PIN = pinArg("cs", 4);
  return "SCL=" + String(SCL_PIN) + " SDA=" + SDA_PIN + " DC=" + DC_PIN + " CS=" + CS_PIN + "\n";
}

uint8_t edgeUs = 5;  // chờ sau mỗi sườn (?us=N): chân màn có điện trở kéo lên nên sườn lên chậm

// idle = mức nghỉ của SCL (0: SPI mode 0, 1: mode 3)
void paintByte(uint8_t v, bool idle) {
  for (int8_t i = 7; i >= 0; i--) {
    digitalWrite(SCL_PIN, LOW); delayMicroseconds(edgeUs);
    digitalWrite(SDA_PIN, (v >> i) & 1); delayMicroseconds(edgeUs);
    digitalWrite(SCL_PIN, HIGH); delayMicroseconds(edgeUs);
  }
  if (!idle) { digitalWrite(SCL_PIN, LOW); delayMicroseconds(edgeUs); }
}

void paintCommand(uint8_t cmd, std::initializer_list<uint8_t> data, bool idle, uint16_t waitMs = 0) {
  digitalWrite(CS_PIN, LOW);
  digitalWrite(DC_PIN, LOW);
  paintByte(cmd, idle);
  digitalWrite(DC_PIN, HIGH);
  for (uint8_t d : data) paintByte(d, idle);
  digitalWrite(CS_PIN, HIGH);
  delay(waitMs);
}

// http://<IP>/paint?color=f800&mode=0 : khởi tạo tối thiểu rồi tô kín màn, hình giữ nguyên
void paint() {
  String out = selectPins();
  const bool idle = server.arg("mode").toInt() == 3;
  edgeUs = pinArg("us", 5);
  const uint16_t color = server.hasArg("color") ? strtoul(server.arg("color").c_str(), nullptr, 16) : 0xF800;
  for (uint8_t p : {CS_PIN, DC_PIN, SCL_PIN, SDA_PIN}) { digitalWrite(p, HIGH); pinMode(p, OUTPUT); }
  digitalWrite(SCL_PIN, idle);
  delay(5);
  paintCommand(0x01, {}, idle, 200);
  paintCommand(0x11, {}, idle, 200);
  paintCommand(0x3A, {0x55}, idle);
  paintCommand(0x36, {0x00}, idle);
  paintCommand(0x21, {}, idle);
  paintCommand(0x13, {}, idle, 10);
  paintCommand(0x29, {}, idle, 50);
  paintCommand(0x2A, {0, 0, 0, 239}, idle);
  paintCommand(0x2B, {0, 0, 1, 63}, idle);
  digitalWrite(CS_PIN, LOW);
  digitalWrite(DC_PIN, LOW);
  paintByte(0x2C, idle);
  digitalWrite(DC_PIN, HIGH);
  for (uint16_t y = 0; y < 320; y++) {
    for (uint16_t x = 0; x < 240; x++) { paintByte(color >> 8, idle); paintByte(color & 0xFF, idle); }
    yield();
  }
  digitalWrite(CS_PIN, HIGH);
  server.send(200, "text/plain", out + "painted " + String(color, HEX) + " mode " + (idle ? 3 : 0) + "\n");
}

// http://<IP>/hold?level=0 : giữ cả 4 chân ở một mức để đo bằng đồng hồ
void hold() {
  String out = selectPins();
  const bool level = server.arg("level").toInt();
  for (uint8_t p : {CS_PIN, DC_PIN, SCL_PIN, SDA_PIN}) { pinMode(p, OUTPUT); digitalWrite(p, level); }
  server.send(200, "text/plain", out + "hold " + level + "\n");
}

void probe() {
  String out = selectPins();
  for (uint8_t p : {2, 4, 5, 12, 15}) {
    pinMode(p, OUTPUT); digitalWrite(p, LOW); delay(1);
    pinMode(p, INPUT); delay(2);
    out += "scan IO" + String(p) + "=" + digitalRead(p) + "\n";
  }
  // Để hở từng chân rồi đọc: 1 = có điện trở kéo lên ở phía màn hoặc đế ESP.
  // IO0 luôn ra 1 vì đế ESP đã kéo lên, nên không chứng tỏ dây DC đã nối
  for (uint8_t p : {SCL_PIN, SDA_PIN, DC_PIN, CS_PIN}) {
    pinMode(p, OUTPUT); digitalWrite(p, LOW); delay(1);
    pinMode(p, INPUT); delay(2);
    out += "float IO" + String(p) + "=" + digitalRead(p) + "\n";
  }
  // Kéo từng chân xuống, xem chân khác có xuống theo không (chạm nhau)
  const uint8_t pins[] = {SCL_PIN, SDA_PIN, DC_PIN, CS_PIN};
  for (uint8_t a : pins) {
    for (uint8_t p : pins) pinMode(p, INPUT_PULLUP);
    pinMode(a, OUTPUT); digitalWrite(a, LOW); delay(1);
    for (uint8_t b : pins) if (b != a && !digitalRead(b)) out += "SHORT? IO" + String(a) + "-IO" + String(b) + "\n";
    pinMode(a, INPUT_PULLUP);
  }
  for (uint8_t p : pins) pinMode(p, OUTPUT);
  digitalWrite(CS_PIN, HIGH); digitalWrite(DC_PIN, HIGH); digitalWrite(SCL_PIN, LOW);
  delay(1);
  for (bool pu : {false, true}) {
    out += String("ID04 pullup=") + pu + ": " + String(readReg(0x04, 1, 24, pu), HEX) +
           " | DA " + String(readReg(0xDA, 0, 8, pu), HEX) + " DB " + String(readReg(0xDB, 0, 8, pu), HEX) +
           " DC " + String(readReg(0xDC, 0, 8, pu), HEX) + " | power0A " + String(readReg(0x0A, 0, 8, pu), HEX) + "\n";
  }
  write(0x01); delay(150);
  out += "after reset 0A " + String(readReg(0x0A, 0, 8, true), HEX);
  write(0x11); delay(150);
  out += " | sleep-out 0A " + String(readReg(0x0A, 0, 8, true), HEX);
  write(0x29); delay(20);
  out += " | display-on 0A " + String(readReg(0x0A, 0, 8, true), HEX) + "\n";
  server.send(200, "text/plain", out);
}

void setup() {
  WiFi.mode(WIFI_STA);
  WiFi.hostname("esp12s");
  wm.setConnectTimeout(20);
  wm.setConfigPortalTimeout(180);
  while (!wm.autoConnect("ESP12S-Setup", "12345678")) {}
  ArduinoOTA.setHostname("esp12s");
  ArduinoOTA.setPassword(OTA_PASS);
  ArduinoOTA.begin();
  server.on("/", probe);
  server.on("/paint", paint);
  server.on("/hold", hold);
  server.begin();
}

void loop() {
  ArduinoOTA.handle();
  server.handleClient();
  delay(2);
}
