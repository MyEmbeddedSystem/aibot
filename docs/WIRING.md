# Hướng dẫn nối dây — giai đoạn màn hình + động cơ

> **Màn hình: đã chạy trên mạch thật** (2026-12-29). **Động cơ: đã quay trên mạch thật** (2026-12-31), chưa cân tốc độ hai bánh. Lý do chọn chân và phần chưa chốt: [SPEC.md](SPEC.md).
> Giai đoạn này chưa gắn cảm biến, chưa có cầu chì và trở 10 kΩ.

## 1. Sơ đồ tổng thể

![Sơ đồ nối dây màu](images/wiring.svg)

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

- **GND chung** = P− của BMS. Mọi chân GND, IN−, OUT− đều nối về đây.
- Cầu chì 3A sẽ lắp thêm giữa P+ và chân 1 công tắc.
- 3 tụ 100 µF 25V: 2 con song song ở 5V–GND sát TB6612, 1 con ở 3.3V–GND sát ESP.

Các mục dưới ghi lại từng đoạn dây và cách kiểm tra.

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

Tụ 100 µF 25V (chân dài là dương): 2 con song song giữa 5V và GND sát TB6612, 1 con giữa 3.3V và GND sát ESP.

## 3. Màn hình GMT020-02-7P

| Màn hình | ESP (chữ in trên đế) |
|---|---|
| GND | GND |
| VCC | 3V3 |
| SCL | IO14 |
| SDA | IO13 |
| RST | RST |
| DC | IO0 |
| CS | IO4 |

`SCL`/`SDA` ở đây là SPI, không phải I2C.

- **Không nối CS vào IO15:** màn có trở kéo CS lên cao, còn IO15 phải ở mức thấp lúc boot. Khi thử nối, ESP không vào được mạng.
- **Đừng nhấn nút IO0** khi đang chạy: chân này đang điều khiển DC của màn.
- Firmware chạy SPI ở 1 MHz. Chưa thử tốc độ cao hơn với cách nối này.

**Chỉ có đèn nền, không có hình:** đèn nền chỉ cho biết màn có điện. Kiểm tra lần lượt:

1. Nạp bản dò: `pio run -e lcdprobe -t upload` (trong `firmware/`).
2. Mở `http://<IP>/hold?level=0`, đo SCL, SDA, DC, CS **ngay trên chân màn**: cả 4 phải gần 0V. Chân nào vẫn khoảng 3.2V là dây hoặc mối hàn bị hở (màn tự kéo chân lên).
3. Đo RST trên màn trong lúc nhấn giữ nút RST của đế: phải về 0V.
4. Mở `http://<IP>/paint?color=f800`: màn phải đỏ kín sau khoảng 30 giây.

Dòng `float IO0=1` ở trang chính **không** chứng tỏ IO0 đã nối tới màn, vì IO0 vốn có trở kéo lên ở phía ESP. Đọc thanh ghi ra `ff` cũng không có nghĩa là màn hỏng.

## 4. Động cơ (TB6612FNG)

| TB6612 | Nối vào |
|---|---|
| VM | 5V (LM2596 #1) |
| VCC, PWMA, PWMB | 3.3V |
| GND (tất cả các chân) | GND chung |
| STBY | IO5 |
| AIN1 / AIN2 | IO16 / IO2 |
| BIN1 / BIN2 | IO15 / IO12 |
| AO1 / AO2 | 2 dây motor trái |
| BO1 / BO2 | 2 dây motor phải |

IO15 phải ở mức thấp lúc boot. Đầu vào của TB6612 có trở kéo xuống nên không cản boot (đã thử trên mạch thật).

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

> Đề xuất, **chưa test**.

VL53L0X và MPU6050 dùng chung I2C: SDA = IO4, SCL = IO5, VCC = 3.3V. Khi đó phải dời các dây sau, và **bắt buộc** có trở 10 kΩ từ STBY xuống GND:

| Chân | Hiện tại | Khi có cảm biến |
|---|---|---|
| Màn CS | IO4 | GND (màn là thiết bị SPI duy nhất nên luôn chọn) |
| TB6612 STBY | IO5 | IO12 + trở 10 kΩ xuống GND |
| TB6612 BIN1 | IO15 | IO15 (giữ nguyên) |
| TB6612 BIN2 | IO12 | RX0 (IO3) |

RX0 dùng cho motor thì không nhận được Serial; debug và nạp code qua Wi-Fi.
