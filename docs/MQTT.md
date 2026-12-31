# Điều khiển qua MQTT

```text
Claude (skill aibot) -> brain/robot.js -> brain/server.js (MQTT, cổng 1883) -> ESP
```

## Chạy

```bash
cd brain
npm install        # lần đầu, cần Node 20+
npm start          # MQTT server, để cửa sổ này mở
node robot.js status
node robot.js play kichban.json
node robot.js stop
```

ESP không ghi cứng IP của PC: server phát gói UDP `aibot-mqtt` tới cổng 4210 mỗi 2 giây, ESP nghe được thì nối tới địa chỉ đã gửi. PC và ESP phải cùng mạng WiFi. Tường lửa của PC phải cho Node nhận kết nối vào.

Tài khoản `aibot`, mật khẩu là `mqtt_pass` trong `firmware/platformio.ini`; đổi ở đó rồi nạp lại ESP. MQTT không mã hoá, chỉ dùng trong mạng nhà.

## Topic

| Topic | Chiều | Nội dung |
|---|---|---|
| `aibot/script` | PC → ESP | `{"id":12,"steps":[{"face":"happy","move":"wiggle","ms":2000}]}` |
| `aibot/stop` | PC → ESP | Bất kỳ: tắt motor, bỏ hết kịch bản |
| `aibot/spi` | PC → ESP | Tốc độ vẽ màn (Hz) để thử, mất khi khởi động lại: `node robot.js spi 2000000` |
| `aibot/done` | ESP → PC | `id` của kịch bản vừa diễn xong |
| `aibot/online` | ESP → PC | `1` / `0` (retained, `0` do server gửi khi ESP mất kết nối) |
| `aibot/info` | ESP → PC | IP, lý do khởi động lại, bộ nhớ trống (retained) |
| `aibot/player` | PC → PC | Mã lượt diễn mới, để lượt cũ tự kết thúc |

Các trường của một bước: xem [skill](../.claude/skills/aibot/SKILL.md). Tên mặt, cảnh, cử động khai báo ở `firmware/src/{face,scenes,moves}.h` và `brain/script.js`; `npm test` kiểm tra hai bên khớp nhau.

## Cách firmware giữ xe không chạy xa

- PC chỉ chọn được tên cử động và độ lớn 1-3, không đặt được tốc độ hay thời gian chạy motor.
- Mỗi cử động đi rồi quay lại đúng bằng thời gian đó, hoặc chỉ xoay tại chỗ; mỗi nhịp dài nhất 2,4 giây, tăng và giảm tốc từ từ.
- Kịch bản mới chờ kịch bản cũ xong nên không cắt ngang lúc xe chưa quay về.
- Hết kịch bản thì đứng yên; 8 giây không có gì mới thì về mắt bình thường.

Xe không có cảm biến nên bánh trượt vẫn làm lệch dần. Chỉnh `MOVE_SPEED` và cột `ms` trong `moves.h` và `LEFT_MIN`, `RIGHT_MIN` trong `motors.h`.
