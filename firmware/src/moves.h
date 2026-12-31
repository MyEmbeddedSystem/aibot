// Cử động quanh một chỗ. Mỗi kiểu hoặc quay ngược lại đúng đường vừa đi, hoặc chỉ xoay tại chỗ,
// nên xe không chạy xa dần. Lái tự do chỉ có ở chế độ tự lái (steer() trong motors.h). PC chỉ chọn được tên kiểu và độ lớn 1-3.
#pragma once
#include "motors.h"

const int MOVE_SPEED = 45;           // %, xem LEFT_MIN/RIGHT_MIN trong motors.h
const unsigned long REST_MS = 200;   // nghỉ giữa hai nhịp, tránh đảo chiều gấp làm sụt áp

struct Beat {
  int8_t left, right;  // chiều từng bánh, 0 = đứng yên làm trụ
  uint8_t units;       // dài mấy nhịp
};
struct Move {
  const char *name;
  uint16_t ms;  // một nhịp ở độ lớn 1; độ lớn 2 = x1.5, 3 = x2
  uint8_t count;
  Beat beats[6];
};
const Move MOVES[] = {
    {"nudge_forward", 400, 2, {{1, 1, 1}, {-1, -1, 1}}},
    {"nudge_back", 400, 2, {{-1, -1, 1}, {1, 1, 1}}},
    {"turn_left", 400, 2, {{-1, 1, 1}, {1, -1, 1}}},
    {"turn_right", 400, 2, {{1, -1, 1}, {-1, 1, 1}}},
    {"wiggle", 400, 3, {{-1, 1, 1}, {1, -1, 2}, {-1, 1, 1}}},
    {"shake", 400, 6, {{-1, 1, 1}, {1, -1, 1}, {-1, 1, 1}, {1, -1, 1}, {-1, 1, 1}, {1, -1, 1}}},
    {"dance", 400, 5, {{-1, 1, 1}, {1, -1, 2}, {-1, 1, 1}, {1, 1, 1}, {-1, -1, 1}}},
    // Xoay tròn tại chỗ, không quay ngược lại
    {"spin_left", 1200, 1, {{-1, 1, 1}}},
    {"spin_right", 1200, 1, {{1, -1, 1}}},
    // Một bánh làm trụ, bánh kia vẽ vòng tròn; rồi chạy ngược lại đường cũ
    {"circle_left", 1000, 2, {{0, 1, 1}, {0, -1, 1}}},
    {"circle_right", 1000, 2, {{1, 0, 1}, {-1, 0, 1}}},
    // Lượn chữ S tới rồi lui về
    {"zigzag", 500, 4, {{0, 1, 1}, {1, 0, 1}, {-1, 0, 1}, {0, -1, 1}}},
};

const Move *move = nullptr;
int beat = 0;
unsigned long beatMs = 0, restSince = 0;

bool moving() { return move || motorsOn(); }

void stopMoves() {
  move = nullptr;
  stopMotors();
}

void startMove(const char *name, int amount) {
  if (moving()) return;
  for (const Move &m : MOVES) {
    if (strcmp(name, m.name)) continue;
    move = &m;
    beat = 0;
    beatMs = m.ms * (constrain(amount, 1, 3) + 1) / 2;
    restSince = millis() - REST_MS;
  }
}

void updateMoves() {
  if (!move || driveMs) {
    if (driveMs) restSince = millis();
    return;
  }
  if (millis() - restSince < REST_MS) return;
  if (beat >= move->count) {
    move = nullptr;
    return;
  }
  const Beat &b = move->beats[beat++];
  // Nhịp dài gấp đôi phải đi đúng gấp đôi: quãng đường tỉ lệ với thời gian trừ một đoạn tăng tốc
  drive(b.left * MOVE_SPEED, b.right * MOVE_SPEED, b.units * (beatMs - RAMP_MS) + RAMP_MS);
}
