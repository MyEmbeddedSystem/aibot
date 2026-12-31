// Chiếu video: PC nối TCP vào ESP và gửi từng ô 16x8 đã đổi. Mỗi ô = 2 byte (cột, hàng) + 256 byte
// RGB565 (cao trước). Hai lệnh không kèm dữ liệu: 255 = hết khung, ESP trả 1 byte; 254 = xoá đen.
#pragma once
#include <ESP8266WiFi.h>

#include "scenes.h"

const uint16_t VIDEO_PORT = 4211;
const int TILE_W = 16, TILE_H = 8, TILE_BYTES = TILE_W * TILE_H * 2;
const unsigned long VIDEO_SLICE_MS = 20;  // mỗi vòng lặp vẽ tối đa chừng này rồi nhường motor, MQTT

WiFiServer videoServer(VIDEO_PORT);
WiFiClient video;
int tileX = -1, tileY = 0;  // ô đang chờ dữ liệu, -1 = chờ ô mới

void clearVideo() {
  if (scene == IMAGE) tft.fillScreen(ST77XX_BLACK);
  else setScene(IMAGE);
}

// Chỉ nhận từ máy đang chạy MQTT server
void updateVideo(const IPAddress &allowed) {
  if (videoServer.hasClient()) {
    WiFiClient next = videoServer.accept();
    if (next.remoteIP() == allowed) {
      video.stop();
      video = next;
      video.setNoDelay(true);
      tileX = -1;
    } else {
      next.stop();
    }
  }
  alignas(4) static uint8_t pixels[TILE_BYTES];
  const unsigned long startedAt = millis();
  while (millis() - startedAt < VIDEO_SLICE_MS) {
    updateMotors();
    if (tileX < 0) {
      if (video.available() < 2) return;
      const int x = video.read(), y = video.read();
      if (x == 255) {
        video.write((uint8_t)1);
      } else if (x == 254) {
        clearVideo();
      } else if (x < SCREEN_W / TILE_W && y < SCREEN_H / TILE_H) {
        tileX = x;
        tileY = y;
      } else {
        video.stop();  // lệch dữ liệu
      }
      continue;
    }
    if (video.available() < TILE_BYTES) return;
    video.read(pixels, TILE_BYTES);
    if (scene == IMAGE) {
      tft.startWrite();
      tft.setAddrWindow(tileX * TILE_W, tileY * TILE_H, TILE_W, TILE_H);
      tft.writePixels((uint16_t *)pixels, TILE_BYTES / 2, true, true);
      tft.endWrite();
    }
    tileX = -1;
  }
}
