# SPEC — Robot AI để bàn (ESP-12S + PC)

> Nối dây từng chân: [WIRING.md](WIRING.md).
>
> Cập nhật: 2026-12-29. Nhãn: **[Chốt]** chủ dự án đã nêu · **[Đề xuất]** chưa duyệt, chưa test trên phần cứng · **[Mở]** cần trả lời.

## 1. Mục tiêu

**[Chốt]** Robot tự hành mini để bàn kết hợp màn hình trợ lý AI, khung LEGO Technic gọn nhẹ.

| Bên | Nhiệm vụ |
|---|---|
| **ESP-12S** (trên xe) | Đọc cảm biến, điều khiển truyền động, hiển thị AI Response trên TFT SPI, nạp/debug qua Wi-Fi, gửi telemetry |
| **PC / laptop** | Lấy AI response từ `agy cli` hoặc Codex, tính toán điều hướng, gửi lệnh xuống xe |

ESP-12S **không** tự gọi API AI.

## 2. Phần cứng

### 2.1 Danh sách **[Chốt]**

| Khối | Linh kiện | Ghi chú |
|---|---|---|
| Điều khiển | ESP-12S + mạch adapter MakerLab.vn | Đã có, đã nạp sẵn firmware OTA. Nạp code/OTA và debug qua Wi-Fi. Đế ra chân, header 2×4 kiểu ESP-01, chỉ có chân nguồn `3V3` (theo ảnh mặt sau) |
| Hiển thị | TFT 2.0" SPI `GMT020-02-7P` v1.3 | Đã có. 240×320, chip ST7789 (đã hiện hình bằng driver ST7789). 7 chân: GND VCC SCL SDA RST DC CS. AI Response + trạng thái kết nối/hệ thống |
| Pin | 3 cell 18650 nối tiếp (3S, 9–12.6V), SunPower INR18650-2500 | Đã có đủ 3 cell. Hướng làm trước. Cell cùng loại, cùng mức áp khi ghép |
| Bảo vệ pin | BMS 3S 12.6V `HC-3S-4536`, bản 15A có cân bằng (theo shop) | Đã có. Không phải mạch sạc |
| Hạ áp | LM2596 × 2 | Đã có 2. Một con 5V, một con 3.3V |
| Sạc | Tháo cell ra sạc ngoài, thay bộ cell đầy vào khay | Không sạc trên xe. Thay cả 3 cell cùng lúc, tắt công tắc trước, đúng chiều. Sạc ngoài bằng bộ sạc Li-ion 4.2V cho 18650 |
| Cầu chì | 3A + đế | Bổ sung sau. Khi chưa có: test bằng adapter 9–12V loại 1–2A; nếu chạy pin 3S thì phải có người trông, xong tháo pin |
| Điện trở | 10 kΩ × 1 (kéo STBY xuống GND) | Bổ sung sau, **trước khi gắn cảm biến**. Khi chưa có: dùng sơ đồ chân đang dùng ở 2.4 |
| Công tắc | KCD1 tròn, 2 chân ON/OFF, 6A 250V, lỗ khoét 20 mm | **[Chốt]** loại. Cắt dây dương sau cầu chì. Cần tấm nhựa khoét lỗ 20 mm để gắn |
| Motor | Động cơ giảm tốc vàng TT DC | **[Chốt]** 2 motor, mỗi motor kéo một bánh lớn, lái vi sai (quay bằng lệch tốc 2 bánh). Không dùng N20 + servo |
| Driver | TB6612FNG (1.2A) | Đã có. Chiều + tốc độ motor |
| Cơ khí | LEGO Technic: trục, chốt, beam, bánh trước nhỏ, bánh sau lớn | |
| Khoảng cách | VL53L0X (ToF 1 tia, I2C) | |
| IMU | MPU6050 (6 trục, I2C) | Ước lượng yaw, phát hiện rung/va chạm |

An toàn pin: dùng khay pin hoặc hàn điểm, không hàn mỏ hàn trực tiếp lên cell; không để chập hai cực.

Phương án dự phòng (gọn, nhẹ hơn, chạy ngắn hơn): Li-Po 406080 3000mAh + TP4056 có bảo vệ + MT3608 (5V) + AMS1117-3.3.

### 2.2 Mô hình 3D

Dựng trên [Technic Studio 3D](https://technic-studio-3d.web.app/). Bản gốc (Li-Po): 62 part, khoảng 99 × 100 × 97 mm, 2 motor TT, 2 bánh sau Ø65, 1 bánh trước Ø38 ở giữa, khoảng cách trục 32 mm. Bảng dưới so bản gốc với spec; bản mới xem 2.2.1.

| Lệch | Chi tiết |
|---|---|
| Pin | Model đang dùng Li-Po 80 × 60 × 5 mm; cần thay bằng khối 3S, xem 2.2.1 |
| Có trong model, không có trong 2.1 | MT3608, loa + mic, 2 đèn LED ống |
| Có trong 2.1, chưa có trong model | VL53L0X, MPU6050 |
| Cao độ bánh | Đáy bánh Ø65 ở Y = 11.5 mm, bánh Ø38 ở Y = 9 mm → xe ngửa khoảng 4.5°; cần chỉnh 2.5 mm |
| Bánh trước | **[Chốt]** giữ bánh Ø38 trục cố định, chỉ lăn. Quay vi sai thì bánh này trượt ngang → dán băng dính trơn lên lốp để giảm ma sát |

#### 2.2.1 Bố trí pin 3S **[Đề xuất]**

- **[Chốt]** Dùng khay pin 3S, cell tháo thay được. Khay 3 cell thường khoảng 77 × 60 × 21 mm (đo khay thật để xác nhận), nặng khoảng 150 g cả pin.
- Khe giữa 2 motor chỉ khoảng 21 mm và đã có bánh trước + trục → **pin không đặt thấp ở giữa được**. Đặt nằm trên frame 7×11 (88 × 56 mm), chỗ Li-Po cũ.
- Mạch không đặt trên pin, để thay cell chỉ cần nhấc cell ra. LM2596 5V nằm dưới sàn pin; LM2596 3.3V, ESP và TB6612 trên kệ trước (khung 5×7, sau màn hình); BMS dán dưới đáy khay, trong lòng khung 7×11 (lót cách điện hai mặt); công tắc ở hông phải, trên tấm nhựa 2 mm bắt 3 ốc M3.
- Model đã cập nhật 2026-12-25: 105 part, 92 × 99 × 129 mm (file `aibot-3s-khung-dai-v4.json`). Chưa gắn VL53L0X, MPU6050 và 3 tụ 100 µF. Loa, mic, LED ống đã bỏ khỏi model (Q2).
- Kết cấu v4: 4 thanh L 3×5 chống xô khung, sàn pin trên 4 trụ T và 4 chốt, kệ trước trên 4 chốt. Đã kiểm tra bằng hình học: không chốt nào hở, không part nào lung lay hay đè nhau. **Chưa thử lực và độ rơ của nhựa thật.** Motor cần dây rút, khay pin cần băng gai hoặc dây rút.
- Pin nặng và cao, khoảng cách trục chỉ 32 mm → dễ chúi/ngửa khi tăng tốc hoặc phanh gấp. **[Chốt]** Kéo dài khung: đổi 2 cặp beam dọc 1×11 thành 1×15 và dời bánh trước từ Z = 32 lên Z = 56 → **khoảng cách trục 56 mm**, xe dài thêm khoảng 30 mm, độ ngửa giảm từ 4.5° còn khoảng 2.6°.
- Firmware tăng/giảm tốc từ từ (ramp), không đảo chiều đột ngột.

`ai_rover_sim.py` và `front_steer_sim.py` mô phỏng **thiết kế cũ** (1 motor N20 + servo SG90), chưa khớp spec này.

### 2.3 Nguồn: 3S 18650 **[Chốt hướng]**, chi tiết mạch **[Đề xuất]**

```
3S 18650 ─ BMS (P+/P−) ─ cầu chì 3A ─ công tắc ─┬─ LM2596 #1 → 5V   ─ TB6612 VM ─ 2 motor TT
                                                └─ LM2596 #2 → 3.3V ─ ESP-12S, TFT, VL53L0X, MPU6050, TB6612 VCC
```

| Chân BMS | Nối vào | Đo so với B− |
|---|---|---|
| B− | Cực âm cell 1 | 0V |
| B1 | Giữa cell 1 và 2 | ~3.7V |
| B2 | Giữa cell 2 và 3 | ~7.4V |
| B+ | Cực dương cell 3 | ~11.1V |

- Đối chiếu sơ đồ của shop và đo đủ các mức áp trước khi hàn vào BMS. Tải và GND chung lấy ở **P−**, không lấy ở B−.
- Dây BMS hàn vào các tiếp điểm của khay pin, không hàn vào cell. Sau khi thay pin BMS có thể khoá đầu ra và cần kích lại → phải thử trước khi lắp vào khung. Khay pin phải dễ tháo.
- Chỉnh LM2596 đúng 5V và 3.3V bằng đồng hồ **trước khi** nối tải. Không cấp 12V thẳng vào motor TT, `3V3` của ESP hay màn. Adapter ESP không có chân 5V.
- Tụ 100 µF 25V: 2 con song song ở 5V của motor, 1 con ở 3.3V gần ESP. Đo dòng kẹt (stall) của motor để chắc TB6612 chịu được.
- Thời gian chạy ước tính, chưa đo: 5–7 giờ motor chạy liên tục, khoảng 14 giờ nếu chạy 1/4 thời gian.

### 2.4 Sơ đồ chân

**Đang dùng, giai đoạn màn hình + động cơ.** Màn đã chạy trên mạch thật; động cơ **[Đề xuất, phải test]**:

| GPIO | Dùng cho | Lưu ý |
|---|---|---|
| 14 / 13 | TFT `SCL` / `SDA` (SPI) | Chạy ở 1 MHz |
| 0 | TFT DC | Phải HIGH lúc boot |
| 4 | TFT CS | Không dùng GPIO15: màn kéo CS lên cao, ESP không boot |
| 5 | TB6612 STBY | Thường ở mức thấp lúc boot nên motor không giật (phải test, kê bánh lên) |
| 16, 2 | AIN1, AIN2 | GPIO2 phải HIGH lúc boot |
| 15, 12 | BIN1, BIN2 | GPIO15 phải LOW lúc boot; GPIO12 mặc định là MISO, gán lại sau khi khởi tạo SPI |
| 1, 3 | Còn trống | Dùng được Serial |

**Khi có cảm biến [Đề xuất, phải test]:**

| GPIO | Dùng cho | Lưu ý |
|---|---|---|
| 14 | TFT `SCL` (xung SPI) | |
| 13 | TFT `SDA` (MOSI) | Không phải SDA của I2C |
| 0 | TFT DC | Phải HIGH lúc boot |
| – | TFT CS → GND | Màn là thiết bị SPI duy nhất, nhường GPIO4 cho I2C |
| 4 / 5 | I2C SDA / SCL | VL53L0X `0x29`, MPU6050 `0x68`, không trùng địa chỉ |
| 12 | TB6612 STBY | Điện trở kéo xuống → motor tắt khi boot; mặc định là MISO, gán lại sau khi khởi tạo SPI |
| 16, 2 | AIN1, AIN2 | GPIO2 phải HIGH lúc boot |
| 15, 3 | BIN1, BIN2 | GPIO15 phải LOW lúc boot. GPIO3 là RX → không nhận được Serial; tháo dây khi nạp qua UART |
| A0 | Đo pin qua cầu chia áp | Tuỳ chọn; pin tới 12.6V, tính cầu chia theo dải vào thật của chân ADC |

- TB6612 `PWMA`, `PWMB` nối 3.3V, băm xung trên chân IN. TFT `VCC` nối 3.3V, `RST` nối reset của ESP. Màn không có chân đèn nền → không chỉnh độ sáng/tắt đèn bằng phần mềm được.
- **Gần hết GPIO** khi có cảm biến (chỉ còn GPIO1/TX): thêm encoder, LED, loa hoặc mic đều cần IC mở rộng hoặc đổi chip. Nếu giữ mic I2S: chân I2S vào trùng SPI của màn → nên chuyển sang ESP32-S3.

## 3. Phần mềm

### 3.1 Firmware ESP-12S

- **[Chốt]** OTA + debug qua Wi-Fi; hiển thị AI Response và trạng thái; đọc 2 cảm biến; điều khiển motor; gửi telemetry.
- **[Chốt]** PlatformIO + Arduino core, thư mục `firmware/`. Đã có: Wi-Fi, OTA, mắt robot trên TFT.
- **[Đề xuất]** An toàn chạy ngay trên chip, không phụ thuộc PC:
  - Mất lệnh quá 500 ms hoặc mất kết nối → dừng motor.
  - Vật cản gần hơn ngưỡng → chặn tiến, vẫn cho lùi/quay.
  - Khi boot và khi OTA → motor tắt.
- Mọi bản firmware đều phải giữ OTA; nạp nhầm bản không có OTA hoặc bị treo thì phải cứu bằng mạch USB-UART 3.3V.
- Vòng lặp không chặn: vẽ màn hình không được làm trễ motor/watchdog.
- Thông tin Wi-Fi để trong file bị gitignore, không commit.

### 3.2 PC

- **[Chốt]** Lấy response từ `agy cli` hoặc Codex, rút gọn text/trạng thái rồi đẩy xuống ESP; tính điều hướng.
- **[Đề xuất]** Python, thư mục `pc/`; mỗi nguồn AI là một adapter cùng interface; có ESP giả lập để test không cần xe.

### 3.3 Giao thức

**[Chốt]** HTTP / WebSocket / MQTT, payload gọn. **[Đề xuất]** một kết nối WebSocket, JSON, ESP là client và PC là server (hai chiều, không cần broker).

| Hướng | Ví dụ |
|---|---|
| PC → ESP | `{"t":"text","id":12,"seq":0,"last":true,"s":"Xin chào"}` |
| PC → ESP | `{"t":"state","s":"thinking"}` (`idle`, `thinking`, `answer`, `error`) |
| PC → ESP | `{"t":"drive","l":40,"r":40}` (% từ −100 đến 100, gửi lại ≥ 5 lần/s khi đang chạy) |
| ESP → PC | `{"t":"tele","mm":320,"yaw":12.5,"bump":false,"rssi":-58,"heap":21000}` (5–10 lần/s) |

- Text dài chia đoạn, mỗi message tối đa 512 byte, cắt đúng ranh giới ký tự UTF-8.
- Tiếng Việt có dấu cần font riêng nạp vào flash.
- Có token chung để thiết bị khác trong mạng không điều khiển được xe.

### 3.4 Giới hạn điều hướng

- MPU6050 không có la bàn → yaw trôi dần; hiệu chỉnh gyro khi đứng yên, chỉ tin trong thời gian ngắn.
- Không có encoder → không biết quãng đường thật.
- VL53L0X chỉ nhìn 1 tia → không thấy vật bên cạnh và **không thấy mép bàn** nếu gắn hướng ngang (Q3).

## 4. Các mốc

| Mốc | Việc | Xong khi |
|---|---|---|
| M0 | Trả lời các câu hỏi mục 5 | Không còn câu chặn M1 |
| M1 | Giao thức + PC server + ESP giả lập | Text từ một nguồn AI tới ESP giả lập; test tự động pass |
| M2 | Firmware nền: Wi-Fi, OTA, WebSocket, TFT | Text hiện trên màn thật; OTA được; tự kết nối lại |
| M3 | Cảm biến + telemetry | PC nhận khoảng cách, yaw, va chạm liên tục 10 phút không reset |
| M4 | Motor + an toàn | Tiến/lùi/quay đúng; ngắt PC thì dừng trong 500 ms; boot không giật motor |
| M5 | Điều hướng cơ bản trên PC | Chạy và tránh vật cản phía trước |
| M6 | Cập nhật MuJoCo theo thiết kế 2 motor TT | Kích thước khớp model; test headless pass |

M1 và M6 không cần phần cứng. M1 và M2 dùng chung giao thức 3.3 → chốt 3.3 trước khi làm song song.

## 5. Câu hỏi mở

| # | Câu hỏi | Đề xuất | Ảnh hưởng |
|---|---|---|---|
| Q1 | Kích thước thật của khay pin 3S? | Đo khi có khay | Khung, M6 |
| Q2 | Loa + mic, LED ống trong model: giữ hay bỏ? | Bỏ ở bản đầu | Chip, chân |
| Q3 | Có cần chống rơi khỏi bàn? | Có; thêm cảm biến mép bàn, cần IC mở rộng chân | Phần cứng, M5 |
| Q4 | Firmware OTA đang có là loại nào (ArduinoOTA, trang web upload…), có mật khẩu không? | **Đã rõ:** ArduinoOTA, có mật khẩu (`ota_pass` trong `firmware/platformio.ini`) | M2 |
| Q5 | Xác nhận đã có: bộ sạc 18650 rời? (Tụ: dùng 100 µF 25V, đã có) | – | Nguồn, M4 |
| Q6 | Màn đúng màu, đúng hướng khi gắn lên xe? (Driver ST7789 đã chạy) | Ngược thì đổi `SCREEN_ROTATION` từ 1 sang 3 | M2 |
| Q7 | Màn hình có cần tiếng Việt có dấu? | Có | M2 |
| Q8 | Nguồn AI làm trước: `agy cli` hay Codex? Prompt nhập từ đâu? | – | M1 |
| Q9 | Linh kiện nào đã có trong tay? | – | Thứ tự các mốc |
