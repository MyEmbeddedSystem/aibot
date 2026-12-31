# Điều khiển qua MQTT

```text
Claude (skill aibot) -> brain/robot.js -> brain/server.js (MQTT, cổng 1883) -> ESP
```

## Chạy

```bash
cd brain
npm install        # lần đầu, cần Node 20+
npm start          # MQTT server + trang lái http://localhost:8080, để cửa sổ này mở
node robot.js status
node robot.js play kichban.json
node robot.js stop
```

ESP không ghi cứng IP của PC: server phát gói UDP `aibot-mqtt` tới cổng 4210 mỗi 2 giây, ESP nghe được thì nối tới địa chỉ đã gửi. PC và ESP phải cùng mạng WiFi. Tường lửa của PC phải cho Node nhận kết nối vào.

Tài khoản `aibot`, mật khẩu là `mqtt_pass` trong `firmware/platformio.ini`; đổi ở đó rồi nạp lại ESP. MQTT không mã hoá, chỉ dùng trong mạng nhà.

## Trang lái xe

Mở http://localhost:8080 trên máy đang chạy server.

- **Tự lái**: giữ W A S D hoặc phím mũi tên, thả ra là dừng; phím cách để dừng gấp. Server vừa bật thì ở chế độ này.
- **Gửi ảnh**: chọn file, dán (Ctrl+V) hoặc kéo thả, tự cắt giữa cho vừa màn. Ảnh nằm trên màn tới khi có hình khác.
- **Chiếu video**: chọn một tab hoặc cửa sổ, kéo chuột trên hình xem trước để chọn vùng. Không có tiếng.
- **Tốc độ màn**: mặc định 1 MHz. Tăng lên thì mượt hơn, nhưng quá mức thì hình loạn; khi đó kéo về 1.
- **Kịch bản**: robot tự diễn các tiết mục trong `brain/shows.json`, xáo trộn thứ tự. Đóng trang quá 90 giây thì ngừng diễn.

Trang gọi REST tới server (`POST /mode`, `/drive`, `/face`, `/image`, `/video`, `/screen`, `/stop`, `GET /state`), server chuyển sang MQTT. Server chỉ nhận từ chính máy này.

### Đường đi của video

Video không qua MQTT: server nối TCP tới cổng 4211 của ESP (IP lấy từ `aibot/info`), ESP chỉ nhận từ máy đang chạy MQTT server.

- Mỗi khung chỉ gửi các ô 16×8 đã đổi: 2 byte (cột, hàng) + 256 byte RGB565 (cao trước).
- `255 255` = hết khung, ESP vẽ xong trả 1 byte rồi trang mới gửi khung tiếp. `254 0` = xoá đen.

Đo trên robot thật với hình thử một quả bóng chạy (chỉ đo tốc độ gửi, màn có hiện đúng ở mức đó không thì phải nhìn):

| Cỡ | Tốc độ màn | Khung/giây |
|---|---|---|
| 160×120 | 1 MHz | ~12 |
| 160×120 | 4 MHz | ~20 |
| 160×120 | 8 MHz | ~25 |
| 320×240 | 8 MHz | ~12 |

## Topic

| Topic | Chiều | Nội dung |
|---|---|---|
| `aibot/script` | PC → ESP | `{"id":12,"steps":[{"face":"happy","move":"wiggle","ms":2000}]}` |
| `aibot/stop` | PC → ESP | Bất kỳ: tắt motor, bỏ hết kịch bản |
| `aibot/mode` | PC → ESP | `manual` / `script` (retained) |
| `aibot/drive` | PC → ESP | `trái phải`, mỗi bánh −100 đến 100, ví dụ `40 -40`. Chỉ nhận ở chế độ `manual`; quá 0,4 giây không có lệnh mới thì tự dừng |
| `aibot/image` | PC → ESP | Ảnh 320×240 chia 120 gói: 2 byte số hàng + 2 hàng RGB565, đều thấp trước |
| `aibot/spi` | PC → ESP | Tốc độ vẽ màn (Hz) để thử, mất khi khởi động lại: `node robot.js spi 2000000` |
| `aibot/done` | ESP → PC | `id` của kịch bản vừa diễn xong |
| `aibot/online` | ESP → PC | `1` / `0` (retained, `0` do server gửi khi ESP mất kết nối) |
| `aibot/info` | ESP → PC | IP, lý do khởi động lại, bộ nhớ trống (retained) |
| `aibot/player` | PC → PC | Mã lượt diễn mới, để lượt cũ tự kết thúc |

Các trường của một bước: xem [skill](../.claude/skills/aibot/SKILL.md). Tên mặt, cảnh, cử động khai báo ở `firmware/src/{face,scenes,moves}.h` và `brain/script.js`; `npm test` kiểm tra hai bên khớp nhau.

## Cách firmware giữ xe không chạy xa (chế độ kịch bản)

- PC chỉ chọn được tên cử động và độ lớn 1-3, không đặt được tốc độ hay thời gian chạy motor.
- Mỗi cử động đi rồi quay lại đúng bằng thời gian đó, hoặc chỉ xoay tại chỗ; mỗi nhịp dài nhất 2,4 giây, tăng và giảm tốc từ từ.
- Kịch bản mới chờ kịch bản cũ xong nên không cắt ngang lúc xe chưa quay về.
- Hết kịch bản thì đứng yên; 8 giây không có gì mới thì về mắt bình thường.

Xe không có cảm biến nên bánh trượt vẫn làm lệch dần. Chỉnh `MOVE_SPEED` và cột `ms` trong `moves.h` và `LEFT_MIN`, `RIGHT_MIN` trong `motors.h`.
