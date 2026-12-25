# aibot — Robot AI để bàn

Robot mini để bàn khung LEGO Technic, có màn hình trợ lý AI. **ESP-12S** trên xe lo màn hình, động cơ, cảm biến; **PC** lấy AI response và gửi lệnh xuống qua Wi-Fi.

**Trạng thái:** đang lên plan, chưa có firmware. Làm trước: màn hình + động cơ.

| Tài liệu | Nội dung |
|---|---|
| [`docs/SPEC.md`](docs/SPEC.md) | Yêu cầu, linh kiện, bố trí khung, giao thức, các mốc, câu hỏi mở |
| [`docs/WIRING.md`](docs/WIRING.md) | Nối dây từng chân, thứ tự bật nguồn lần đầu, an toàn |

## Thiết kế hiện tại

| Khối | Linh kiện |
|---|---|
| Điều khiển | ESP-12S + đế MakerLab.vn, nạp code qua OTA |
| Màn hình | TFT 2.0" 240×320 SPI `GMT020-02-7P` |
| Động cơ | 2 motor vàng TT + TB6612FNG, mỗi motor một bánh Ø65, lái bằng lệch tốc |
| Bánh trước | Ø38 cố định, chỉ lăn |
| Nguồn | Khay 3 cell 18650 (3S) + BMS → 2 LM2596 (5V cho motor, 3.3V cho ESP + màn) |
| Công tắc | KCD1 tròn, 2 chân, lỗ 20 mm |
| Làm sau | VL53L0X, MPU6050, cầu chì 3A, trở 10 kΩ |

Khung khoảng 92 × 103 × 129 mm, dựng trên [Technic Studio 3D](https://technic-studio-3d.web.app/).

## Mô phỏng MuJoCo (thiết kế cũ)

> Từ đây trở xuống là thiết kế **cũ** (1 motor N20 + servo SG90), chưa cập nhật theo thiết kế hiện tại. Đừng dùng phần này để mua linh kiện hoặc nối dây.

- **`ai_rover_sim.py`** — Mô phỏng toàn bộ xe hoàn chỉnh (chạy trên mặt phẳng, lái servo, bật/tắt nguồn, đổi giao diện màn hình).
- **`front_steer_sim.py`** — Bệ thử cơ cấu truyền động & lái độc lập (quan sát cận cảnh khớp răng **SG90/MG90S 2:1** và **N20 16T→20T→24T 1.5:1**).

| Bản full (`ai_rover_sim.py`) | Bệ thử cơ cấu (`front_steer_sim.py`) |
|---|---|
| ![Assembled](docs/preview_assembled.png) | ![Drivetrain Bench](docs/preview_front_steer.png) |

| Layout tầng trên | Cận cảnh khe hở cụm bánh răng N20 |
|---|---|
| ![Top Layout](docs/preview_top_layout.png) | ![Gear Clearance](docs/preview_gear_clearance.png) |

### Danh sách linh kiện (BOM)

| Nhóm | Linh kiện | Vị trí / Cơ cấu |
|---|---|---|
| Điều khiển & hiển thị | **ESP-12S** | Tầng trên phía trước (nắp RF bạc + anten WiFi đồng) |
| | **Màn hình TFT 2.0" SPI** (`58 × 38 mm`) | Mặt trước nghiêng `6°` (hiển thị Mắt cyan / chữ `AI Response`) |
| Nguồn & bảo vệ | **Pin Li-Po 3.7V 3000mAh (cell 406080)** | Nằm phẳng lọt lòng giữa 2 khung LEGO Technic (`80 × 60 × 5 mm`) |
| | **Mạch sạc TP4056 Type-C có bảo vệ** | Tầng trên sau-trái (cổng Type-C quay ra sau + 2 LED đỏ/xanh) |
| | **Công tắc nguồn bập bênh KCD1** | Tầng trên sau-phải (bấm `P` để bật/tắt trong mô phỏng) |
| Truyền động & lái | **Động cơ giảm tốc N20** (đủ nắp hộp số) | Kẹp trong ngàm LEGO đen → bộ bánh răng **16T → 20T → 24T** (`1.5:1`) kéo **1 bánh sau lớn** (`Ø76 × 36 mm`) |
| | **Servo mini SG90 / MG90S** | Kẹp trong hốc LEGO 4 cạnh + 2 ốc M2 → nhông đỏ **12T → 24T** (`2:1`) xoay phuộc bánh trước (`Ø42 × 20 mm`) |
| Kết cấu | **LEGO Technic** | Khung xám đục lỗ, thanh beam đen bảo vệ nóc, trục, chốt pin, bánh răng, lốp trước/sau |

> Chỉ cấp lực mô phỏng vào đúng **2 trục motor thật** (`servo_motor` và `n20_motor`); mô-men truyền qua ràng buộc khớp răng `<equality><joint>` của MuJoCo (`slip ≤ 0.05°`).

### Cài đặt

Cần **Python 3** (khuyến nghị 3.11+).

#### macOS / Linux
```bash
bash setup.sh
```

#### Windows (PowerShell)
```powershell
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python ai_rover_sim.py --headless
.venv\Scripts\python front_steer_sim.py --headless
```

> **macOS:** Chạy viewer 3D bằng `.venv/bin/mjpython` thay vì `python`. Windows/Linux dùng `python` bình thường.

### Chạy mô phỏng

```bash
# 1. Mô phỏng toàn bộ xe
.venv/bin/mjpython ai_rover_sim.py              # bản hoàn chỉnh
.venv/bin/mjpython ai_rover_sim.py --detached   # tách rời cụm bánh lái + SG90 để quan sát

# 2. Mô phỏng riêng cụm động cơ N20 + servo lái SG90
.venv/bin/mjpython front_steer_sim.py

# 3. Test tự động (headless) & xuất ảnh render
.venv/bin/python ai_rover_sim.py --headless
.venv/bin/python front_steer_sim.py --headless
.venv/bin/python ai_rover_sim.py --render
.venv/bin/python front_steer_sim.py --render
```

### Phím điều khiển

| Phím | `ai_rover_sim.py` | `front_steer_sim.py` |
|---|---|---|
| `↑` / `↓` | Tăng / giảm tốc độ N20 (tiến / lùi) | Chỉnh ga N20 tiến / lùi (chuyển sang Manual) |
| `←` / `→` | Bẻ lái bánh trước qua SG90 (`±10°`) | Bẻ lái bánh trước qua SG90 (`±6°`) |
| `C` | Trả lái thẳng `0°` | Trả lái thẳng & dừng N20 |
| `A` | — | Bật / tắt chế độ tự chạy demo |
| `E` | Đổi màn hình TFT: Mắt cyan ↔ chữ `AI Response` | — |
| `P` | Bật / tắt công tắc nguồn KCD1 | — |
| `M` | Đổi thông số servo **SG90** ↔ **MG90S** | Đổi thông số servo **SG90** ↔ **MG90S** |
| `Space` / `Backspace` | Tạm dừng / Reset | Tạm dừng / Reset |

## Technic Studio 3D (Moved)

Ứng dụng web 3D lắp ráp LEGO Technic & linh kiện DIY (`Technic Studio 3D`) đã được tách sang repository riêng:
- **Repository:** https://github.com/appaimake/lego-build
- **Live Demo:** https://technic-studio-3d.web.app
