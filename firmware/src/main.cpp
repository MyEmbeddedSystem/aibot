// AI Bot - test màn hình TFT GMT020-02-7P v1.3 (ST7789, 240x320), giữ WiFi + OTA.
// Nối dây: SCL=IO14, SDA=IO13, DC=IO0, CS=IO4, RST=RST, VCC=3.3V
// Lưu ý: Màn v1.3 có diode D1-D5 + trở kéo 10kΩ nên cần khởi tạo SPI ở tốc độ thấp (<=1-2MHz).
#include <Adafruit_GFX.h>
#include <Adafruit_ST7789.h>
#include <Arduino.h>
#include <ArduinoOTA.h>
#include <ESP8266WiFi.h>
#include <WiFiManager.h>

const char *AP_NAME = "ESP12S-Setup";
const char *AP_PASS = "12345678";
const char *HOSTNAME = "esp12s";

const uint8_t TFT_CS_PIN = 4;            // không dùng IO15: màn kéo CS lên làm ESP không boot
const uint8_t TFT_DC_PIN = 0;            // đừng nhấn nút IO0 khi đang chạy
const int8_t TFT_RST_PIN = -1;         // RST của màn nối chung RST của ESP
const uint8_t MOTOR_STBY_PIN = 5;        // LOW = TB6612 tắt

const uint8_t SCREEN_ROTATION = 1;     // nằm ngang; hình bị ngược thì đổi thành 3
const uint32_t SPI_HZ = 1000000;       // 1MHz: ổn định qua mạch diode + trở kéo 10kΩ trên màn v1.3

const unsigned long LOST_WIFI_MS = 30000;
// Mắt robot: chớp bằng cách thu/mở dần chiều cao
const int16_t EYE_W = 64, EYE_H = 92, EYE_CLOSED_H = 8, EYE_RADIUS = 22;
const int16_t EYE_STEP = 14;           // số px đổi mỗi khung; lớn hơn = chớp nhanh hơn
const int16_t EYE_MARGIN = 62;         // từ mép màn đến mắt
const unsigned long BLINK_MIN_MS = 2500, BLINK_MAX_MS = 5500;
const unsigned long EYES_SHUT_MS = 60;

Adafruit_ST7789 tft(TFT_CS_PIN, TFT_DC_PIN, TFT_RST_PIN);
WiFiManager wm;
unsigned long lastConnectedAt = 0;
int16_t eyeHeight = 0;                 // chiều cao đang hiện trên màn
int16_t eyeTarget = EYE_H;
unsigned long eyesShutAt = 0;
unsigned long nextBlinkAt = 0;
bool otaErrorShown = false;
unsigned long otaErrorAt = 0;

void initScreen(bool fullReset = false) {
  if (fullReset) {
    tft.init(240, 320);
  }
  // tft.init() mặc định chạy ở 32MHz làm mất xung qua diode D1-D5 + trở 10kΩ;
  // hạ xuống 500kHz để gửi lại chuỗi đánh thức ST7789 chắc chắn 100%.
  tft.setSPISpeed(500000);
  if (fullReset) {
    tft.sendCommand(ST77XX_SWRESET);
    delay(150);
  }
  tft.sendCommand(ST77XX_SLPOUT);
  delay(fullReset ? 150 : 10);
  const uint8_t colmod = 0x55;
  tft.sendCommand(ST77XX_COLMOD, &colmod, 1);
  delay(10);
  tft.sendCommand(ST77XX_INVON);
  delay(10);
  tft.sendCommand(ST77XX_NORON);
  delay(10);
  tft.sendCommand(ST77XX_DISPON);
  delay(20);

  tft.setSPISpeed(SPI_HZ);
  tft.setRotation(SCREEN_ROTATION);
  tft.setTextWrap(false);

  // Giữ TB6612 tắt
  pinMode(MOTOR_STBY_PIN, OUTPUT);
  digitalWrite(MOTOR_STBY_PIN, LOW);
}

void printLine(int16_t y, uint8_t size, uint16_t color, const String &text) {
  tft.setCursor(12, y);
  tft.setTextSize(size);
  tft.setTextColor(color);
  tft.print(text);
}

void showMessage(const char *title, const String &a, const String &b = "",
                 const String &c = "") {
  tft.fillScreen(ST77XX_BLACK);
  printLine(20, 3, ST77XX_CYAN, title);
  printLine(80, 2, ST77XX_WHITE, a);
  printLine(115, 2, ST77XX_WHITE, b);
  printLine(150, 2, ST77XX_WHITE, c);
}

// Khoảng thụt vào mỗi bên ở hàng dy (tính từ giữa mắt); EYE_W / 2 = hàng trống
int16_t eyeInset(int16_t height, int16_t dy) {
  const int16_t row = dy + height / 2;  // hàng tính từ mép trên của mắt
  if (row < 0 || row >= height) return EYE_W / 2;
  const int16_t radius = min<int16_t>(EYE_RADIUS, height / 2);
  const int16_t edge = min<int16_t>(row, height - 1 - row);
  if (edge >= radius) return 0;
  const float d = radius - edge - 0.5f;
  return lroundf(radius - sqrtf(radius * radius - d * d));
}

// Chỉ vẽ phần khác nhau giữa hai chiều cao, xen kẽ hai mắt nên chớp đều và không nháy
void setEyeHeight(int16_t height) {
  const int16_t cy = tft.height() / 2;
  const int16_t xs[] = {EYE_MARGIN, (int16_t)(tft.width() - EYE_MARGIN - EYE_W)};
  tft.startWrite();
  for (int16_t i = 0; i < EYE_H / 2; i++) {
    // Đang nhắm: vẽ từ ngoài vào giữa; đang mở: từ giữa ra ngoài
    const int16_t k = height < eyeHeight ? EYE_H / 2 - 1 - i : i;
    for (int16_t dy : {(int16_t)(-1 - k), k}) {
      const int16_t before = eyeInset(eyeHeight, dy), after = eyeInset(height, dy);
      if (before == after) continue;
      const uint16_t color = after > before ? ST77XX_BLACK : ST77XX_CYAN;
      const int16_t from = min(before, after), to = max(before, after);
      for (int16_t x : xs) {
        if (to == EYE_W / 2) {  // cả hai phần liền nhau thành một đoạn
          tft.writeFastHLine(x + from, cy + dy, EYE_W - 2 * from, color);
        } else {
          tft.writeFastHLine(x + from, cy + dy, to - from, color);
          tft.writeFastHLine(x + EYE_W - to, cy + dy, to - from, color);
        }
      }
    }
  }
  tft.endWrite();
  eyeHeight = height;
}

void scheduleBlink() {
  // Thỉnh thoảng chớp đôi cho tự nhiên
  nextBlinkAt = millis() + (random(6) == 0 ? 150 : random(BLINK_MIN_MS, BLINK_MAX_MS));
}

void showEyes() {
  tft.fillScreen(ST77XX_BLACK);
  eyeHeight = 0;
  setEyeHeight(EYE_H);
  eyeTarget = EYE_H;
  scheduleBlink();
  otaErrorShown = false;
}

void updateScreen() {
  if (otaErrorShown) {
    if (millis() - otaErrorAt > 3000) showEyes();
    return;
  }
  if (eyeHeight > eyeTarget) {
    setEyeHeight(max<int16_t>(eyeTarget, eyeHeight - EYE_STEP));
    if (eyeHeight == eyeTarget) eyesShutAt = millis();
  } else if (eyeHeight < eyeTarget) {
    setEyeHeight(min<int16_t>(eyeTarget, eyeHeight + EYE_STEP));
    if (eyeHeight == eyeTarget) scheduleBlink();
  } else if (eyeTarget == EYE_CLOSED_H) {
    if (millis() - eyesShutAt >= EYES_SHUT_MS) eyeTarget = EYE_H;
  } else if ((long)(millis() - nextBlinkAt) >= 0) {
    eyeTarget = EYE_CLOSED_H;
  }
}

// Thử WiFi đã lưu; không được thì phát AP và mở trang http://192.168.4.1
void connectWifi() {
  showMessage("AI BOT", "Dang ket noi WiFi...");
  while (!wm.autoConnect(AP_NAME, AP_PASS)) {
    Serial.println("Chua ket noi duoc, thu lai WiFi da luu...");
    showMessage("AI BOT", "Thu lai WiFi...");
  }
  lastConnectedAt = millis();
  Serial.printf("Da ket noi: %s, IP: %s\n", WiFi.SSID().c_str(),
                WiFi.localIP().toString().c_str());
}

void setupOta() {
  ArduinoOTA.setHostname(HOSTNAME);
  ArduinoOTA.setPassword(OTA_PASS);
  ArduinoOTA.onStart([]() {
    digitalWrite(MOTOR_STBY_PIN, LOW);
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

  initScreen(true);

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
  showEyes();
}

void loop() {
  ArduinoOTA.handle();  // phải được gọi liên tục thì mới nạp qua WiFi được

  if (WiFi.status() == WL_CONNECTED) {
    lastConnectedAt = millis();
  } else if (millis() - lastConnectedAt > LOST_WIFI_MS) {
    connectWifi();
    showEyes();
  }

  updateScreen();
  delay(eyeHeight == eyeTarget ? 10 : 1);
}
