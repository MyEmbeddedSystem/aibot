// Chạy kịch bản JSON nhận từ PC, ví dụ: {"id":1,"steps":[{"face":"happy","move":"wiggle","ms":3000}]}
#pragma once
#include <ArduinoJson.h>

#include "moves.h"
#include "scenes.h"

const int STEP_MAX = 8;
const unsigned long STEP_MIN_MS = 200, STEP_MAX_MS = 5000, IDLE_MS = 8000;

struct Step {
  int8_t scene, face;  // -1 = giữ nguyên
  uint8_t blinks, amount;
  bool wink;
  uint16_t ms;
  char move[16];
  char text[TEXT_MAX + 1];
};
struct Script {
  long id;
  int count;
  Step steps[STEP_MAX];
} script, waiting;

bool manual = false;  // người dùng đang tự lái: kịch bản chỉ đổi được hình, không được đụng bánh xe
int stepIndex = 0;
unsigned long stepAt = 0, idleSince = 0;
void (*onScriptDone)(long id) = nullptr;

bool parseScript(const uint8_t *json, size_t length, Script &out) {
  JsonDocument doc;
  if (deserializeJson(doc, json, length)) return false;
  out.id = doc["id"] | 0L;
  out.count = 0;
  for (JsonObject o : doc["steps"].as<JsonArray>()) {
    if (out.count == STEP_MAX) break;
    Step &s = out.steps[out.count++];
    s.scene = -1;
    for (int i = 0; i < IMAGE; i++)
      if (!strcmp(o["screen"] | "", SCENE_NAMES[i])) s.scene = i;
    s.face = findFace(o["face"] | "");
    s.blinks = constrain(o["blink"] | 0, 0, 3);
    s.wink = o["wink"] | false;
    s.amount = constrain(o["amount"] | 1, 1, 3);
    s.ms = constrain(o["ms"] | 1000L, (long)STEP_MIN_MS, (long)STEP_MAX_MS);
    strlcpy(s.move, o["move"] | "", sizeof(s.move));
    strlcpy(s.text, o["text"] | "", sizeof(s.text));
    for (char *c = s.text; *c; c++)
      if (*c < 32 || *c > 126) *c = '?';  // font chỉ có ASCII
    if (s.scene == -1 && s.face >= 0) s.scene = EYES;
    if (s.scene == TEXT && !s.text[0]) s.scene = -1;
  }
  return out.count > 0;
}

void beginStep() {
  const Step &s = script.steps[stepIndex];
  stepAt = millis();
  if (!manual) startMove(s.move, s.amount);
  if (s.face >= 0) setFace(s.face);
  if (s.scene >= 0) setScene((Scene)s.scene, s.scene == TEXT ? s.text : nullptr);
  if (s.wink) blink(1, true);
  else if (s.blinks) blink(s.blinks);
}

// Kịch bản mới chờ kịch bản đang chạy xong; tới sau thì thay bản đang chờ
void queueScript(const Script &next) { waiting = next; }

void stopScript() {
  stopMoves();
  script.count = waiting.count = 0;
  idleSince = millis();
}

void setManual(bool on) {
  if (on == manual) return;
  stopScript();
  manual = on;
}

void updateScript() {
  updateMotors();
  if (driveMs || !sceneBusy()) updateMoves();
  if (script.count) {
    if (millis() - stepAt < script.steps[stepIndex].ms || moving()) return;
    if (++stepIndex < script.count) return beginStep();
    if (onScriptDone) onScriptDone(script.id);
    script.count = 0;
    idleSince = millis();
  }
  if (waiting.count) {
    script = waiting;
    waiting.count = 0;
    stepIndex = 0;
    beginStep();
  } else if (millis() - idleSince > IDLE_MS && scene != IMAGE && (scene != EYES || faceId != 0)) {
    setFace(0);  // PC im lặng: về mắt bình thường, tự chớp
    setScene(EYES);
  }
}
