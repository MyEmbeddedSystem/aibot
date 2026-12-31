// Màn TFT GMT020-02-7P v1.3 (ST7789, 240x320): khởi tạo, thông báo, hàm vẽ dùng chung.
#pragma once
#include <Adafruit_GFX.h>
#include <Adafruit_ST7789.h>
#include <Arduino.h>

#include "motors.h"

const uint8_t TFT_CS_PIN = 4;       // không dùng IO15: màn kéo CS lên làm ESP không boot
const uint8_t TFT_DC_PIN = 0;       // đừng nhấn nút IO0 khi đang chạy
const int8_t TFT_RST_PIN = -1;      // RST của màn nối chung RST của ESP
const uint8_t SCREEN_ROTATION = 1;  // nằm ngang; hình bị ngược thì đổi thành 3
// 1MHz: ổn định qua mạch diode + trở kéo 10kΩ trên màn v1.3.
// Ở tốc độ này xoá cả màn mất ~1.2 giây, nên mỗi cảnh chỉ vẽ/xoá phần thay đổi.
uint32_t spiHz = 1000000;  // đổi thử lúc đang chạy bằng topic aibot/spi
const int16_t SCREEN_W = 320, SCREEN_H = 240;

Adafruit_ST7789 tft(TFT_CS_PIN, TFT_DC_PIN, TFT_RST_PIN);

// Gửi lại cấu hình, không xoá hình. Màn đang chạy tốt thì không thấy thay đổi gì
void wakeDisplay(int settleMs = 6) {
  tft.setSPISpeed(500000);
  tft.sendCommand(ST77XX_SLPOUT);
  delay(settleMs);
  const uint8_t colmod = 0x55;
  tft.sendCommand(ST77XX_COLMOD, &colmod, 1);
  tft.sendCommand(ST77XX_INVON);
  tft.sendCommand(ST77XX_NORON);
  tft.sendCommand(ST77XX_DISPON);
  tft.setSPISpeed(spiHz);
  tft.setRotation(SCREEN_ROTATION);
}

void beginDisplay() {
  tft.init(240, 320);
  // tft.init() chạy ở 32MHz làm mất xung; khởi tạo lại ở tốc độ thấp
  tft.setSPISpeed(500000);
  tft.sendCommand(ST77XX_SWRESET);
  delay(150);
  wakeDisplay(150);
  tft.setTextWrap(false);
}

void printAt(int16_t x, int16_t y, uint8_t size, uint16_t color, const String &text) {
  tft.setCursor(x, y);
  tft.setTextSize(size);
  tft.setTextColor(color);
  tft.print(text);
}

void showMessage(const char *title, const String &a, const String &b = "", const String &c = "") {
  tft.fillScreen(ST77XX_BLACK);
  printAt(12, 20, 3, ST77XX_CYAN, title);
  printAt(12, 80, 2, ST77XX_WHITE, a);
  printAt(12, 115, 2, ST77XX_WHITE, b);
  printAt(12, 150, 2, ST77XX_WHITE, c);
}

// Vẽ chậm nên xen kẽ kiểm tra motor, để motor dừng đúng giờ
void box(int16_t x, int16_t y, int16_t w, int16_t h, uint16_t color) {
  updateMotors();
  if (w > 0 && h > 0) tft.fillRect(x, y, w, h, color);
}

// Dời hình chữ nhật, chỉ xoá phần cũ không còn bị che nên không nháy
void moveBox(int16_t ox, int16_t oy, int16_t nx, int16_t ny, int16_t w, int16_t h, uint16_t color) {
  if (ox == nx && oy == ny) return;
  const int16_t dx = nx - ox, dy = ny - oy;
  if (abs(dx) >= w || abs(dy) >= h) {
    box(ox, oy, w, h, ST77XX_BLACK);
  } else {
    box(dx > 0 ? ox : nx + w, oy, abs(dx), h, ST77XX_BLACK);
    box(ox, dy > 0 ? oy : ny + h, w, abs(dy), ST77XX_BLACK);
  }
  box(nx, ny, w, h, color);
}
