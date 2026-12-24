# aibot — MuJoCo 3D Simulator (LEGO Technic AI Rover)

Mô phỏng 3D vật lý bằng [MuJoCo](https://mujoco.org) cho xe robot trợ lý AI dựng từ **LEGO Technic**, gồm 2 trình mô phỏng đồng bộ 1:1 về kích thước và truyền động:

- **`ai_rover_sim.py`** — Mô phỏng toàn bộ xe hoàn chỉnh (chạy trên mặt phẳng, lái servo, bật/tắt nguồn, đổi giao diện màn hình).
- **`front_steer_sim.py`** — Bệ thử cơ cấu truyền động & lái độc lập (quan sát cận cảnh khớp răng **SG90/MG90S 2:1** và **N20 16T→20T→24T 1.5:1**).

| Bản full (`ai_rover_sim.py`) | Bệ thử cơ cấu (`front_steer_sim.py`) |
|---|---|
| ![Assembled](docs/preview_assembled.png) | ![Drivetrain Bench](docs/preview_front_steer.png) |

| Layout tầng trên | Cận cảnh khe hở cụm bánh răng N20 |
|---|---|
| ![Top Layout](docs/preview_top_layout.png) | ![Gear Clearance](docs/preview_gear_clearance.png) |

## Danh sách linh kiện (BOM)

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

## Cài đặt

Cần **Python 3** (khuyến nghị 3.11+).

### macOS / Linux
```bash
bash setup.sh
```

### Windows (PowerShell)
```powershell
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python ai_rover_sim.py --headless
.venv\Scripts\python front_steer_sim.py --headless
```

> **macOS:** Chạy viewer 3D bằng `.venv/bin/mjpython` thay vì `python`. Windows/Linux dùng `python` bình thường.

## Chạy mô phỏng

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

## Phím điều khiển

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

## Technic Studio 3D (`technic_studio/`)

- **Live Demo (Firebase Hosting):** https://technic-studio-3d.web.app

Ứng dụng web 3D (Three.js + Vite) cho phép tự ráp mô hình LEGO Technic & linh kiện DIY tỷ lệ thật `1:1 mm` (lưới `8 mm = 1 stud`), hỗ trợ 71 linh kiện, kéo thả trục XYZ, xoay 90°, đối xứng `M`, X-Ray, quay thử bánh răng, đo tỷ lệ **Galaxy S26 Ultra 1:1** và xuất **MuJoCo `.xml`**.

```bash
cd technic_studio
npm install
npm run dev       # Chạy local: http://127.0.0.1:5175/
npm run deploy    # Build & deploy lên https://technic-studio-3d.web.app
```

Các file mô hình JSON đi kèm trong `technic_studio/`:
- `ai_robot_complete.json` — Bản hoàn chỉnh xe AI 2 bánh siêu gọn (`120 × 110 × 111 mm`, 2× DC 130 song song + sàn cam dán keo nến + full linh kiện).
- `compact_2w_chassis.json` — Khung gầm 2 bánh siêu gọn (`120 × 104 × 76 mm`).
- `dual_wheel_chassis.json` — Khung gầm 2 bánh đồng trục đối xứng (`160 × 104 × 76 mm`).
- `wheel_pod_framed.json` — Cụm khung kẹp 1 bên bánh xe.
