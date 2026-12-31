// Trang test motor: http://<IP>/  (env motortest)
#pragma once
#include <ESP8266WebServer.h>
#include "motors.h"

ESP8266WebServer server(80);

const char MOTOR_PAGE[] PROGMEM = R"(<!doctype html><html lang="vi"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Test motor</title>
<style>body{font:18px sans-serif;max-width:460px;margin:20px auto;padding:0 12px}
.g{display:grid;grid-template-columns:1fr 1fr;gap:10px}button{font:inherit;padding:18px 6px}
#x{width:100%;margin-top:10px;background:#c22;color:#fff;border:0}input{width:100%}</style>
<h2>Test motor</h2><p>Kê xe cho bánh hổng bàn. Mỗi lần bấm quay 1 giây.</p>
<label>Tốc độ <b id="v">20</b>%<input id="s" type="range" min="1" max="100" value="20"></label>
<div class="g"><button data-l="1" data-r="0">Trái tiến</button><button data-l="0" data-r="1">Phải tiến</button>
<button data-l="-1" data-r="0">Trái lùi</button><button data-l="0" data-r="-1">Phải lùi</button>
<button data-l="1" data-r="1">Cả hai tiến</button><button data-l="-1" data-r="-1">Cả hai lùi</button></div>
<button id="x">DỪNG</button><p id="o"></p><script>
const s=document.getElementById('s'),o=document.getElementById('o');
s.oninput=()=>document.getElementById('v').textContent=s.value;
const go=u=>fetch(u).then(r=>r.text()).then(t=>o.textContent=t).catch(()=>o.textContent='Mất kết nối ESP');
document.querySelectorAll('.g button').forEach(b=>b.onclick=()=>go(`/drive?l=${b.dataset.l*s.value}&r=${b.dataset.r*s.value}&ms=1000`));
document.getElementById('x').onclick=()=>go('/stop');
</script></html>)";

void beginMotorTest() {
  server.on("/", []() { server.send_P(200, "text/html; charset=utf-8", MOTOR_PAGE); });
  server.on("/drive", []() {
    const int left = server.arg("l").toInt(), right = server.arg("r").toInt();
    drive(left, right, server.arg("ms").toInt());
    server.send(200, "text/plain; charset=utf-8", "Trái " + String(left) + "%, phải " + String(right) + "% (mức thật " + leftPower + "/" + rightPower + ")");
  });
  server.on("/stop", []() {
    stopMotors();
    server.send(200, "text/plain; charset=utf-8", "Đã dừng");
  });
  // Lý do khởi động lại lần gần nhất: xem ESP có bị sụt áp / treo khi motor chạy không
  server.on("/status", []() {
    server.send(200, "text/plain", "uptime " + String(millis() / 1000) + "s, reset: " + ESP.getResetReason() +
                                       ", heap " + String(ESP.getFreeHeap()) + "\n");
  });
  server.begin();
}
