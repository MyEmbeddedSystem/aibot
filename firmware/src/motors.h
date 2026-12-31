// Hai motor TT qua TB6612. PWMA/PWMB nối 3.3V nên băm xung trên chân IN.
#pragma once
#include <Arduino.h>

const uint8_t MOTOR_STBY_PIN = 5;  // LOW = TB6612 tắt
const uint8_t LEFT_PINS[] = {16, 2};    // AIN1, AIN2
const uint8_t RIGHT_PINS[] = {15, 12};  // BIN1, BIN2
const unsigned long DRIVE_MAX_MS = 3000;
// Lệnh 1-100% được trải vào khoảng MIN-100% để chạy chậm vẫn đủ lực quay.
// Motor trái ì hơn (34% chỉ kêu, motor phải thì quay); chỉnh lại khi xe chạy trên bàn
const int LEFT_MIN = 45, RIGHT_MIN = 32;
const unsigned long RAMP_MS = 250;  // tăng dần lúc bắt đầu và giảm dần lúc dừng cho khỏi giật

unsigned long driveStartedAt = 0;
unsigned long driveMs = 0;  // 0 = đang dừng
int leftPower = 0, rightPower = 0;  // mức cao nhất của lượt chạy

// Người dùng tự lái: PC phải gửi lại lệnh liên tục, im quá STEER_TIMEOUT_MS thì tự dừng
const unsigned long STEER_TIMEOUT_MS = 400, STEER_TICK_MS = 10;
const int STEER_STEP = 4;  // % thay đổi mỗi tick
bool steering = false;
int steerTarget[2] = {0, 0}, steerNow[2] = {0, 0};
unsigned long steerAt = 0, steerTickAt = 0;

bool motorsOn() { return driveMs || steering; }

void stopMotors() {
  digitalWrite(MOTOR_STBY_PIN, LOW);
  for (uint8_t p : {LEFT_PINS[0], LEFT_PINS[1], RIGHT_PINS[0], RIGHT_PINS[1]}) digitalWrite(p, LOW);
  driveMs = 0;
  leftPower = rightPower = 0;
  steering = false;
  steerTarget[0] = steerTarget[1] = steerNow[0] = steerNow[1] = 0;
}

// Gọi sau tft.init(): SPI.begin() chiếm IO12 làm MISO
void beginMotors() {
  digitalWrite(MOTOR_STBY_PIN, LOW);
  pinMode(MOTOR_STBY_PIN, OUTPUT);
  for (uint8_t p : {LEFT_PINS[0], LEFT_PINS[1], RIGHT_PINS[0], RIGHT_PINS[1]}) {
    digitalWrite(p, LOW);
    pinMode(p, OUTPUT);
  }
  analogWriteRange(100);
  analogWriteFreq(200);  // thấp thì motor khoẻ hơn khi chạy chậm và ít rít hơn 1 kHz
}

void setMotor(const uint8_t pins[2], int percent) {
  percent = constrain(percent, -100, 100);
  analogWrite(pins[0], percent > 0 ? percent : 0);
  analogWrite(pins[1], percent < 0 ? -percent : 0);
}

int toPower(int percent, int minimum) {
  percent = constrain(percent, -100, 100);
  if (percent == 0) return 0;
  const int power = map(abs(percent), 1, 100, minimum, 100);
  return percent > 0 ? power : -power;
}

// Tốc độ -100..100 %, tự dừng sau ms
void drive(int left, int right, unsigned long ms) {
  stopMotors();
  leftPower = toPower(left, LEFT_MIN);
  rightPower = toPower(right, RIGHT_MIN);
  driveStartedAt = millis();
  driveMs = constrain(ms, 1UL, DRIVE_MAX_MS);
  digitalWrite(MOTOR_STBY_PIN, HIGH);  // updateMotors() tăng dần từ nửa lực
}

// Lái liên tục, -100..100 % mỗi bánh; 0 0 = dừng êm
void steer(int left, int right) {
  if (driveMs) stopMotors();
  steerTarget[0] = toPower(left, LEFT_MIN);
  steerTarget[1] = toPower(right, RIGHT_MIN);
  steerAt = millis();
  if (steering || (!steerTarget[0] && !steerTarget[1])) return;
  steering = true;
  digitalWrite(MOTOR_STBY_PIN, HIGH);
}

// Tiến dần tới mức cần. Dưới nửa lực bánh không quay, chỉ kêu rít, nên nhảy qua đoạn đó
int slew(int value, int target) {
  if (value == target) return value;
  if (value && (target == 0 || (value > 0) != (target > 0))) {  // giảm về 0 trước khi đảo chiều
    const int next = value > 0 ? value - STEER_STEP : value + STEER_STEP;
    return abs(next) < 25 ? 0 : next;
  }
  if (abs(value) < abs(target) / 2) return target / 2;
  return value < target ? min(value + STEER_STEP, target) : max(value - STEER_STEP, target);
}

void updateSteering() {
  if (millis() - steerAt > STEER_TIMEOUT_MS) steerTarget[0] = steerTarget[1] = 0;
  if (millis() - steerTickAt < STEER_TICK_MS) return;
  steerTickAt = millis();
  for (int i = 0; i < 2; i++) steerNow[i] = slew(steerNow[i], steerTarget[i]);
  setMotor(LEFT_PINS, steerNow[0]);
  setMotor(RIGHT_PINS, steerNow[1]);
  if (!steerNow[0] && !steerNow[1] && !steerTarget[0] && !steerTarget[1]) stopMotors();
}

void updateMotors() {
  if (steering) return updateSteering();
  if (!driveMs) return;
  const unsigned long elapsed = millis() - driveStartedAt;
  if (elapsed >= driveMs) return stopMotors();
  // Từ nửa lực trở lên: thấp hơn thì bánh không quay, chỉ kêu rít
  const long ramp = (RAMP_MS + min(min(elapsed, driveMs - elapsed), RAMP_MS)) / 2;
  setMotor(LEFT_PINS, leftPower * ramp / (long)RAMP_MS);
  setMotor(RIGHT_PINS, rightPower * ramp / (long)RAMP_MS);
}
