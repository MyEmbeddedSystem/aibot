# Hướng dẫn nối dây — giai đoạn màn hình + động cơ

> Sơ đồ theo plan, **chưa test trên mạch thật**. Lý do chọn chân và phần chưa chốt: [SPEC.md](SPEC.md).
> Giai đoạn này chưa gắn cảm biến, chưa có cầu chì và trở 10 kΩ.

## 1. Tổng quan

```
3 cell 18650 (khay 3S)
   │  B− B1 B2 B+
  BMS 3S
   │ P+ ──(cầu chì 3A, lắp sau)── công tắc KCD1 ──┬── IN+ LM2596 #1 ── 5V   ── TB6612 VM ── 2 motor
   │                                              └── IN+ LM2596 #2 ── 3.3V ── ESP, màn, TB6612 VCC
   └ P− ───────────────── GND chung ─────────────── IN− / OUT− hai LM2596, ESP, màn, TB6612
```

## 2. Nguồn

### Khay pin → BMS

| BMS | Nối vào | Đo so với B− |
|---|---|---|
| B− | Cực âm cell 1 (đầu âm của khay) | 0V |
| B1 | Điểm nối cell 1 và cell 2 | ~3.7V |
| B2 | Điểm nối cell 2 và cell 3 | ~7.4V |
| B+ | Cực dương cell 3 (đầu dương của khay) | ~11.1V |

Đối chiếu sơ đồ của shop trước. Hàn vào tiếp điểm của khay, không hàn lên cell. **Tháo cell ra trước khi hàn**; hàn dây vào khay xong, lắp cell và đo đủ 4 mức áp, tháo cell ra rồi mới hàn vào BMS.

### BMS → công tắc → LM2596

| Từ | Đến |
|---|---|
| BMS P+ | Chân 1 công tắc (sau này chèn cầu chì 3A vào đoạn này) |
| Chân 2 công tắc | IN+ của **cả 2** LM2596 |
| BMS P− | IN− của **cả 2** LM2596 |
| LM2596 #1 OUT+ (**5.0V**) | TB6612 VM |
| LM2596 #2 OUT+ (**3.3V**) | ESP `3V3`, màn VCC, TB6612 VCC |
| OUT− của 2 LM2596 | GND chung |

Tụ 470 µF (chân dài là dương): một con giữa 5V và GND sát TB6612, một con giữa 3.3V và GND sát ESP.

## 3. Màn hình GMT020-02-7P

| Màn hình | ESP (chữ in trên đế) |
|---|---|
| GND | GND |
| VCC | 3V3 |
| SCL | IO14 |
| SDA | IO13 |
| RST | RST |
| DC | IO0 |
| CS | IO15 |

`SCL`/`SDA` ở đây là SPI, không phải I2C.

## 4. Động cơ (TB6612FNG)

| TB6612 | Nối vào |
|---|---|
| VM | 5V (LM2596 #1) |
| VCC, PWMA, PWMB | 3.3V |
| GND (tất cả các chân) | GND chung |
| STBY | IO5 |
| AIN1 / AIN2 | IO16 / IO2 |
| BIN1 / BIN2 | IO4 / IO12 |
| AO1 / AO2 | 2 dây motor trái |
| BO1 / BO2 | 2 dây motor phải |

Bánh quay ngược chiều mong muốn → đảo 2 dây của motor đó.

Chân ESP còn trống: TX0, RX0 (Serial), ADC, EN.

## 5. Thứ tự bật nguồn lần đầu

Làm từng bước, bước trước đúng mới sang bước sau. Tắt nguồn mỗi khi sửa dây. Nên dùng adapter 9–12V loại 1–2A thay pin.

1. Chưa nối ESP, màn, TB6612. Đo thông mạch giữa đường 12V, 5V, 3.3V với GND: không được chập.
2. Cấp nguồn vào 2 LM2596, vặn biến trở và đo: #1 = **5.0V**, #2 = **3.3V**. Tắt, bật lại, đo lần nữa.
3. Nối ESP. Đo lại `3V3` = 3.3V, xem ESP vào được Wi-Fi.
4. Nối màn hình, test hiển thị.
5. Nối TB6612, chưa nối motor. Kiểm tra ESP vẫn khởi động bình thường.
6. **Kê xe cho bánh hổng đất**, nối motor, test từng bánh.
7. Chạy màn + 2 motor cùng lúc, xem ESP có tự reset không.
8. Mọi thứ ổn mới chuyển sang pin 3S.

## 6. An toàn

- **Không** cấp 5V hoặc 12V vào `3V3` của ESP hay VCC của màn.
- GND lấy ở **P−** của BMS, không lấy ở B−.
- Chưa có cầu chì: phải có người trông khi chạy pin, dùng xong tháo cell ra.
- Thay pin: tắt công tắc, thay cả 3 cell cùng lúc, đúng chiều + / −. Không có điện sau khi thay thì BMS có thể đang khoá, xem SPEC 2.3.
- BMS nằm dưới khay pin: lót cách điện cả 2 mặt. Bọc kín mọi mối hàn đường 12V.

## 7. Về sau, khi gắn cảm biến

VL53L0X và MPU6050 dùng chung I2C: SDA = IO4, SCL = IO5, VCC = 3.3V. Khi đó phải dời dây động cơ, và **bắt buộc** có trở 10 kΩ từ STBY xuống GND:

| TB6612 | Hiện tại | Khi có cảm biến |
|---|---|---|
| STBY | IO5 | IO12 + trở 10 kΩ xuống GND |
| BIN1 | IO4 | TX0 (IO1) |
| BIN2 | IO12 | RX0 (IO3) |
