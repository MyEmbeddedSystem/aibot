# aibot — Robot AI để bàn

Robot mini để bàn khung LEGO Technic, có màn hình trợ lý AI và tự chạy bằng 2 motor.

- **ESP-12S** trên xe: màn hình, động cơ, cảm biến, nạp code và debug qua Wi-Fi.
- **PC / laptop**: lấy AI response từ `agy cli` hoặc Codex, tính điều hướng, gửi lệnh xuống xe.

> **Trạng thái:** đang lên plan, chưa có firmware. Làm trước: **màn hình + động cơ**.

![Robot nhìn chéo từ phía trước](docs/images/robot-iso.png)

| Bên hông | Phía sau | Từ trên xuống |
|---|---|---|
| ![Bên hông](docs/images/robot-side.png) | ![Phía sau](docs/images/robot-rear.png) | ![Từ trên xuống](docs/images/robot-top.png) |

Dựng trên [Technic Studio 3D](https://technic-studio-3d.web.app/), khoảng **92 × 103 × 129 mm**. Trong hình có vài món thế chỗ vì web chưa có part đúng:

| Trong hình | Thật ra là |
|---|---|
| 2 mạch xanh sau màn hình | 2 LM2596 |
| Mạch xanh dưới khay pin | BMS 3S |
| Công tắc đỏ chữ nhật phía sau | KCD1 tròn, lỗ 20 mm |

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
| Tụ | 2 × 470 µF | Cần xác nhận |
| Sạc | Bộ sạc rời cho 18650 | Cần xác nhận |
| Bổ sung sau | Cầu chì 3A, trở 10 kΩ | Chưa có |
| Cảm biến (làm sau) | VL53L0X, MPU6050 | – |

## Cách xe hoạt động

- Mỗi motor kéo một bánh lớn phía sau. Rẽ và quay bằng cách cho 2 bánh chạy **lệch tốc**.
- Bánh Ø38 phía trước cố định, chỉ lăn. Dán băng dính trơn lên lốp để quay nhẹ hơn.
- Sạc bằng cách thay cả 3 cell trong khay.

## Nối dây

> Sơ đồ theo plan, **chưa test trên mạch thật**. Đọc [`docs/WIRING.md`](docs/WIRING.md) trước khi cấp điện: có thứ tự bật nguồn và phần an toàn.

```mermaid
flowchart LR
  PIN["3 cell 18650<br/>khay 3S"] --> BMS["BMS 3S"]
  BMS -->|"P+"| SW["Công tắc KCD1"]
  SW --> L5["LM2596 #1<br/>5V"]
  SW --> L3["LM2596 #2<br/>3.3V"]
  L5 -->|"VM"| DRV["TB6612FNG"]
  L3 --> ESP["ESP-12S"]
  L3 --> TFT["Màn TFT 2.0"]
  L3 -->|"VCC"| DRV
  ESP -->|"SPI"| TFT
  ESP -->|"điều khiển"| DRV
  DRV --> ML["Motor trái"]
  DRV --> MR["Motor phải"]
```

GND của tất cả nối chung về **P−** của BMS.

| Màn hình | ESP |
|---|---|
| VCC / GND | 3V3 / GND |
| SCL | IO14 |
| SDA | IO13 |
| DC | IO0 |
| CS | IO15 |
| RST | RST |

| TB6612FNG | Nối vào |
|---|---|
| VM | 5V |
| VCC, PWMA, PWMB | 3.3V |
| STBY | IO5 |
| AIN1 / AIN2 | IO16 / IO2 |
| BIN1 / BIN2 | IO4 / IO12 |
| AO1, AO2 | Motor trái |
| BO1, BO2 | Motor phải |

**Chỉnh LM2596 ra đúng 5V và 3.3V bằng đồng hồ trước khi nối ESP và màn hình.**

## Lộ trình

- [x] Chọn linh kiện, bố trí khung, sơ đồ dây
- [ ] Khung firmware: Wi-Fi, OTA
- [ ] Màn hình: chữ, trạng thái, mắt
- [ ] Động cơ: tiến, lùi, quay, tự dừng khi mất lệnh
- [ ] PC gửi AI response xuống màn hình
- [ ] Cảm biến khoảng cách và góc quay
- [ ] Điều hướng cơ bản

## Tài liệu

| File | Nội dung |
|---|---|
| [`docs/SPEC.md`](docs/SPEC.md) | Yêu cầu chi tiết, giao thức PC ↔ ESP, các mốc, câu hỏi mở |
| [`docs/WIRING.md`](docs/WIRING.md) | Nối dây từng chân, thứ tự bật nguồn lần đầu, an toàn |

`ai_rover_sim.py` và `front_steer_sim.py` là mô phỏng MuJoCo của thiết kế trước (N20 + servo), chưa cập nhật theo thiết kế này.
