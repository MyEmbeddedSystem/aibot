// Các cảnh trên màn: mắt, chữ, Pong, Snake (robot tự chơi), sao bay.
#pragma once
#include "face.h"

enum Scene { EYES, TEXT, PONG, SNAKE, STARS, IMAGE };  // IMAGE không gọi được từ kịch bản
const char *const SCENE_NAMES[] = {"eyes", "text", "pong", "snake", "stars"};
Scene scene = EYES;
unsigned long frameAt = 0;

bool every(unsigned long ms) {
  if (millis() - frameAt < ms) return false;
  frameAt = millis();
  return true;
}

// ---- Chữ: tự xuống dòng, canh giữa, hiện từng ký tự ----
const int TEXT_MAX = 60, LINE_MAX = 8;
char text[TEXT_MAX + 1] = "";
int lineStart[LINE_MAX], lineLen[LINE_MAX], lineCount = 0, typedLine = 0, typedChar = 0;
uint8_t textSize = 4;

int wrapText(int columns) {
  const int len = strlen(text);
  int count = 0, i = 0;
  while (i < len && count < LINE_MAX) {
    while (text[i] == ' ') i++;
    int end = min(len, i + columns);
    if (end < len && text[end] != ' ') {
      int cut = end;
      while (cut > i && text[cut] != ' ') cut--;
      if (cut > i) end = cut;
    }
    if (end == i) break;
    lineStart[count] = i;
    lineLen[count++] = end - i;
    i = end;
  }
  return count;
}

void drawChar(int line, int index, uint16_t color) {
  updateMotors();
  const int x = (SCREEN_W - lineLen[line] * 6 * textSize) / 2 + index * 6 * textSize;
  const int y = (SCREEN_H - lineCount * 9 * textSize) / 2 + line * 9 * textSize;
  tft.drawChar(x, y, text[lineStart[line] + index], color, color, textSize);
}

void enterText() {
  textSize = 4;
  lineCount = wrapText(13);
  if (lineCount > 4) {
    textSize = 3;
    lineCount = wrapText(17);
  }
  typedLine = typedChar = 0;
}

void updateText() {
  if (typedLine >= lineCount || !every(35)) return;
  drawChar(typedLine, typedChar, ST77XX_YELLOW);
  if (++typedChar >= lineLen[typedLine]) {
    typedLine++;
    typedChar = 0;
  }
}

void leaveText() {
  for (int l = 0; l < lineCount; l++)
    for (int c = 0; c < lineLen[l]; c++)
      if (l < typedLine || (l == typedLine && c < typedChar)) drawChar(l, c, ST77XX_BLACK);
}

// ---- Điểm số ở mép trên của game ----
const int16_t FIELD_TOP = 32;
String shownScore;

void showScore(const String &score) {
  if (score == shownScore) return;
  const int w = 12 * max(score.length(), shownScore.length());
  box((SCREEN_W - w) / 2 - 6, 6, w + 12, 16, ST77XX_BLACK);
  if (score.length()) printAt((SCREEN_W - 12 * (int)score.length()) / 2, 6, 2, ST77XX_WHITE, score);
  shownScore = score;
}

// ---- Pong: hai vợt máy, ngắm lệch ngẫu nhiên nên thỉnh thoảng hụt ----
const int16_t PADDLE_W = 8, PADDLE_H = 48, BALL = 10;
const int16_t PADDLE_X[] = {6, SCREEN_W - 6 - PADDLE_W};
float ballX, ballY, ballVx, ballVy;
int16_t paddleY[2], ballDrawnX, ballDrawnY, aim;
int pongScore[2];

void serveBall(bool toRight) {
  ballX = SCREEN_W / 2;
  ballY = random(FIELD_TOP + 20, SCREEN_H - 40);
  ballVx = toRight ? 6 : -6;
  ballVy = random(2) ? 3 : -3;
  aim = random(-36, 37);
}

void enterPong() {
  pongScore[0] = pongScore[1] = 0;
  serveBall(random(2));
  ballDrawnX = ballX;
  ballDrawnY = ballY;
  box(0, FIELD_TOP - 4, SCREEN_W, 2, ST77XX_BLUE);
  for (int i = 0; i < 2; i++) {
    paddleY[i] = 110;
    box(PADDLE_X[i], paddleY[i], PADDLE_W, PADDLE_H, i ? ST77XX_MAGENTA : ST77XX_CYAN);
  }
  showScore("0 - 0");
}

void updatePong() {
  if (!every(25)) return;
  ballX += ballVx;
  ballY += ballVy;
  if (ballY < FIELD_TOP) { ballY = FIELD_TOP; ballVy = fabsf(ballVy); }
  if (ballY > SCREEN_H - BALL) { ballY = SCREEN_H - BALL; ballVy = -fabsf(ballVy); }

  const int side = ballVx > 0;
  const int16_t want = constrain((int)(ballY + BALL / 2 - PADDLE_H / 2 + aim), (int)FIELD_TOP, SCREEN_H - PADDLE_H);
  const int16_t y = paddleY[side] + constrain(want - paddleY[side], -6, 6);
  moveBox(PADDLE_X[side], paddleY[side], PADDLE_X[side], y, PADDLE_W, PADDLE_H, side ? ST77XX_MAGENTA : ST77XX_CYAN);
  paddleY[side] = y;

  const bool atPaddle = side ? ballX + BALL >= PADDLE_X[1] : ballX <= PADDLE_X[0] + PADDLE_W;
  if (atPaddle) {
    if (ballY + BALL > y && ballY < y + PADDLE_H) {
      ballX = side ? PADDLE_X[1] - BALL : PADDLE_X[0] + PADDLE_W;
      ballVx = -ballVx;
      ballVy = constrain((ballY + BALL / 2 - y - PADDLE_H / 2) / 5, -5.0f, 5.0f);
      if (fabsf(ballVy) < 1) ballVy = random(2) ? 1.5f : -1.5f;
      aim = random(-36, 37);
    } else {
      pongScore[!side]++;
      serveBall(!side);
      showScore(String(pongScore[0]) + " - " + pongScore[1]);
    }
  }
  moveBox(ballDrawnX, ballDrawnY, (int16_t)ballX, (int16_t)ballY, BALL, BALL, ST77XX_WHITE);
  ballDrawnX = ballX;
  ballDrawnY = ballY;
}

void leavePong() {
  showScore("");
  box(0, FIELD_TOP - 4, SCREEN_W, 2, ST77XX_BLACK);
  box(ballDrawnX, ballDrawnY, BALL, BALL, ST77XX_BLACK);
  for (int i = 0; i < 2; i++) box(PADDLE_X[i], paddleY[i], PADDLE_W, PADDLE_H, ST77XX_BLACK);
}

// ---- Snake: đi về phía mồi, tránh đâm; bí đường thì chơi lại ----
const int CELL = 16, COLS = SCREEN_W / CELL, LINES = (SCREEN_H - FIELD_TOP) / CELL, SNAKE_MAX = 60;
struct Cell { int8_t x, y; };
Cell snake[SNAKE_MAX], food;
int snakeLen = 0;

void drawCell(Cell c, uint16_t color) { box(c.x * CELL + 1, FIELD_TOP + c.y * CELL + 1, CELL - 2, CELL - 2, color); }

bool onSnake(Cell c, int length) {
  for (int i = 0; i < length; i++)
    if (snake[i].x == c.x && snake[i].y == c.y) return true;
  return false;
}

void placeFood() {
  do food = {(int8_t)random(COLS), (int8_t)random(LINES)};
  while (onSnake(food, snakeLen));
  drawCell(food, ST77XX_RED);
}

void enterSnake() {
  snakeLen = 3;
  for (int i = 0; i < snakeLen; i++) {
    snake[i] = {(int8_t)(5 - i), (int8_t)(LINES / 2)};
    drawCell(snake[i], ST77XX_GREEN);
  }
  placeFood();
  showScore("0");
}

void leaveSnake() {
  for (int i = 0; i < snakeLen; i++) drawCell(snake[i], ST77XX_BLACK);
  drawCell(food, ST77XX_BLACK);
  showScore("");
}

void updateSnake() {
  if (!every(90)) return;
  const Cell steps[] = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};
  int best = 10000;
  Cell next = snake[0];
  for (const Cell &s : steps) {
    const Cell c = {(int8_t)(snake[0].x + s.x), (int8_t)(snake[0].y + s.y)};
    if (c.x < 0 || c.y < 0 || c.x >= COLS || c.y >= LINES || onSnake(c, snakeLen - 1)) continue;
    int exits = 0;
    for (const Cell &t : steps) {
      const Cell d = {(int8_t)(c.x + t.x), (int8_t)(c.y + t.y)};
      exits += d.x >= 0 && d.y >= 0 && d.x < COLS && d.y < LINES && !onSnake(d, snakeLen - 1);
    }
    const int cost = abs(c.x - food.x) + abs(c.y - food.y) + (exits ? 0 : 1000);
    if (cost < best) { best = cost; next = c; }
  }
  if (best == 10000 || snakeLen >= SNAKE_MAX) {
    leaveSnake();
    enterSnake();
    return;
  }
  const bool ate = next.x == food.x && next.y == food.y;
  if (ate) snakeLen++;
  else drawCell(snake[snakeLen - 1], ST77XX_BLACK);
  memmove(snake + 1, snake, (snakeLen - 1) * sizeof(Cell));
  snake[0] = next;
  drawCell(next, ST77XX_GREEN);
  if (ate) {
    placeFood();
    showScore(String(snakeLen - 3));
  }
}

// ---- Sao bay từ giữa màn ra ----
const int STAR_COUNT = 36;
struct Star { float x, y, z; int16_t px, py; uint8_t size; } stars[STAR_COUNT];

void newStar(Star &s, float z) { s = {(float)random(-160, 161), (float)random(-120, 121), z, 0, 0, 0}; }

void enterStars() {
  for (Star &s : stars) newStar(s, random(20, 101) / 100.0f);
}

void updateStars() {
  if (!every(30)) return;
  for (Star &s : stars) {
    box(s.px, s.py, s.size, s.size, ST77XX_BLACK);
    s.z -= 0.025f;
    const float x = s.z > 0.05f ? SCREEN_W / 2 + s.x / s.z : -1, y = s.z > 0.05f ? SCREEN_H / 2 + s.y / s.z : -1;
    if (x < 0 || y < 0 || x >= SCREEN_W - 4 || y >= SCREEN_H - 4) {
      newStar(s, 1);
      continue;
    }
    s.px = x;
    s.py = y;
    s.size = s.z > 0.7f ? 1 : s.z > 0.4f ? 2 : 4;
    box(s.px, s.py, s.size, s.size, ST77XX_WHITE);
  }
}

void leaveStars() {
  for (Star &s : stars) box(s.px, s.py, s.size, s.size, ST77XX_BLACK);
}

// ---- Ảnh từ PC: nhận tới đâu vẽ tới đó, ESP không đủ RAM để giữ cả ảnh ----
void enterImage() {}
void updateImage() {}
void leaveImage() { tft.fillScreen(ST77XX_BLACK); }

// ---- Chuyển cảnh ----
void (*const ENTER[])() = {enterFace, enterText, enterPong, enterSnake, enterStars, enterImage};
void (*const UPDATE[])() = {updateFace, updateText, updatePong, updateSnake, updateStars, updateImage};
void (*const LEAVE[])() = {leaveFace, leaveText, leavePong, leaveSnake, leaveStars, leaveImage};

// Đang ở cảnh đó rồi thì giữ nguyên, để game chơi tiếp qua nhiều kịch bản
void setScene(Scene next, const char *newText = nullptr) {
  if (next == scene && (next != TEXT || !newText || !strcmp(newText, text))) return;
  LEAVE[scene]();
  if (newText) strlcpy(text, newText, sizeof(text));
  scene = next;
  ENTER[scene]();
}

// Mỗi gói: 2 byte số hàng đầu (thấp trước) rồi các hàng trọn vẹn, RGB565 thấp trước. Hàng 0 = ảnh mới
void drawImagePart(const uint8_t *data, unsigned int length) {
  alignas(4) static uint16_t pixels[SCREEN_W * 2];  // SPI đọc từng 4 byte, lệch là ESP sập
  const unsigned int bytes = length - 2, rows = bytes / (SCREEN_W * 2);
  if (length < 2 || !rows || bytes % (SCREEN_W * 2) || bytes > sizeof(pixels)) return;
  const unsigned int y = data[0] | data[1] << 8;
  if (y + rows > SCREEN_H) return;
  if (y == 0) setScene(IMAGE);
  if (scene != IMAGE) return;  // đã chuyển cảnh khác giữa chừng
  memcpy(pixels, data + 2, bytes);
  tft.startWrite();
  tft.setAddrWindow(0, y, SCREEN_W, rows);
  tft.writePixels(pixels, bytes / 2);
  tft.endWrite();
}

void updateScene() { UPDATE[scene](); }

// Hình đang đổi dở; chờ xong mới cho bánh quay, vì vẽ lúc motor chạy dễ bị nhiễu và sót vết
bool sceneBusy() { return scene == EYES ? faceBusy() : scene == TEXT && typedLine < lineCount; }

// ---- Quét dọn: motor chạy có lúc làm nhiễu màn, lệnh xoá bị mất nên sót vết của khung trước.
// ESP không đọc lại được từ màn để biết, nên cứ lần lượt vẽ lại đúng từng hàng. ----
struct Run { int16_t from, to; uint16_t color; };

// Vẽ trọn một hàng: các đoạn màu (xếp từ trái sang), còn lại là đen
void paintRow(int16_t y, const Run *runs, int count) {
  int16_t x = 0;
  tft.startWrite();
  for (int i = 0; i < count; i++) {
    const int16_t from = max(x, runs[i].from), to = min(SCREEN_W, runs[i].to);
    if (from >= to) continue;
    if (from > x) tft.writeFastHLine(x, y, from - x, ST77XX_BLACK);
    tft.writeFastHLine(from, y, to - from, runs[i].color);
    x = to;
  }
  if (x < SCREEN_W) tft.writeFastHLine(x, y, SCREEN_W - x, ST77XX_BLACK);
  tft.endWrite();
}

// Chữ có nền đen, chiếm trọn ô 6x8
void printSolid(int16_t x, int16_t y, uint8_t size, uint16_t color, char c) {
  tft.drawChar(x, y, c, color, ST77XX_BLACK, size);
}

void scrubText(int16_t y) {
  const int16_t lineH = 9 * textSize, top = (SCREEN_H - lineCount * lineH) / 2;
  if (y < top || y >= top + lineCount * lineH) return paintRow(y, nullptr, 0);
  if (typedLine < lineCount) return;  // đang gõ chữ, để lượt sau
  const int line = (y - top) / lineH, row = (y - top) % lineH;
  const int16_t w = lineLen[line] * 6 * textSize, x = (SCREEN_W - w) / 2;
  if (row >= 8 * textSize) return paintRow(y, nullptr, 0);
  box(0, y, x, 1, ST77XX_BLACK);
  box(x + w, y, SCREEN_W - x - w, 1, ST77XX_BLACK);
  if (row) return;
  for (int c = 0; c < lineLen[line]; c++) printSolid(x + c * 6 * textSize, y, textSize, ST77XX_YELLOW, text[lineStart[line] + c]);
}

void scrubScore(int16_t y) {
  const int16_t w = 12 * shownScore.length(), x = (SCREEN_W - w) / 2;
  if (y < 6 || y >= 22) return paintRow(y, nullptr, 0);
  box(0, y, x, 1, ST77XX_BLACK);
  box(x + w, y, SCREEN_W - x - w, 1, ST77XX_BLACK);
  if (y == 6)
    for (unsigned i = 0; i < shownScore.length(); i++) printSolid(x + 12 * i, y, 2, ST77XX_WHITE, shownScore[i]);
}

void scrubRow(int16_t y) {
  Run runs[COLS];
  int count = 0;
  if (scene == EYES) {
    const int16_t row = y - (SCREEN_H - ROWS) / 2;
    if (row >= 0 && row < ROWS)
      for (int e = 0; e < 2; e++) runs[count++] = {drawn[e][row].from, drawn[e][row].to, drawnColor};
  } else if (scene == TEXT) {
    return scrubText(y);
  } else if (scene == PONG) {
    if (y == FIELD_TOP - 4 || y == FIELD_TOP - 3) runs[count++] = {0, SCREEN_W, ST77XX_BLUE};
    else if (y < FIELD_TOP) return scrubScore(y);
    if (y >= paddleY[0] && y < paddleY[0] + PADDLE_H) runs[count++] = {PADDLE_X[0], (int16_t)(PADDLE_X[0] + PADDLE_W), ST77XX_CYAN};
    if (y >= ballDrawnY && y < ballDrawnY + BALL) runs[count++] = {ballDrawnX, (int16_t)(ballDrawnX + BALL), ST77XX_WHITE};
    if (y >= paddleY[1] && y < paddleY[1] + PADDLE_H) runs[count++] = {PADDLE_X[1], (int16_t)(PADDLE_X[1] + PADDLE_W), ST77XX_MAGENTA};
  } else if (scene == SNAKE) {
    if (y < FIELD_TOP) return scrubScore(y);
    const int8_t line = (y - FIELD_TOP) / CELL;
    const int inCell = (y - FIELD_TOP) % CELL;
    if (inCell > 0 && inCell < CELL - 1)
      for (int8_t col = 0; col < COLS; col++) {
        const bool isFood = food.x == col && food.y == line;
        if (!isFood && !onSnake({col, line}, snakeLen)) continue;
        runs[count++] = {(int16_t)(col * CELL + 1), (int16_t)(col * CELL + CELL - 1), isFood ? ST77XX_RED : ST77XX_GREEN};
      }
  }
  paintRow(y, runs, count);  // sao bay: chỉ xoá đen, sao tự vẽ lại ở khung sau
}

int16_t scrubY = 0;
int urgentRows = 0;  // vừa đổi cảnh hoặc vừa nhúc nhích: quét nhanh một lượt

// Mỗi giây gọi màn dậy phòng khi mất cấu hình; xe đứng yên thì quét dọn liên tục
void keepDisplayAlive(bool moving) {
  static unsigned long wokeAt = 0, scrubAt = 0;
  static Scene lastScene = EYES;
  if (millis() - wokeAt >= 1000) {
    wokeAt = millis();
    wakeDisplay();
  }
  if (scene == IMAGE) {  // không giữ ảnh nên không vẽ lại được
    lastScene = scene;
    return;
  }
  if (moving || scene != lastScene) urgentRows = SCREEN_H;
  lastScene = scene;
  if (moving || (!urgentRows && millis() - scrubAt < 15)) return;
  scrubAt = millis();
  for (int i = urgentRows ? 4 : 1; i > 0; i--) {  // một hàng ~5 ms
    scrubRow(scrubY);
    scrubY = (scrubY + 1) % SCREEN_H;
    if (urgentRows) urgentRows--;
  }
}

// Sau showMessage(): xoá màn rồi về lại mắt
void resetScene() {
  tft.fillScreen(ST77XX_BLACK);
  forgetFace();
  shownScore = "";
  scene = EYES;
  setFace(0);
  enterFace();
}
