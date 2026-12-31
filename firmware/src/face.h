// Khuôn mặt: hai mắt nhiều cảm xúc và trái tim. Mỗi mắt (hoặc nửa trái tim) là một
// đoạn ngang trên từng hàng; mỗi khung chỉ vẽ phần khác với khung trước.
#pragma once
#include "display.h"

struct Look {
  float w, h, x, y;  // kích thước, độ lệch khỏi vị trí giữa
  float top;         // mí trên che bao nhiêu px
  float slant;       // > 0: mí xệ về phía trong (giận), < 0: xệ ra ngoài (buồn)
  float bottom;      // mí dưới che bao nhiêu px (cười)
  float rightH;      // mắt phải cao hơn mắt trái bao nhiêu px
};
enum Anim : uint8_t { STILL, BOUNCE, ORBIT };
struct Face {
  const char *name;
  Look look;
  uint16_t color;
  Anim anim;
};
const Face FACES[] = {
    {"neutral", {64, 92, 0, 0, 0, 0, 0}, ST77XX_CYAN},
    {"happy", {70, 92, 0, 0, 0, 0, 42}, ST77XX_CYAN},
    {"angry", {68, 84, 0, 0, 8, 30, 0}, ST77XX_RED},
    {"sad", {64, 84, 0, 6, 8, -30, 0}, 0x5D9F},
    {"surprised", {76, 116, 0, 0, 0, 0, 0}, ST77XX_CYAN},
    {"sleepy", {64, 92, 0, 8, 56, 0, 0}, ST77XX_CYAN},
    {"left", {64, 92, -28, 0, 0, 0, 0}, ST77XX_CYAN},
    {"right", {64, 92, 28, 0, 0, 0, 0}, ST77XX_CYAN},
    {"up", {64, 92, 0, -28, 0, 0, 0}, ST77XX_CYAN},
    {"laugh", {72, 92, 0, 0, 0, 0, 46}, ST77XX_YELLOW, BOUNCE},
    {"dizzy", {54, 54, 0, 0, 0, 0, 0}, ST77XX_GREEN, ORBIT},
    {"silly", {70, 108, 0, 0, 0, 0, 0, -66}, ST77XX_YELLOW},
    {"squint", {74, 28, 0, 0, 0, 0, 0}, ST77XX_CYAN},
    {"cheeky", {72, 92, 0, 0, 26, 20, 26}, ST77XX_MAGENTA},
    {"love", {0, 0, 0, 0, 0, 0, 0}, ST77XX_RED},  // vẽ trái tim đập thay cho mắt
};
const int FACE_COUNT = sizeof(FACES) / sizeof(FACES[0]), FACE_LOVE = FACE_COUNT - 1;

const int16_t EYE_CX[] = {94, 226};  // tâm mắt trái, phải trên màn
const float EYE_RADIUS = 22, EYE_CLOSED_H = 8;
const int16_t ROWS = 160;  // vùng mặt: 160 hàng quanh giữa màn
const unsigned long CLOSE_MS = 110, SHUT_MS = 60, OPEN_MS = 130;
const unsigned long BLINK_MIN_MS = 2500, BLINK_MAX_MS = 5500;

struct Span {
  int16_t from, to;  // [from, to); from >= to là trống
};
Span drawn[2][ROWS];
uint16_t drawnColor = ST77XX_CYAN;
int faceId = 0;
Look now = FACES[0].look;
float openNow[2] = {1, 1}, heartR = 0;
bool faceDirty = true;
int blinksLeft = 0;
bool winking = false;
unsigned long blinkAt = 0, nextBlinkAt = 0, faceSetAt = 0;

int findFace(const char *name) {
  for (int i = 0; i < FACE_COUNT; i++)
    if (!strcmp(name, FACES[i].name)) return i;
  return -1;
}

Span eyeSpan(int eye, float y) {
  const float full = now.h + (eye ? now.rightH : 0), h = EYE_CLOSED_H + (full - EYE_CLOSED_H) * openNow[eye], f = h / full;
  const float row = y - (now.y - h / 2);
  if (row < 0 || row >= h - now.bottom * f) return {0, 0};
  const float x0 = EYE_CX[eye] + now.x - now.w / 2, x1 = x0 + now.w;
  float a = x0, b = x1;
  const float radius = min(EYE_RADIUS, h / 2), edge = min(row, h - row);
  if (edge < radius) {
    const float d = radius - edge, inset = radius - sqrtf(max(0.0f, radius * radius - d * d));
    a += inset;
    b -= inset;
  }
  const float below = row - now.top * f, s = fabsf(now.slant) * f;
  if (below < 0) return {0, 0};
  if (s > 0.5f && below < s) {
    const float seen = now.w * below / s;
    // Mắt trái giận / mắt phải buồn: còn thấy phần bên trái
    if ((now.slant > 0) == (eye == 0)) b = min(b, x0 + seen);
    else a = max(a, x1 - seen);
  }
  return {(int16_t)lroundf(a), (int16_t)lroundf(b)};
}

// Trái tim = hình vuông xoay 45 độ + hai hình tròn bán kính r
Span heartSpan(int half, float y) {
  const float r = heartR, a = r * 0.7071f, dy = y + a - 7;
  y -= 7;
  float inner = 0, outer = 2 * a - fabsf(y);
  if (fabsf(dy) < r) {
    const float c = sqrtf(r * r - dy * dy);
    outer = max(outer, a + c);
    if (y < -2 * a) inner = a - c;
  }
  if (outer <= inner) return {0, 0};
  const int16_t mid = SCREEN_W / 2, i = lroundf(inner), o = lroundf(outer);
  return half ? Span{(int16_t)(mid + i), (int16_t)(mid + o)} : Span{(int16_t)(mid - o), (int16_t)(mid - i)};
}

// Vẽ phần của a không nằm trong b
void drawMinus(Span a, Span b, int16_t y, uint16_t color) {
  if (a.from >= a.to) return;
  if (b.from >= b.to || b.to <= a.from || b.from >= a.to) {
    tft.writeFastHLine(a.from, y, a.to - a.from, color);
    return;
  }
  if (b.from > a.from) tft.writeFastHLine(a.from, y, b.from - a.from, color);
  if (a.to > b.to) tft.writeFastHLine(b.to, y, a.to - b.to, color);
}

void renderFace(bool hide, bool shrinking) {
  const uint16_t color = FACES[faceId].color;
  const bool recolor = color != drawnColor;
  tft.startWrite();
  for (int16_t i = 0; i < ROWS / 2; i++) {
    updateMotors();
    // Nhắm: từ ngoài vào giữa; mở: từ giữa ra ngoài. Xen kẽ hai mắt để chớp cùng lúc
    const int16_t k = shrinking ? ROWS / 2 - 1 - i : i;
    for (int16_t row : {(int16_t)(ROWS / 2 - 1 - k), (int16_t)(ROWS / 2 + k)}) {
      const float y = row - ROWS / 2 + 0.5f;
      for (int e = 0; e < 2; e++) {
        const Span next = hide ? Span{0, 0} : faceId == FACE_LOVE ? heartSpan(e, y) : eyeSpan(e, y);
        const int16_t sy = SCREEN_H / 2 - ROWS / 2 + row;
        drawMinus(drawn[e][row], next, sy, ST77XX_BLACK);
        drawMinus(next, recolor ? Span{0, 0} : drawn[e][row], sy, color);
        drawn[e][row] = next;
      }
    }
    if (i % 16 == 0) ESP.wdtFeed();
  }
  tft.endWrite();
  drawnColor = color;
}

void scheduleBlink() { nextBlinkAt = millis() + random(BLINK_MIN_MS, BLINK_MAX_MS); }

void blink(int times, bool wink = false) {
  if (blinksLeft) return;
  blinksLeft = times;
  winking = wink;
  blinkAt = millis();
}

void setFace(int id) {
  if (id < 0 || id == faceId) return;
  if (faceId == FACE_LOVE || id == FACE_LOVE) {  // không có dáng trung gian: xoá hẳn rồi mới vẽ
    renderFace(true, true);
    now = FACES[id].look;
  }
  faceId = id;
  heartR = 0;
  faceDirty = true;
  faceSetAt = millis();
}

void enterFace() {
  now = FACES[faceId].look;
  faceDirty = true;
  scheduleBlink();
}

void leaveFace() { renderFace(true, true); }

// Màn vừa bị xoá trắng bởi showMessage()
void forgetFace() { memset(drawn, 0, sizeof(drawn)); }

bool approach(float &value, float target) {
  if (value == target) return false;
  value += (target - value) * 0.5f;
  if (fabsf(target - value) < 1) value = target;
  return true;
}

float blinkOpen() {
  if (!blinksLeft) return 1;
  const unsigned long t = millis() - blinkAt;
  if (t < CLOSE_MS) return 1 - (float)t / CLOSE_MS;
  // Vẽ chậm có thể nhảy qua lúc nhắm hẳn; buộc phải hiện một khung nhắm
  static unsigned long shutFor = 0;
  if (shutFor != blinkAt) {
    shutFor = blinkAt;
    blinkAt = shutFor = millis() - CLOSE_MS;
    return 0;
  }
  if (t < CLOSE_MS + SHUT_MS) return 0;
  if (t < CLOSE_MS + SHUT_MS + OPEN_MS) return (float)(t - CLOSE_MS - SHUT_MS) / OPEN_MS;
  blinksLeft--;
  blinkAt = millis();
  if (!blinksLeft) scheduleBlink();
  return 1;
}

// Đang đổi nét mặt hoặc đang chớp
bool faceBusy() {
  if (faceId == FACE_LOVE) return heartR == 0;
  return faceDirty || blinksLeft || millis() - faceSetAt < 600;  // đủ để biến đổi xong
}

void updateFace() {
  if (faceId == FACE_LOVE) {
    blinksLeft = 0;
    const float beat = millis() % 900 / 900.0f;
    const float r = beat < 0.15f || (beat > 0.3f && beat < 0.45f) ? 45 : 40;
    const bool shrinking = r < heartR;
    if (r != heartR) {
      heartR = r;
      renderFace(false, shrinking);
    }
    return;
  }
  if (!blinksLeft && (long)(millis() - nextBlinkAt) >= 0) blink(random(6) ? 1 : 2);

  Look to = FACES[faceId].look;
  if (FACES[faceId].anim == BOUNCE) {
    to.y += millis() / 160 % 2 ? 8 : -8;
  } else if (FACES[faceId].anim == ORBIT) {
    const float angle = millis() % 1000 * TWO_PI / 1000;
    to.x += 22 * cosf(angle);
    to.y += 22 * sinf(angle);
  }
  bool changed = faceDirty;
  faceDirty = false;
  changed |= approach(now.w, to.w);
  changed |= approach(now.h, to.h);
  changed |= approach(now.x, to.x);
  changed |= approach(now.y, to.y);
  changed |= approach(now.top, to.top);
  changed |= approach(now.slant, to.slant);
  changed |= approach(now.bottom, to.bottom);
  changed |= approach(now.rightH, to.rightH);

  const float open = blinkOpen(), before = openNow[0];
  const float right = winking ? 1 : open;
  changed |= open != openNow[0] || right != openNow[1];
  openNow[0] = open;
  openNow[1] = right;
  if (changed) renderFace(false, open < before);
}
