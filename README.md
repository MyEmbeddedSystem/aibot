# aibot — Robot AI để bàn

Robot mini để bàn khung LEGO Technic, có màn hình trợ lý AI và tự chạy bằng 2 motor.

- **ESP-12S** trên xe: màn hình, động cơ, cảm biến, nạp code và debug qua Wi-Fi.
- **PC / laptop**: lấy AI response từ `agy cli` hoặc Codex, tính điều hướng, gửi lệnh xuống xe.

> **Trạng thái:** màn hình đã chạy trên mạch thật (mắt, chữ, Pong, Snake), hai motor đã quay, điều khiển qua MQTT. Tiếp theo: **chỉnh cử động khi xe chạy trên bàn**.

![Robot nhìn chéo từ phía trước](docs/images/robot-iso.png)

| Bên hông | Phía sau | Từ trên xuống |
|---|---|---|
| ![Bên hông](docs/images/robot-side.png) | ![Phía sau](docs/images/robot-rear.png) | ![Từ trên xuống](docs/images/robot-top.png) |

Dựng trên [Technic Studio 3D](https://technic-studio-3d.web.app/), 105 part, khoảng **92 × 99 × 129 mm**. Công tắc ở hông phải, bắt vào tấm nhựa 2 mm khoét lỗ 20 mm (tự cắt hoặc in 3D) bằng 3 ốc M3.

**LEGO cần có**

| Nhóm | Số lượng |
|---|---|
| Thanh, khung | 4 thanh 1×15, 4 thanh L 3×5, 4 thanh T 3×3, 1 khung 5×7, 1 khung 7×11 |
| Trục, khớp | 12 trục 7L, 8 khớp vuông góc |
| Chốt, bạc | 16 chốt 2L, 14 bạc 1L, 27 bạc ½L |

**Khi lắp phải làm thêm:** siết 2 dây rút mỗi motor, giữ khay pin bằng băng gai hoặc dây rút, dán màn hình và các mạch bằng băng keo xốp 2 mặt có lót cách điện.

## Linh kiện

| Khối | Linh kiện | Tình trạng |
|---|---|---|
| Điều khiển | ESP-12S + đế MakerLab.vn, đã nạp sẵn OTA | Có |
| Màn hình | TFT 2.0" 240×320 SPI `GMT020-02-7P` | Có |
| Động cơ | 2 motor giảm tốc vàng TT | Có |
| Driver | TB6612FNG | Có |
| Pin | 3 cell 18650 2500mAh + khay 3S | Có |
| Bảo vệ pin | BMS 3S 12.6V | Có |
| Hạ áp | 2 × LM2596 (5V và 3.3V) | Có |
| Công tắc | KCD1 tròn, 2 chân, 6A | Đã chọn |
| Khung | LEGO Technic, 2 bánh Ø65, 1 bánh Ø38 | – |
| Tụ | 3 × 100 µF 25V | Có |
| Sạc | Bộ sạc rời cho 18650 | Cần xác nhận |
| Bổ sung sau | Cầu chì 3A, trở 10 kΩ | Chưa có |
| Cảm biến (làm sau) | VL53L0X, MPU6050 | – |

## Cách xe hoạt động

- Mỗi motor kéo một bánh lớn phía sau. Rẽ và quay bằng cách cho 2 bánh chạy **lệch tốc**.
- Bánh Ø38 phía trước cố định, chỉ lăn. Dán băng dính trơn lên lốp để quay nhẹ hơn.
- Sạc bằng cách thay cả 3 cell trong khay.

## Nối dây

> Phần màn hình đã chạy trên mạch thật, hai motor đã quay nhưng chưa cân tốc độ. Đọc [`docs/WIRING.md`](docs/WIRING.md) trước khi cấp điện: có thứ tự bật nguồn và phần an toàn.

![Sơ đồ nối dây màu](docs/images/wiring.svg)

Bản chữ, cùng nội dung:

```text
+----------------------+         +----------------+         +------------------+
|     KHAY PIN 3S      |         |     BMS 3S     |         |  CÔNG TẮC KCD1   |
|----------------------|         |----------------|         |------------------|
| +  (cell 3)   ~11.1V |-------->| B+          P+ |-------->| chân 1           |
| giữa cell 2-3  ~7.4V |-------->| B2             |         | chân 2           |
| giữa cell 1-2  ~3.7V |-------->| B1             |         +------------------+
| -  (cell 1)       0V |-------->| B-          P- |--------> GND CHUNG      |
+----------------------+         +----------------+                         |
                                                          12V sau công tắc  |
                  +-----------------------------------+---------------------+
                  |                                   |
                  v                                   v
   +-----------------------------+     +-----------------------------+
   |          LM2596 #1          |     |          LM2596 #2          |
   |-----------------------------|     |-----------------------------|
   | IN+  <- chân 2 công tắc     |     | IN+  <- chân 2 công tắc     |
   | IN-  <- GND chung           |     | IN-  <- GND chung           |
   | CHỈNH RA 5.0V TRƯỚC         |     | CHỈNH RA 3.3V TRƯỚC         |
   | OUT+ -> TB6612 VM           |     | OUT+ -> 3V3 (ESP, màn, TB)  |
   | OUT- -> GND chung           |     | OUT- -> GND chung           |
   +-----------------------------+     +-----------------------------+
                  | 5V                                | 3.3V
                  v                                   v
   +-----------------------------+     +-----------------------------+
   |          TB6612FNG          |     |           ESP-12S           |
   |-----------------------------|     |-----------------------------|
   | VM   <- 5V   (LM2596 #1)    |     | 3V3  <- 3.3V (LM2596 #2)    |
   | VCC  <- 3.3V (LM2596 #2)    |     | GND  <- GND chung           |
   | STBY <- IO5                 |<----| IO5  -> TB6612 STBY         |
   | AIN1 <- IO16                |<----| IO16 -> TB6612 AIN1         |
   | AIN2 <- IO2                 |<----| IO2  -> TB6612 AIN2         |
   | BIN1 <- IO15                |<----| IO15 -> TB6612 BIN1         |
   | BIN2 <- IO12                |<----| IO12 -> TB6612 BIN2         |
   | PWMA <- 3.3V                |     | IO14 -> màn SCL             |
   | PWMB <- 3.3V                |     | IO13 -> màn SDA             |
   | GND  <- GND chung           |     | IO0  -> màn DC              |
   | AO1, AO2 -> motor trái      |     | IO4  -> màn CS              |
   | BO1, BO2 -> motor phải      |     | RST  -> màn RST             |
   +-----------------------------+     +-----------------------------+
          |               |                           |
          v               v                           v
   +-------------+ +-------------+     +-----------------------------+
   |  MOTOR TRÁI | |  MOTOR PHẢI |     |     MÀN TFT GMT020-02-7P    |
   |-------------| |-------------|     |-----------------------------|
   | AO1, AO2    | | BO1, BO2    |     | GND  <- GND chung           |
   +-------------+ +-------------+     | VCC  <- 3.3V (LM2596 #2)    |
                                       | SCL  <- IO14                |
                                       | SDA  <- IO13                |
                                       | RST  <- RST                 |
                                       | DC   <- IO0                 |
                                       | CS   <- IO4                 |
                                       +-----------------------------+
```

GND của tất cả nối chung về **P−** của BMS. Cầu chì 3A sẽ lắp thêm giữa P+ và công tắc.

**Chỉnh LM2596 ra đúng 5V và 3.3V bằng đồng hồ trước khi nối ESP và màn hình.**

## Lộ trình

- [x] Chọn linh kiện, bố trí khung, sơ đồ dây
- [x] Khung firmware: Wi-Fi, OTA
- [x] Màn hình: mắt nhiều cảm xúc, chữ, Pong, Snake, sao bay
- [x] Trang web: lái WASD, gửi ảnh, chiếu video từ máy tính
- [x] Điều khiển bằng Claude qua MQTT: [`docs/MQTT.md`](docs/MQTT.md)
- [ ] Động cơ: tiến, lùi, quay, tự dừng khi mất lệnh
- [ ] PC gửi AI response xuống màn hình
- [ ] Cảm biến khoảng cách và góc quay
- [ ] Điều hướng cơ bản

## Tài liệu

| File | Nội dung |
|---|---|
| [`docs/SPEC.md`](docs/SPEC.md) | Yêu cầu chi tiết, giao thức PC ↔ ESP, các mốc, câu hỏi mở |
| [`docs/WIRING.md`](docs/WIRING.md) | Nối dây từng chân, thứ tự bật nguồn lần đầu, an toàn |
| [`docs/MQTT.md`](docs/MQTT.md) | MQTT server, lệnh điều khiển, giao thức kịch bản |
| [`brain/`](brain/) | MQTT server, trang lái WASD và lệnh điều khiển trên PC (Node.js) |
| [`firmware/`](firmware/) | Code ESP-12S (PlatformIO). Nạp qua Wi-Fi: `pio run -e ota -t upload`, sửa IP ở `platformio.ini` |

`ai_rover_sim.py` và `front_steer_sim.py` là mô phỏng MuJoCo của thiết kế trước (N20 + servo), chưa cập nhật theo thiết kế này.
