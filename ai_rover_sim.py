"""MuJoCo 3D simulation of the Compact LEGO Technic AI Rover — exact BOM + real coupled gears.

100% LEGO Technic chassis (perforated grey & black Technic frames, top roll-bar liftarms, pins,
axles, gears) with tucked rear wheel and internal 16T->20T->24T gear train (zero protruding gears):
  - Control & Display: ESP-12S (top-front) + 2.0" SPI TFT LCD (toggleable Cyan Eyes / AI Response via E)
  - Power & Protection: Li-Po 3.7V 3000mAh 406080 (mid-chassis) + TP4056 Type-C (2 LEDs) + KCD1 switch (P)
  - Rear Drive: N20 micro metal gearmotor -> internal 16T->20T->24T (1.5:1) gear train -> tucked Ø76x36 mm wheel
  - Front Steer: SG90/MG90S mini servo (red 12T) -> 2:1 gear mesh -> grey 24T steering fork + Ø42x20 mm wheel

Controls (viewer window):
    Up / Down      drive forward / reverse via N20 (+/- 0.08 m/s, max 0.40)
    Left / Right   steer front wheel via SG90 (+/- 10 deg, 2:1 gear mesh)
    C              center steering
    E              toggle 2.0" TFT mode: Cute Cyan Eyes <-> AI Response text
    P              toggle KCD1 power switch (cuts motor & display)
    M              toggle SG90 <-> MG90S servo spec
    Space          pause,  Backspace: reset

Usage:
    .venv/bin/mjpython ai_rover_sim.py              # assembled interactive viewer
    .venv/bin/mjpython ai_rover_sim.py --detached   # front wheel + SG90 servo detached
    .venv/bin/python ai_rover_sim.py --headless     # automated drive/steer/gear-mesh test
    .venv/bin/python ai_rover_sim.py --render       # save preview PNGs to ai_rover_assets/
"""

import argparse
import math
import time
from pathlib import Path

import mujoco
import numpy as np
import trimesh
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

ASSET_DIR = Path(__file__).parent / "ai_rover_assets"
MM = 0.001

# ---------------------------------------------------------------- compact dimensions (m)
R_FRONT = 0.021       # small front ribbed tire (Ø42 x 20 mm)
W_FRONT = 0.020
R_REAR = 0.038        # compact chunky rear knobby tire (Ø76 x 36 mm) tucked tight into rear!
W_REAR = 0.036

FRONT_X = 0.032       # front steering axis X
SERVO_DX = -0.021     # SG90 shaft offset behind steering shaft (12T + 24T = 21 mm)
STEER_RATIO = 2.0     # 24T / 12T = 2:1

# Internal tucked 3-gear train: N20 (16T) -> Idler (20T) -> Rear Wheel (24T) = 1.5:1 reduction
REAR_X = -0.060          # rear tire tucked right under rear Technic frame (front edge = -0.022)
IDLER_X = REAR_X + 0.0255  # -0.0345 m (24T + 20T pitch spacing = 25.5 mm)
N20_X = IDLER_X + 0.0205   # -0.0140 m (20T + 16T pitch spacing = 20.5 mm; clear of tire & SG90!)

# LEGO Technic chassis framing
FRAME_Y = 0.037       # grey side frames (inner width 66 mm -> fits 60 mm wide 406080 Li-Po!)
FRAME_Z0 = 0.044
FRAME_H = 0.050
GEAR_PLANE_Y = 0.025  # internal gear train cleanly tucked between tire (0.018) and frame (0.033)!

# Real actuator specs
N20_STALL = 0.12      # N·m at N20 shaft (x1.5 = 0.18 N·m at rear wheel!)
N20_NOLOAD = 18.0     # rad/s
MAX_STEER = math.radians(34)
MAX_SERVO = MAX_STEER * STEER_RATIO
SERVO_SPECS = {
    "SG90":  (0.16, 5.5),
    "MG90S": (0.22, 6.5),
}


# ---------------------------------------------------------------- procedural LEGO Technic meshes
def _extrude_2d(poly, height, path, transform=None):
    mesh = trimesh.creation.extrude_polygon(poly, height)
    if transform is not None:
        mesh.apply_transform(transform)
    mesh.export(path)


def build_technic_frame_mesh(path):
    """Sleek grey LEGO Technic rectangular side frame (94 x 50 x 8 mm) with pin holes."""
    L, H, T = 94.0, 50.0, 8.0
    outer = box(-L / 2, -H / 2, L / 2, H / 2).buffer(3.2, join_style=1).buffer(-1.2, join_style=1)
    inner = box(-L / 2 + 8.5, -H / 2 + 8.5, L / 2 - 8.5, H / 2 - 8.5).buffer(1.8, join_style=1)
    frame = outer.difference(inner)

    holes = []
    xs = np.linspace(-L / 2 + 4.8, L / 2 - 4.8, 11)
    ys = np.linspace(-H / 2 + 4.8, H / 2 - 4.8, 6)
    for x in xs:
        holes.append(Point(x, H / 2 - 4.2).buffer(2.3, resolution=8))
        holes.append(Point(x, -H / 2 + 4.2).buffer(2.3, resolution=8))
    for y in ys[1:-1]:
        holes.append(Point(-L / 2 + 4.2, y).buffer(2.3, resolution=8))
        holes.append(Point(L / 2 - 4.2, y).buffer(2.3, resolution=8))
    frame = frame.difference(unary_union(holes))

    tf = np.array([
        [1, 0, 0, 0],
        [0, 0, 1, -T / 2],
        [0, 1, 0, 0],
        [0, 0, 0, 1],
    ], float)
    _extrude_2d(frame, T, path, tf)


def build_technic_beam_mesh(path, studs=11, thickness=7.8):
    """Classic rounded LEGO Technic perforated liftarm beam (along X, holes along Y)."""
    pitch = 8.0
    length = (studs - 1) * pitch
    r = 3.9
    beam = Point(-length / 2, 0).buffer(r, resolution=12).union(
        Point(length / 2, 0).buffer(r, resolution=12)
    ).union(box(-length / 2, -r, length / 2, r))
    holes = [Point(-length / 2 + i * pitch, 0).buffer(2.3, resolution=8) for i in range(studs)]
    beam = beam.difference(unary_union(holes))
    tf = np.array([
        [1, 0, 0, 0],
        [0, 0, 1, -thickness / 2],
        [0, 1, 0, 0],
        [0, 0, 0, 1],
    ], float)
    _extrude_2d(beam, thickness, path, tf)


def build_gear_mesh(path, teeth=24, r_outer=15.0, r_root=12.4, thickness=4.0, axis="y", lighten_holes=True):
    """LEGO Technic spur gear with teeth and central axle hole."""
    pts = []
    step = 2 * math.pi / teeth
    for i in range(teeth):
        a0 = i * step
        pts.append((r_root * math.cos(a0), r_root * math.sin(a0)))
        pts.append((r_outer * math.cos(a0 + 0.18 * step), r_outer * math.sin(a0 + 0.18 * step)))
        pts.append((r_outer * math.cos(a0 + 0.45 * step), r_outer * math.sin(a0 + 0.45 * step)))
        pts.append((r_root * math.cos(a0 + 0.63 * step), r_root * math.sin(a0 + 0.63 * step)))
    gear = Polygon(pts)
    holes = [Point(0, 0).buffer(2.3, resolution=10)]
    if lighten_holes and r_root >= 10.0:
        hr = r_root * 0.56
        for k in range(4):
            ang = k * math.pi / 2 + math.pi / 4
            holes.append(Point(hr * math.cos(ang), hr * math.sin(ang)).buffer(2.0, resolution=8))
    gear = gear.difference(unary_union(holes))

    if axis == "y":
        tf = np.array([
            [1, 0, 0, 0],
            [0, 0, 1, -thickness / 2],
            [0, 1, 0, 0],
            [0, 0, 0, 1],
        ], float)
    else:
        tf = np.array([
            [1, 0, 0, 0],
            [0, 1, 0, 0],
            [0, 0, 1, -thickness / 2],
            [0, 0, 0, 1],
        ], float)
    _extrude_2d(gear, thickness, path, tf)


def build_knobby_tire_mesh(path, r_outer=38.0, r_inner=22.0, width=36.0, lugs=18):
    """Compact chunky off-road knobby rear tire visual mesh."""
    r_base = r_outer - 3.4
    pts = []
    step = 2 * math.pi / lugs
    for i in range(lugs):
        a0 = i * step
        pts.append((r_base * math.cos(a0), r_base * math.sin(a0)))
        pts.append((r_outer * math.cos(a0 + 0.12 * step), r_outer * math.sin(a0 + 0.12 * step)))
        pts.append((r_outer * math.cos(a0 + 0.52 * step), r_outer * math.sin(a0 + 0.52 * step)))
        pts.append((r_base * math.cos(a0 + 0.64 * step), r_base * math.sin(a0 + 0.64 * step)))
    tire = Polygon(pts).difference(Point(0, 0).buffer(r_inner, resolution=24))
    tf = np.array([
        [1, 0, 0, 0],
        [0, 0, 1, -width / 2],
        [0, 1, 0, 0],
        [0, 0, 0, 1],
    ], float)
    _extrude_2d(tire, width, path, tf)


def build_ribbed_tire_mesh(path, r_outer=21.0, r_inner=12.0, width=20.0, ribs=22):
    """Front LEGO Technic ribbed rubber tire visual mesh."""
    r_base = r_outer - 1.5
    pts = []
    step = 2 * math.pi / ribs
    for i in range(ribs):
        a0 = i * step
        pts.append((r_base * math.cos(a0), r_base * math.sin(a0)))
        pts.append((r_outer * math.cos(a0 + 0.15 * step), r_outer * math.sin(a0 + 0.15 * step)))
        pts.append((r_outer * math.cos(a0 + 0.55 * step), r_outer * math.sin(a0 + 0.55 * step)))
        pts.append((r_base * math.cos(a0 + 0.70 * step), r_base * math.sin(a0 + 0.70 * step)))
    tire = Polygon(pts).difference(Point(0, 0).buffer(r_inner, resolution=20))
    tf = np.array([
        [1, 0, 0, 0],
        [0, 0, 1, -width / 2],
        [0, 1, 0, 0],
        [0, 0, 0, 1],
    ], float)
    _extrude_2d(tire, width, path, tf)


def _load_font(size):
    candidates = [
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/System/Library/Fonts/SFNS.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for fp in candidates:
        if Path(fp).exists():
            try:
                return ImageFont.truetype(fp, size)
            except Exception:
                pass
    return ImageFont.load_default()


def build_lcd_eyes_texture(path):
    """Cute glowing cyan AI robot eyes on the 2.0" SPI TFT (matches user's front reference)."""
    W, H = 512, 384
    img = Image.new("RGB", (W, H), (8, 14, 24))
    draw = ImageDraw.Draw(img)
    # Soft outer cyan glow
    for pad, col in ((14, (14, 52, 68)), (7, (28, 125, 148)), (0, (95, 245, 245))):
        draw.rounded_rectangle([84 - pad, 102 - pad, 234 + pad, 262 + pad], radius=34 + pad, fill=col)
        draw.rounded_rectangle([278 - pad, 102 - pad, 428 + pad, 262 + pad], radius=34 + pad, fill=col)
    # Subtle inner highlight
    draw.rounded_rectangle([104, 118, 146, 152], radius=12, fill=(195, 255, 255))
    draw.rounded_rectangle([298, 118, 340, 152], radius=12, fill=(195, 255, 255))
    # Minimal status strip at top
    f = _load_font(18)
    draw.text((22, 16), "ESP-12S  •  AI READY", fill=(80, 195, 215), font=f)
    draw.text((438, 16), "3.7V", fill=(95, 235, 155), font=f)
    img.save(path)


def build_lcd_text_texture(path):
    """Vietnamese AI Response UI on the 2.0" SPI TFT."""
    W, H = 512, 384
    img = Image.new("RGB", (W, H), (14, 26, 50))
    draw = ImageDraw.Draw(img)
    draw.rectangle([0, 0, W, 44], fill=(22, 46, 86))
    draw.line([0, 44, W, 44], fill=(70, 145, 220), width=2)
    f_head, f_title, f_body = _load_font(20), _load_font(26), _load_font(24)
    draw.text((16, 11), "ESP-12S  |  WIFI CONNECTED", fill=(140, 225, 255), font=f_head)
    draw.rectangle([396, 12, 434, 32], outline=(110, 240, 130), width=2)
    draw.rectangle([400, 16, 430, 28], fill=(80, 225, 110))
    draw.text((444, 11), "3.7V", fill=(220, 240, 255), font=f_head)
    lines = [
        ("AI Response:", (210, 235, 255), f_title),
        ("Đã kết nối WiFi!", (235, 245, 255), f_body),
        ("Li-Po 406080 3000mAh OK.", (235, 245, 255), f_body),
        ("Chào bạn, tôi là trợ lý AI.", (235, 245, 255), f_body),
        ("Đang chờ nhận dữ liệu...", (200, 220, 245), f_body),
        ("TFT 2.0\" SPI sẵn sàng.", (235, 245, 255), f_body),
    ]
    y = 66
    for text, color, font in lines:
        draw.text((22, y), text, fill=color, font=font)
        y += 48
    img.save(path)


def build_esp12s_texture(path):
    """Top texture of ESP-12S module: dark PCB, golden meander WiFi antenna, silver RF shield."""
    W, H = 320, 200
    img = Image.new("RGB", (W, H), (22, 26, 32))
    draw = ImageDraw.Draw(img)
    for x in range(110, 305, 24):
        draw.rectangle([x, 0, x + 12, 14], fill=(212, 175, 55))
        draw.rectangle([x, H - 14, x + 12, H], fill=(212, 175, 55))
    gold = (212, 175, 55)
    pts = [(16, 170), (16, 30), (36, 30), (36, 150), (56, 150), (56, 30), (76, 30), (76, 170), (96, 170)]
    draw.line(pts, fill=gold, width=7)
    draw.rectangle([108, 22, 294, 178], fill=(195, 200, 206), outline=(140, 145, 152), width=3)
    draw.text((138, 62), "ESP-12S", fill=(55, 60, 68), font=_load_font(26))
    draw.text((146, 102), "WiFi 2.4G", fill=(75, 82, 92), font=_load_font(18))
    draw.text((158, 128), "AI-Thinker", fill=(85, 92, 102), font=_load_font(18))
    img.save(path)


def build_lipo_texture(path):
    """Top texture of Li-Po 3.7V 3000mAh 406080 silver pouch cell with yellow Kapton tape."""
    W, H = 400, 300
    img = Image.new("RGB", (W, H), (196, 202, 210))
    draw = ImageDraw.Draw(img)
    draw.rectangle([4, 4, W - 4, H - 4], outline=(150, 156, 165), width=4)
    draw.rectangle([4, 4, 52, H - 4], fill=(224, 168, 28))
    draw.text((90, 88), "Li-Po  3.7V  3000mAh", fill=(45, 50, 58), font=_load_font(28))
    draw.text((118, 134), "CELL 406080  11.1Wh", fill=(65, 72, 82), font=_load_font(22))
    img.save(path)


def build_assets():
    ASSET_DIR.mkdir(parents=True, exist_ok=True)
    build_technic_frame_mesh(ASSET_DIR / "technic_frame.obj")
    build_technic_beam_mesh(ASSET_DIR / "beam_11.obj", studs=11)
    build_technic_beam_mesh(ASSET_DIR / "beam_8.obj", studs=8)
    build_technic_beam_mesh(ASSET_DIR / "beam_7.obj", studs=7)
    build_technic_beam_mesh(ASSET_DIR / "beam_5.obj", studs=5)
    build_technic_beam_mesh(ASSET_DIR / "beam_3.obj", studs=3)
    # Rear internal gear train: 16T (N20) -> 20T (idler) -> 24T (rear wheel)
    build_gear_mesh(ASSET_DIR / "gear_16t.obj", teeth=16, r_outer=10.2, r_root=8.0, thickness=3.8, axis="y", lighten_holes=False)
    build_gear_mesh(ASSET_DIR / "gear_20t.obj", teeth=20, r_outer=12.8, r_root=10.4, thickness=3.8, axis="y", lighten_holes=True)
    build_gear_mesh(ASSET_DIR / "gear_tan.obj", teeth=24, r_outer=15.2, r_root=12.6, thickness=3.8, axis="y", lighten_holes=True)
    # Front steering gears: 12T red (SG90) -> 24T grey (fork)
    build_gear_mesh(ASSET_DIR / "gear_steer.obj", teeth=24, r_outer=15.0, r_root=12.4, thickness=4.5, axis="z")
    build_gear_mesh(ASSET_DIR / "gear_servo_red.obj", teeth=12, r_outer=8.4, r_root=6.8, thickness=7.0, axis="z", lighten_holes=False)
    build_knobby_tire_mesh(ASSET_DIR / "knobby_tire.obj", r_outer=38.0, r_inner=22.0, width=36.0, lugs=18)
    build_ribbed_tire_mesh(ASSET_DIR / "ribbed_tire.obj", r_outer=21.0, r_inner=12.0, width=20.0, ribs=22)
    build_lcd_eyes_texture(ASSET_DIR / "lcd_eyes.png")
    build_lcd_text_texture(ASSET_DIR / "lcd_screen.png")
    build_esp12s_texture(ASSET_DIR / "esp12s.png")
    build_lipo_texture(ASSET_DIR / "lipo_406080.png")


# ---------------------------------------------------------------- MuJoCo XML
def build_sg90_servo_xml(x, y, z, include_joint=True):
    """Blue translucent SG90/MG90S servo rigidly clamped to a LEGO Technic cross-cradle."""
    gear_body = (
        f"""
      <body name="servo_pinion" pos="{x:.4f} {y:.4f} {z + 0.0118:.4f}">
        <joint name="servo_shaft" type="hinge" axis="0 0 1" range="-68 68" damping="0.001" armature="0.0002"/>
        <geom type="mesh" mesh="gear_servo_red" euler="0 0 15" material="servo_red" mass="0.002"/>
        <geom type="cylinder" pos="0.0045 0 0.0038" size="0.0012 0.0005" material="rim_grey" mass="0.0001"/>
      </body>"""
        if include_joint
        else f'<geom type="mesh" mesh="gear_servo_red" pos="{x:.4f} {y:.4f} {z + 0.0118:.4f}" euler="0 0 15" material="servo_red" mass="0.002"/>'
    )
    # Flat stationary LEGO Technic H-frame (at z + 0.0065: cleanly ABOVE rotating fork & BELOW 24T gear!)
    cradle = (
        f"""
      <!-- Front light-grey bearing beam spanning left <-> right frames (vertical steering shaft spins in its center hole!) -->
      <geom type="box" pos="{FRONT_X:.4f} 0 {z + 0.0065:.4f}" size="0.0040 {FRAME_Y - 0.004:.4f} 0.0020" material="lego_grey" mass="0.004"/>
      <geom type="cylinder" pos="{FRONT_X:.4f} 0 {z + 0.0065:.4f}" size="0.0048 0.0022" material="lego_grey" mass="0.0005"/>
      <!-- Left & right dark-grey side beams bolting directly onto back of the light-grey bearing beam (clears fork!) -->
      <geom type="box" pos="{(FRONT_X + x - 0.0205) / 2:.4f} 0.0102 {z + 0.0065:.4f}" size="0.0265 0.0032 0.0020" material="lego_dark" mass="0.002"/>
      <geom type="box" pos="{(FRONT_X + x - 0.0205) / 2:.4f} -0.0102 {z + 0.0065:.4f}" size="0.0265 0.0032 0.0020" material="lego_dark" mass="0.002"/>
      <geom type="cylinder" pos="{FRONT_X:.4f} 0.0102 {z + 0.0065:.4f}" size="0.0018 0.0024" material="lego_blue_pin" mass="0.0001"/>
      <geom type="cylinder" pos="{FRONT_X:.4f} -0.0102 {z + 0.0065:.4f}" size="0.0018 0.0024" material="lego_blue_pin" mass="0.0001"/>
      <!-- Rear orange transverse beam spanning left <-> right frames & front orange ear ledge -->
      <geom type="box" pos="{x - 0.0205:.4f} 0 {z + 0.0025:.4f}" size="0.0036 {FRAME_Y - 0.004:.4f} 0.0024" material="servo_orange" mass="0.004"/>
      <geom type="box" pos="{x + 0.0095:.4f} 0 {z + 0.0050:.4f}" size="0.0028 0.0132 0.0018" material="servo_orange" mass="0.0015"/>
      <geom type="cylinder" pos="{x + 0.0090:.4f} 0 {z + 0.0055:.4f}" size="0.0014 0.0028" material="silver" mass="0.0002"/>
      <geom type="cylinder" pos="{x - 0.0190:.4f} 0 {z + 0.0045:.4f}" size="0.0014 0.0028" material="silver" mass="0.0002"/>
      <geom type="cylinder" pos="{x - 0.0205:.4f} 0.0102 {z + 0.0045:.4f}" size="0.0018 0.0042" material="lego_blue_pin" mass="0.0001"/>
      <geom type="cylinder" pos="{x - 0.0205:.4f} -0.0102 {z + 0.0045:.4f}" size="0.0018 0.0042" material="lego_blue_pin" mass="0.0001"/>"""
        if include_joint
        else f'<geom type="box" pos="{x - 0.019:.4f} {y:.4f} {z + 0.001:.4f}" size="0.0045 0.004 0.004" material="servo_orange" mass="0.002"/>'
    )
    return f"""
      <geom name="servo_body" type="box" pos="{x - 0.005:.4f} {y:.4f} {z - 0.005:.4f}" size="0.0110 0.0061 0.0105" material="sg90_blue" mass="0.009"/>
      <geom name="servo_boss" type="cylinder" pos="{x:.4f} {y:.4f} {z + 0.006:.4f}" size="0.0056 0.0035" material="sg90_blue" mass="0.001"/>
      <!-- SG90 mounting flange ears (front & rear) -->
      <geom type="box" pos="{x - 0.005:.4f} {y:.4f} {z + 0.001:.4f}" size="0.0160 0.0060 0.0012" material="sg90_blue" mass="0.0005"/>
      <geom type="box" pos="{x - 0.005:.4f} {y + 0.0063:.4f} {z - 0.007:.4f}" size="0.0082 0.0003 0.0062" material="lego_black" mass="0.0001"/>
      {cradle}
      {gear_body}"""


def build_front_wheel_assembly_xml(detached=False):
    """LEGO Technic steerable front fork + 24T grey gear + ribbed wheel + SG90 servo."""
    crown_z = 0.050
    wheel_dz = R_FRONT - crown_z
    fork_y = 0.016

    fork_geoms = f"""
        <geom type="mesh" mesh="gear_steer" pos="0 0 0.0118" material="lego_grey" mass="0.004"/>
        <geom type="cylinder" pos="0 0 0.006" size="0.0026 0.0085" material="silver" mass="0.001"/>
        <geom type="box" pos="0 0 -0.0008" size="0.0042 {fork_y + 0.0038:.4f} 0.0040" material="lego_grey" mass="0.004"/>
        <geom type="cylinder" pos="0 0 -0.008" size="0.0028 0.005" material="kapton_yellow" mass="0.001"/>
        <geom type="box" pos="0 {fork_y:.4f} -0.0035" size="0.0050 0.0050 0.0062" material="lego_black" mass="0.003"/>
        <geom type="box" pos="0 {-fork_y:.4f} -0.0035" size="0.0050 0.0050 0.0062" material="lego_black" mass="0.003"/>
        <geom type="cylinder" pos="0 {fork_y:.4f} -0.014" size="0.0025 0.0085" material="lego_grey" mass="0.002"/>
        <geom type="cylinder" pos="0 {-fork_y:.4f} -0.014" size="0.0025 0.0085" material="lego_grey" mass="0.002"/>
        <geom type="box" pos="0 {fork_y:.4f} {wheel_dz:.4f}" size="0.0056 0.0052 0.0062" material="lego_black" mass="0.003"/>
        <geom type="box" pos="0 {-fork_y:.4f} {wheel_dz:.4f}" size="0.0056 0.0052 0.0062" material="lego_black" mass="0.003"/>
        <geom type="cylinder" pos="0 0 {wheel_dz:.4f}" zaxis="0 1 0" size="0.0025 {fork_y + 0.004:.4f}" material="lego_grey" mass="0.002"/>
        <body name="front_wheel" pos="0 0 {wheel_dz:.4f}">
          <joint name="front_wheel" type="hinge" axis="0 1 0" damping="0.0003" armature="0.0001"/>
          <geom type="cylinder" size="{R_FRONT:.4f} {W_FRONT / 2:.4f}" zaxis="0 1 0"
                rgba="0 0 0 0" mass="0.018" contype="1" conaffinity="1"
                friction="1.1 0.01 0.001" condim="4"/>
          <geom type="mesh" mesh="ribbed_tire" material="tire" mass="0.001"/>
          <geom type="cylinder" size="0.0122 {W_FRONT / 2 - 0.001:.4f}" zaxis="0 1 0" material="rim_grey" mass="0.004"/>
          <geom type="box" size="0.0115 {W_FRONT / 2 + 0.0005:.4f} 0.0022" material="lego_dark" mass="0.0005"/>
          <geom type="box" size="0.0022 {W_FRONT / 2 + 0.0005:.4f} 0.0115" material="lego_dark" mass="0.0005"/>
        </body>"""

    if detached:
        servo_xml = build_sg90_servo_xml(SERVO_DX, 0.0, 0.0, include_joint=False)
        return f"""
    <body name="detached_front_fork" pos="0.115 0.064 {crown_z:.4f}" euler="0 0 24">
      <freejoint/>
      <geom type="box" pos="-0.004 0 {-crown_z + 0.0015:.4f}" size="0.018 0.018 0.0015" rgba="0 0 0 0"
            contype="1" conaffinity="1" mass="0.025" friction="1.2 0.01 0.001"/>
      {fork_geoms}
      {servo_xml}
    </body>"""
    else:
        servo_xml = build_sg90_servo_xml(FRONT_X + SERVO_DX, 0.0, crown_z, include_joint=True)
        return f"""
      {servo_xml}
      <body name="front_fork" pos="{FRONT_X:.4f} 0 {crown_z:.4f}">
        <joint name="steer" type="hinge" axis="0 0 1" range="-34 34" damping="0.004" armature="0.0004"/>
        {fork_geoms}
      </body>"""


def build_xml(detached=False):
    build_assets()
    zc = FRAME_Z0 + FRAME_H / 2  # 0.069 m
    gy = GEAR_PLANE_Y            # 0.025 m — tucked INSIDE left Technic frame!

    # Sleek 100% LEGO Technic chassis + top roll-bar liftarms + rear wheel arch
    technic_body_xml = f"""
      <!-- Left & right grey LEGO Technic perforated side frames (spanning x = -0.052..+0.042) -->
      <geom type="mesh" mesh="technic_frame" pos="-0.005 {FRAME_Y:.4f} {zc:.4f}" material="lego_grey" mass="0.024"/>
      <geom type="mesh" mesh="technic_frame" pos="-0.005 {-FRAME_Y:.4f} {zc:.4f}" material="lego_grey" mass="0.024"/>

      <!-- Sleek black LEGO Technic top roll-bar liftarms (11-stud rails + angled front & rear struts) -->
      <geom type="mesh" mesh="beam_11" pos="-0.010 {FRAME_Y:.4f} 0.098" material="lego_black" mass="0.007"/>
      <geom type="mesh" mesh="beam_11" pos="-0.010 {-FRAME_Y:.4f} 0.098" material="lego_black" mass="0.007"/>
      <!-- Rear angled 8-stud black struts FLUSH ON OUTER FACE (y = +/- 0.0450) — zero slicing through grey frame! -->
      <!-- Bottom hole on rear axle (-0.060, 0.038) -> top hole pinned into grey frame top-rail hole (-0.0387, 0.0892) -->
      <geom type="mesh" mesh="beam_8" pos="-0.0493 {FRAME_Y + 0.008:.4f} 0.0636" euler="0 -67.4 0" material="lego_black" mass="0.005"/>
      <geom type="mesh" mesh="beam_8" pos="-0.0493 {-FRAME_Y - 0.008:.4f} 0.0636" euler="0 -67.4 0" material="lego_black" mass="0.005"/>
      <!-- Left horizontal 7-stud black LEGO Technic gear-train beam holding all 3 rear axles (16T-20T-24T) at y = +0.032 -->
      <geom type="mesh" mesh="beam_7" pos="{(N20_X + REAR_X) / 2:.4f} 0.0320 {R_REAR:.4f}" material="lego_black" mass="0.005"/>
      <!-- Front vertical 3-stud black link FLUSH ON OUTER FACE (y = +0.0450) tying N20 axle -> grey frame lower hole (-0.0134, 0.0488) -->
      <geom type="mesh" mesh="beam_3" pos="-0.0138 {FRAME_Y + 0.008:.4f} {R_REAR + 0.006:.4f}" euler="0 -90 0" material="lego_black" mass="0.002"/>
      <!-- Symmetric right-side horizontal 5-stud swingarm beam & outer vertical 3-stud link -->
      <geom type="mesh" mesh="beam_5" pos="-0.044 {-FRAME_Y + 0.005:.4f} {R_REAR:.4f}" material="lego_black" mass="0.004"/>
      <geom type="mesh" mesh="beam_3" pos="-0.0303 {-FRAME_Y - 0.008:.4f} {R_REAR + 0.006:.4f}" euler="0 -90 0" material="lego_black" mass="0.002"/>
      <!-- Blue 3L Technic pins visibly joining outer black beams <-> grey frame <-> inner gear beam -->
      <geom type="cylinder" pos="-0.0387 {FRAME_Y + 0.004:.4f} 0.0892" zaxis="0 1 0" size="0.0023 0.0085" material="lego_blue_pin" mass="0.0003"/>
      <geom type="cylinder" pos="-0.0387 {-FRAME_Y - 0.004:.4f} 0.0892" zaxis="0 1 0" size="0.0023 0.0085" material="lego_blue_pin" mass="0.0003"/>
      <geom type="cylinder" pos="-0.0138 {FRAME_Y + 0.004:.4f} 0.0488" zaxis="0 1 0" size="0.0023 0.0085" material="lego_blue_pin" mass="0.0003"/>
      <geom type="cylinder" pos="-0.0303 {-FRAME_Y - 0.004:.4f} 0.0488" zaxis="0 1 0" size="0.0023 0.0085" material="lego_blue_pin" mass="0.0003"/>
      <geom type="cylinder" pos="-0.0303 {-FRAME_Y - 0.001:.4f} {R_REAR:.4f}" zaxis="0 1 0" size="0.0023 0.0110" material="lego_blue_pin" mass="0.0003"/>

      <!-- Color-coded LEGO Technic connector pins (blue & red accents) -->
      <geom type="cylinder" pos="0.037 {FRAME_Y + 0.004:.4f} 0.048" zaxis="0 1 0" size="0.0024 0.0025" material="lego_blue_pin" mass="0.0003"/>
      <geom type="cylinder" pos="0.037 {-FRAME_Y - 0.004:.4f} 0.048" zaxis="0 1 0" size="0.0024 0.0025" material="lego_blue_pin" mass="0.0003"/>
      <geom type="cylinder" pos="0.037 {FRAME_Y + 0.004:.4f} 0.089" zaxis="0 1 0" size="0.0024 0.0025" material="servo_red" mass="0.0003"/>
      <geom type="cylinder" pos="0.037 {-FRAME_Y - 0.004:.4f} 0.089" zaxis="0 1 0" size="0.0024 0.0025" material="servo_red" mass="0.0003"/>
      <geom type="cylinder" pos="-0.047 {FRAME_Y + 0.004:.4f} 0.089" zaxis="0 1 0" size="0.0024 0.0025" material="lego_blue_pin" mass="0.0003"/>
      <geom type="cylinder" pos="-0.047 {-FRAME_Y - 0.004:.4f} 0.089" zaxis="0 1 0" size="0.0024 0.0025" material="lego_blue_pin" mass="0.0003"/>
      <!-- Rear upper cross-beam over the tucked rear tire -->
      <geom type="box" pos="-0.052 0 0.098" size="0.004 0.036 0.004" material="lego_grey" mass="0.005"/>
      <geom type="box" pos="0.030 0 0.098" size="0.004 0.036 0.004" material="lego_grey" mass="0.005"/>

      <!-- Internal Technic cross-beams holding Li-Po 406080 & top electronics tray -->
      <geom type="box" pos="0.028 0 0.066" size="0.004 0.033 0.003" material="lego_dark" mass="0.005"/>
      <geom type="box" pos="-0.022 0 0.066" size="0.004 0.033 0.003" material="lego_dark" mass="0.005"/>
      <geom type="box" pos="-0.004 0 0.079" size="0.040 0.033 0.002" material="lego_dark" mass="0.010"/>"""

    # Tucked rear drivetrain: N20 (clear of tire) -> internal 16T -> 20T -> 24T -> compact Ø76x36 mm wheel
    rear_drivetrain_xml = f"""
      <!-- Rear axle & idler axle spanning cleanly through the 7-stud gear beam & outer 8-stud angled struts -->
      <geom type="cylinder" pos="{IDLER_X:.4f} 0.029 {R_REAR:.4f}" zaxis="0 1 0" size="0.0025 0.010" material="silver" mass="0.002"/>
      <geom type="cylinder" pos="{REAR_X:.4f} 0 {R_REAR:.4f}" zaxis="0 1 0" size="0.0034 0.050" material="silver" mass="0.009"/>

      <!-- N20 MICRO METAL GEARMOTOR + RIGID LEGO TECHNIC MOTOR CRADLE (100% clear of gear channel!) -->
      <geom type="box" pos="{N20_X:.4f} -0.007 {R_REAR + 0.0075:.4f}" size="0.0065 0.027 0.0024" material="lego_black" mass="0.003"/>
      <geom type="box" pos="{N20_X:.4f} -0.007 {R_REAR - 0.0075:.4f}" size="0.0065 0.027 0.0024" material="lego_black" mass="0.003"/>
      <geom type="box" pos="{N20_X:.4f} -0.014 {R_REAR:.4f}" size="0.0064 0.0020 0.0078" material="lego_black" mass="0.001"/>
      <geom type="box" pos="{(N20_X + IDLER_X) / 2:.4f} 0.0200 {R_REAR:.4f}" size="0.0165 0.0018 0.0080" material="lego_black" mass="0.003"/>
      <geom type="cylinder" pos="{N20_X:.4f} {-FRAME_Y - 0.004:.4f} {R_REAR + 0.0075:.4f}" zaxis="0 1 0" size="0.0022 0.0022" material="lego_blue_pin" mass="0.0002"/>

      <geom type="box" pos="{N20_X:.4f} -0.010 {R_REAR:.4f}" size="0.0056 0.0020 0.0048" material="lego_black" mass="0.001"/>
      <geom type="box" pos="{N20_X:.4f} -0.001 {R_REAR:.4f}" size="0.0060 0.0075 0.0050" material="silver" mass="0.007"/>
      <geom type="box" pos="{N20_X:.4f} 0.011 {R_REAR:.4f}" size="0.0060 0.0052 0.0050" material="brass" mass="0.005"/>
      <geom type="box" pos="{N20_X:.4f} 0.017 {R_REAR:.4f}" size="0.0062 0.0010 0.0052" material="silver" mass="0.001"/>
      <geom type="cylinder" pos="{N20_X:.4f} 0.033 {R_REAR:.4f}" zaxis="0 1 0" size="0.0020 0.016" material="silver" mass="0.001"/>

      <!-- Internal Gear 1 (Actuated): Tan 16T pinion on N20 shaft (tucked at y = {gy:.3f}) -->
      <body name="n20_pinion" pos="{N20_X:.4f} {gy:.4f} {R_REAR:.4f}">
        <joint name="n20_shaft" type="hinge" axis="0 1 0" damping="0.0004" armature="0.0002"/>
        <geom type="mesh" mesh="gear_16t" material="tan_gear" mass="0.002"/>
      </body>

      <!-- Internal Gear 2 (Idler): Dark-grey 20T idler gear -->
      <body name="idler_gear" pos="{IDLER_X:.4f} {gy:.4f} {R_REAR:.4f}">
        <joint name="idler_shaft" type="hinge" axis="0 1 0" damping="0.0002" armature="0.0002"/>
        <geom type="mesh" mesh="gear_20t" euler="0 9 0" material="lego_mid" mass="0.0025"/>
      </body>

      <!-- Internal Gear 3 + Compact Tucked Rear Knobby Wheel (Ø76 x 36 mm) -->
      <body name="rear_wheel" pos="{REAR_X:.4f} 0 {R_REAR:.4f}">
        <joint name="rear_wheel" type="hinge" axis="0 1 0" damping="0.0008" armature="0.0004"/>
        <geom type="cylinder" size="{R_REAR:.4f} {W_REAR / 2:.4f}" zaxis="0 1 0"
              rgba="0 0 0 0" mass="0.080" contype="1" conaffinity="1"
              friction="1.25 0.02 0.002" condim="4"/>
        <geom type="mesh" mesh="knobby_tire" material="tire" mass="0.001"/>
        <geom type="cylinder" size="0.0225 {W_REAR / 2 - 0.003:.4f}" zaxis="0 1 0" material="rim_grey" mass="0.011"/>
        <geom type="cylinder" size="0.0065 {W_REAR / 2 + 0.001:.4f}" zaxis="0 1 0" material="lego_dark" mass="0.001"/>
        <geom type="box" size="0.020 {W_REAR / 2 - 0.001:.4f} 0.0028" material="lego_dark" mass="0.001"/>
        <geom type="box" size="0.0028 {W_REAR / 2 - 0.001:.4f} 0.020" material="lego_dark" mass="0.001"/>
        <!-- Light-grey 24T driven gear tucked cleanly inside left frame at y = {gy:.3f} -->
        <geom type="mesh" mesh="gear_tan" pos="0 {gy:.4f} 0" material="lego_grey" mass="0.003"/>
      </body>"""

    fork_attached = "" if detached else build_front_wheel_assembly_xml(detached=False)
    fork_detached = build_front_wheel_assembly_xml(detached=True) if detached else ""
    detached_support = (
        '<geom type="box" pos="0.032 0 0.030" size="0.008 0.024 0.004" rgba="0 0 0 0" contype="1" conaffinity="1" mass="0.001"/>'
        if detached else ""
    )
    steer_equality = (
        ""
        if detached
        else f'<joint name="steer_mesh_2to1" joint1="servo_shaft" joint2="steer" polycoef="0 {-STEER_RATIO:.4f} 0 0 0" solref="0.004 1"/>'
    )
    servo_actuator = "" if detached else '<motor name="servo_motor" joint="servo_shaft" ctrlrange="-0.30 0.30"/>'

    return f"""
<mujoco model="ai_rover_technic_compact">
  <compiler meshdir="{ASSET_DIR}" texturedir="{ASSET_DIR}"/>
  <option timestep="0.002" integrator="implicitfast"/>
  <visual>
    <headlight ambient=".50 .48 .46" diffuse=".65 .63 .60" specular=".32 .32 .32"/>
    <quality shadowsize="4096"/>
    <global offwidth="1280" offheight="960"/>
  </visual>
  <asset>
    <texture name="wood_grid" type="2d" builtin="checker" rgb1=".68 .54 .38" rgb2=".62 .48 .33" width="512" height="512"/>
    <material name="floor_mat" texture="wood_grid" texrepeat="30 30" specular=".15" shininess=".2"/>
    <texture name="sky" type="skybox" builtin="gradient" rgb1=".25 .32 .42" rgb2=".08 .10 .14" width="512" height="512"/>

    <texture name="lcd_eyes_tex" type="2d" file="lcd_eyes.png"/>
    <material name="lcd_eyes_mat" texture="lcd_eyes_tex" emission="0.55" specular=".2" shininess=".5"/>
    <texture name="lcd_text_tex" type="2d" file="lcd_screen.png"/>
    <material name="lcd_text_mat" texture="lcd_text_tex" emission="0.38" specular=".2" shininess=".5"/>
    <material name="lcd_off" rgba=".06 .08 .12 1" specular=".4"/>
    <texture name="esp_tex" type="2d" file="esp12s.png"/>
    <material name="esp_mat" texture="esp_tex" specular=".5" shininess=".6"/>
    <texture name="lipo_tex" type="2d" file="lipo_406080.png"/>
    <material name="lipo_mat" texture="lipo_tex" specular=".6" shininess=".5"/>

    <material name="lego_grey" rgba=".48 .49 .51 1" specular=".35" shininess=".4"/>
    <material name="lego_mid" rgba=".30 .32 .36 1" specular=".35" shininess=".4"/>
    <material name="lego_dark" rgba=".22 .23 .25 1" specular=".3"/>
    <material name="lego_black" rgba=".10 .10 .11 1" specular=".35" shininess=".4"/>
    <material name="lego_blue_pin" rgba=".10 .30 .82 1"/>
    <material name="sg90_blue" rgba=".14 .34 .88 .78" specular=".8" shininess=".8"/>
    <material name="mg90s_metal" rgba=".16 .22 .36 .88" specular=".9" shininess=".85"/>
    <material name="servo_red" rgba=".84 .16 .14 1" specular=".45" shininess=".5"/>
    <material name="servo_orange" rgba=".90 .28 .12 1" specular=".4"/>
    <material name="wire_red" rgba=".82 .12 .12 1"/>
    <material name="rim_grey" rgba=".74 .75 .77 1" specular=".4"/>
    <material name="tire" rgba=".09 .09 .10 1" specular=".1" shininess=".1"/>
    <material name="tan_gear" rgba=".82 .74 .50 1" specular=".3"/>
    <material name="brass" rgba=".86 .70 .24 1" specular=".88" shininess=".85"/>
    <material name="kapton_yellow" rgba=".92 .72 .14 1" specular=".5"/>
    <material name="pcb_blue" rgba=".08 .28 .62 1" specular=".4"/>
    <material name="pcb_dark" rgba=".12 .15 .18 1" specular=".4"/>
    <material name="bezel_white" rgba=".90 .91 .92 1" specular=".5"/>
    <material name="silver" rgba=".78 .80 .82 1" specular=".85" shininess=".8"/>
    <material name="led_blue" rgba=".25 .65 1.0 1" emission="1.0"/>
    <material name="led_red" rgba="1.0 .20 .15 1" emission="1.0"/>
    <material name="led_off" rgba=".25 .28 .32 1" emission="0.0"/>

    <mesh name="technic_frame" file="technic_frame.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="beam_11" file="beam_11.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="beam_8" file="beam_8.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="beam_7" file="beam_7.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="beam_5" file="beam_5.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="beam_3" file="beam_3.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="gear_16t" file="gear_16t.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="gear_20t" file="gear_20t.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="gear_tan" file="gear_tan.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="gear_steer" file="gear_steer.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="gear_servo_red" file="gear_servo_red.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="knobby_tire" file="knobby_tire.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="ribbed_tire" file="ribbed_tire.obj" scale="{MM} {MM} {MM}"/>
  </asset>

  <default>
    <geom contype="0" conaffinity="0"/>
  </default>

  <worldbody>
    <light pos="0.8 0.8 2.2" dir="-.3 -.3 -1" directional="true" castshadow="true"/>
    <light pos="-0.8 -0.6 1.6" dir=".3 .2 -1" directional="true" diffuse=".35 .35 .38"/>
    <geom name="floor" type="plane" size="25 25 .1" material="floor_mat" contype="1" conaffinity="1"/>

    <body name="chassis" pos="0 0 0.001">
      <freejoint/>

      {technic_body_xml}

      <!-- POWER: Li-Po 3.7V 3000mAh (cell 406080: 80 x 60 x 5 mm) flat in mid-chassis -->
      <geom type="box" pos="-0.002 0 0.073" size="0.039 0.0295 0.0026" material="lipo_mat" mass="0.055"/>
      <geom type="capsule" fromto="-0.036 0.010 0.075 -0.036 0.014 0.083" size="0.0010" material="wire_red" mass="0.0003"/>
      <geom type="capsule" fromto="-0.036 0.006 0.075 -0.036 0.010 0.083" size="0.0010" material="lego_black" mass="0.0003"/>

      <!-- TOP DECK: ESP-12S + TP4056 TYPE-C + KCD1 ROCKER SWITCH (recessed cleanly under Technic rails) -->
      <geom type="box" pos="0.014 0 0.083" size="0.016 0.011 0.0015" material="pcb_dark" mass="0.004"/>
      <geom type="box" pos="0.014 0 0.0855" size="0.012 0.008 0.0016" material="esp_mat" mass="0.003"/>
      <geom name="esp_led" type="sphere" pos="0.004 -0.005 0.0875" size="0.0015" material="led_blue" mass="0.0001"/>

      <geom type="box" pos="-0.024 0.014 0.083" size="0.013 0.0085 0.0012" material="pcb_blue" mass="0.003"/>
      <geom type="box" pos="-0.036 0.014 0.0855" size="0.0035 0.0045 0.0018" material="silver" mass="0.001"/>
      <geom type="box" pos="-0.022 0.014 0.0848" size="0.003 0.0025 0.0008" material="lego_black" mass="0.0003"/>
      <geom type="box" pos="-0.014 0.014 0.0848" size="0.002 0.002 0.0007" material="lego_black" mass="0.0002"/>
      <geom name="tp_led_red" type="sphere" pos="-0.029 0.0185 0.0850" size="0.0013" material="led_red" mass="0.0001"/>
      <geom name="tp_led_blue" type="sphere" pos="-0.029 0.0095 0.0850" size="0.0013" material="led_blue" mass="0.0001"/>

      <geom type="box" pos="-0.024 -0.016 0.085" size="0.0075 0.0050 0.0045" material="lego_black" mass="0.003"/>
      <geom name="kcd1_rocker" type="box" pos="-0.024 -0.016 0.0905" euler="0 -14 0"
            size="0.0055 0.0036 0.0022" material="servo_red" mass="0.001"/>

      <!-- FRONT DISPLAY: 2.0" SPI TFT LCD (58 x 38 mm) + RIGID LEGO TECHNIC 4-POINT STANDOFF MOUNT -->
      <!-- Upper full-width LEGO Technic cross-beam spanning left <-> right side frames (clears 24T steer gear by 21 mm) -->
      <geom type="box" pos="0.041 0 0.0835" size="0.0038 {FRAME_Y - 0.004:.4f} 0.0035" material="lego_dark" mass="0.004"/>
      <!-- Lower left & right LEGO Technic L-brackets pinned to side frames (center open so front fork steers +/-34° freely!) -->
      <geom type="box" pos="0.041 0.0295 0.0525" size="0.0038 0.0075 0.0035" material="lego_dark" mass="0.0015"/>
      <geom type="box" pos="0.041 -0.0295 0.0525" size="0.0038 0.0075 0.0035" material="lego_dark" mass="0.0015"/>
      <!-- Blue Technic pins anchoring upper beam & lower L-brackets into both grey side frames -->
      <geom type="cylinder" pos="0.041 {FRAME_Y + 0.004:.4f} 0.0835" zaxis="0 1 0" size="0.0022 0.0022" material="lego_blue_pin" mass="0.0002"/>
      <geom type="cylinder" pos="0.041 {-FRAME_Y - 0.004:.4f} 0.0835" zaxis="0 1 0" size="0.0022 0.0022" material="lego_blue_pin" mass="0.0002"/>
      <geom type="cylinder" pos="0.041 {FRAME_Y + 0.004:.4f} 0.0525" zaxis="0 1 0" size="0.0022 0.0022" material="lego_blue_pin" mass="0.0002"/>
      <geom type="cylinder" pos="0.041 {-FRAME_Y - 0.004:.4f} 0.0525" zaxis="0 1 0" size="0.0022 0.0022" material="lego_blue_pin" mass="0.0002"/>
      <!-- 4 Brass M2 hex standoffs bolting the 4 TFT PCB corner holes back to the Technic mount -->
      <geom type="cylinder" pos="0.0455 0.0255 0.0835" zaxis="1 0 0" size="0.0022 0.0038" material="brass" mass="0.0005"/>
      <geom type="cylinder" pos="0.0455 -0.0255 0.0835" zaxis="1 0 0" size="0.0022 0.0038" material="brass" mass="0.0005"/>
      <geom type="cylinder" pos="0.0468 0.0255 0.0525" zaxis="1 0 0" size="0.0022 0.0046" material="brass" mass="0.0005"/>
      <geom type="cylinder" pos="0.0468 -0.0255 0.0525" zaxis="1 0 0" size="0.0022 0.0046" material="brass" mass="0.0005"/>

      <body name="lcd_module" pos="0.051 0 0.068" euler="0 -4 0">
        <geom type="box" pos="-0.0018 0 0" size="0.0012 0.029 0.019" material="pcb_blue" mass="0.010"/>
        <geom type="box" pos="0.0004 0 0" size="0.0010 0.027 0.0175" material="lego_black" mass="0.006"/>
        <geom name="lcd_face" type="box" pos="0.0016 0 0" size="0.0003 0.0245 0.0155" material="lcd_eyes_mat" mass="0.001"/>
        <!-- 4 silver M2 screw heads on front of TFT PCB -->
        <geom type="cylinder" pos="-0.0002 0.0255 0.0155" zaxis="1 0 0" size="0.0018 0.0008" material="silver" mass="0.0001"/>
        <geom type="cylinder" pos="-0.0002 -0.0255 0.0155" zaxis="1 0 0" size="0.0018 0.0008" material="silver" mass="0.0001"/>
        <geom type="cylinder" pos="-0.0002 0.0255 -0.0155" zaxis="1 0 0" size="0.0018 0.0008" material="silver" mass="0.0001"/>
        <geom type="cylinder" pos="-0.0002 -0.0255 -0.0155" zaxis="1 0 0" size="0.0018 0.0008" material="silver" mass="0.0001"/>
      </body>

      <!-- Invisible chassis bounding collider -->
      <geom type="box" pos="-0.006 0 {zc + 0.008:.4f}" size="0.048 0.038 0.028"
            rgba="0 0 0 0" contype="1" conaffinity="1" mass="0.001"/>
      {detached_support}

      {rear_drivetrain_xml}
      {fork_attached}
    </body>

    {fork_detached}
  </worldbody>

  <!-- Real physical gear couplings: 16T->20T->24T (1.5:1 rear) & 12T->24T (2:1 front steer) -->
  <equality>
    <joint name="n20_to_idler" joint1="n20_shaft" joint2="idler_shaft" polycoef="0 -1.25 0 0 0" solref="0.004 1"/>
    <joint name="idler_to_rear" joint1="idler_shaft" joint2="rear_wheel" polycoef="0 -1.20 0 0 0" solref="0.004 1"/>
    {steer_equality}
  </equality>

  <actuator>
    <motor name="n20_motor" joint="n20_shaft" ctrlrange="-0.25 0.25"/>
    {servo_actuator}
  </actuator>
</mujoco>"""


# ---------------------------------------------------------------- controller
class RoverController:
    def __init__(self, model, detached=False):
        self.m = model
        self.detached = detached
        self.body = model.body("chassis").id
        self.act_n20 = model.actuator("n20_motor").id
        self.act_servo = None if detached else model.actuator("servo_motor").id

        self.q_n20 = model.jnt_qposadr[model.joint("n20_shaft").id]
        self.v_n20 = model.jnt_dofadr[model.joint("n20_shaft").id]
        self.q_idler = model.jnt_qposadr[model.joint("idler_shaft").id]
        self.q_rear = model.jnt_qposadr[model.joint("rear_wheel").id]

        self.q_servo = None if detached else model.jnt_qposadr[model.joint("servo_shaft").id]
        self.v_servo = None if detached else model.jnt_dofadr[model.joint("servo_shaft").id]
        self.q_steer = None if detached else model.jnt_qposadr[model.joint("steer").id]

        self.target_v = 0.0
        self.v_cmd = 0.0
        self.target_steer = 0.0
        self.servo_cmd = 0.0
        self.power_on = True
        self.eyes_mode = True
        self.servo_type = "SG90"

    def _refresh_lcd(self):
        m = self.m
        if not self.power_on:
            m.geom_matid[m.geom("lcd_face").id] = m.material("lcd_off").id
        else:
            mat = "lcd_eyes_mat" if self.eyes_mode else "lcd_text_mat"
            m.geom_matid[m.geom("lcd_face").id] = m.material(mat).id

    def toggle_eyes(self):
        self.eyes_mode = not self.eyes_mode
        self._refresh_lcd()

    def toggle_power(self):
        self.power_on = not self.power_on
        m = self.m
        self._refresh_lcd()
        m.geom_matid[m.geom("esp_led").id] = m.material("led_blue" if self.power_on else "led_off").id
        if not self.power_on:
            self.target_v = 0.0

    def toggle_servo_type(self):
        self.servo_type = "MG90S" if self.servo_type == "SG90" else "SG90"
        if not self.detached:
            mat = self.m.material("mg90s_metal" if self.servo_type == "MG90S" else "sg90_blue").id
            self.m.geom_matid[self.m.geom("servo_body").id] = mat
            self.m.geom_matid[self.m.geom("servo_boss").id] = mat

    def __call__(self, d, dt):
        v_goal = self.target_v if self.power_on else 0.0
        self.v_cmd += float(np.clip(v_goal - self.v_cmd, -0.6 * dt, 0.6 * dt))

        if self.detached:
            d.ctrl[self.act_n20] = 0.0
            return

        # 1. SG90/MG90S servo -> 2:1 gear mesh -> front steering fork
        stall_s, max_spd_s = SERVO_SPECS[self.servo_type]
        target_servo = float(np.clip(-STEER_RATIO * self.target_steer, -MAX_SERVO, MAX_SERVO))
        if self.power_on:
            self.servo_cmd += float(np.clip(target_servo - self.servo_cmd, -max_spd_s * dt, max_spd_s * dt))
            err_s = self.servo_cmd - d.qpos[self.q_servo]
            tau_s = 1.8 * err_s - 0.03 * d.qvel[self.v_servo]
            d.ctrl[self.act_servo] = float(np.clip(tau_s, -stall_s, stall_s))
        else:
            d.ctrl[self.act_servo] = 0.0

        # 2. N20 motor -> 16T:20T:24T (1.5:1) -> tucked rear wheel
        if not self.power_on:
            d.ctrl[self.act_n20] = 0.0
            return

        w_n20_ref = 1.5 * (self.v_cmd / R_REAR)
        w = d.qvel[self.v_n20]
        tau = 0.045 * (w_n20_ref - w)
        tau = float(np.clip(
            tau,
            -N20_STALL * max(0.0, 1.0 + w / N20_NOLOAD),
            N20_STALL * max(0.0, 1.0 - w / N20_NOLOAD),
        ))
        d.ctrl[self.act_n20] = tau


def load(detached=False):
    model = mujoco.MjModel.from_xml_string(build_xml(detached=detached))
    data = mujoco.MjData(model)
    mujoco.mj_forward(model, data)
    return model, data


# ---------------------------------------------------------------- modes
def run_headless():
    model, data = load(detached=False)
    total = model.body_subtreemass[model.body("chassis").id]
    print(f"Total mass: {total * 1000:.0f} g")
    ctrl = RoverController(model, detached=False)
    script = [
        (0.0, 0.0, 0.0, "idle settle (compact 16T:20T:24T + SG90 2:1)"),
        (1.0, 0.30, 0.0, "N20 drive forward 0.30 m/s"),
        (4.0, 0.25, math.radians(22), "SG90 steer left +22 deg"),
        (7.5, 0.25, math.radians(-22), "SG90 steer right -22 deg"),
        (11.0, -0.22, 0.0, "N20 reverse -0.22 m/s"),
        (13.5, 0.0, 0.0, "stop"),
    ]
    i, nxt, body = 0, 0.0, model.body("chassis").id
    max_steer_slip = 0.0
    max_drive_slip = 0.0
    while data.time < 15.0:
        if i < len(script) and data.time >= script[i][0]:
            _, ctrl.target_v, ctrl.target_steer, label = script[i]
            print(f"--- {label}")
            i += 1
        ctrl(data, model.opt.timestep)
        mujoco.mj_step(model, data)
        max_steer_slip = max(max_steer_slip, abs(data.qpos[ctrl.q_servo] + STEER_RATIO * data.qpos[ctrl.q_steer]))
        max_drive_slip = max(
            max_drive_slip,
            abs(data.qpos[ctrl.q_n20] + 1.25 * data.qpos[ctrl.q_idler]),
            abs(data.qpos[ctrl.q_idler] + 1.20 * data.qpos[ctrl.q_rear]),
        )
        R = data.xmat[body].reshape(3, 3)
        roll = math.atan2(R[2, 1], R[2, 2])
        pitch = math.asin(np.clip(-R[2, 0], -1, 1))
        yaw = math.atan2(R[1, 0], R[0, 0])
        if data.time >= nxt:
            vx = np.linalg.norm(data.qvel[:2])
            fork_deg = math.degrees(data.qpos[ctrl.q_steer])
            print(f"t={data.time:4.1f} pos=({data.qpos[0]:+.2f},{data.qpos[1]:+.2f}) "
                  f"v={vx:.2f} fork={fork_deg:+5.1f}° yaw={math.degrees(yaw):+6.1f}° "
                  f"roll={math.degrees(roll):+4.1f}° pitch={math.degrees(pitch):+4.1f}°")
            nxt += 1.0
        if abs(roll) > 0.6 or abs(pitch) > 0.6:
            print(f"TIPPED at t={data.time:.2f} (roll={math.degrees(roll):.1f}°, pitch={math.degrees(pitch):.1f}°)")
            return
    print(f"OK: stable | 2:1 steer slip={math.degrees(max_steer_slip):.2f}° | 1.5:1 N20 slip={math.degrees(max_drive_slip):.2f}°")


def render_previews():
    """Render compact 3/4 view, front-eyes view, and top layout."""
    views = (
        (False, "preview_assembled.png", -135, -20, 0.29, [-0.010, 0.00, 0.060]),
        (False, "preview_top_layout.png", -90, -72, 0.25, [-0.010, 0.00, 0.070]),
        (True, "preview_detached.png", -138, -22, 0.34, [0.02, 0.02, 0.058]),
    )
    for detached, fname, azim, elev, dist, lookat in views:
        model, data = load(detached=detached)
        ctrl = RoverController(model, detached=detached)
        for _ in range(250):
            ctrl(data, model.opt.timestep)
            mujoco.mj_step(model, data)
        renderer = mujoco.Renderer(model, height=720, width=960)
        cam = mujoco.MjvCamera()
        cam.type = mujoco.mjtCamera.mjCAMERA_FREE
        cam.lookat[:] = lookat
        cam.distance = dist
        cam.azimuth = azim
        cam.elevation = elev
        renderer.update_scene(data, camera=cam)
        out = ASSET_DIR / fname
        Image.fromarray(renderer.render()).save(out)
        renderer.close()
        print(f"Saved {out}")


KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT = 265, 264, 263, 262


def run_viewer(detached=False):
    import mujoco.viewer

    model, data = load(detached=detached)
    ctrl = RoverController(model, detached=detached)

    def on_key(key):
        if key == KEY_UP:
            ctrl.target_v = min(ctrl.target_v + 0.08, 0.40)
        elif key == KEY_DOWN:
            ctrl.target_v = max(ctrl.target_v - 0.08, -0.40)
        elif key == KEY_LEFT:
            ctrl.target_steer = min(ctrl.target_steer + math.radians(10), MAX_STEER)
        elif key == KEY_RIGHT:
            ctrl.target_steer = max(ctrl.target_steer - math.radians(10), -MAX_STEER)
        elif key in (ord("C"), ord("c")):
            ctrl.target_steer = 0.0
        elif key in (ord("E"), ord("e")):
            ctrl.toggle_eyes()
            print(f"TFT: {'Cyan Eyes' if ctrl.eyes_mode else 'AI Response text'}", flush=True)
            return
        elif key in (ord("P"), ord("p")):
            ctrl.toggle_power()
            print(f"KCD1 Power: {'ON' if ctrl.power_on else 'OFF'}", flush=True)
            return
        elif key in (ord("M"), ord("m")):
            ctrl.toggle_servo_type()
            stall, spd = SERVO_SPECS[ctrl.servo_type]
            print(f"Servo: {ctrl.servo_type} (stall={stall:.2f} N·m, speed={spd:.1f} rad/s)", flush=True)
            return
        else:
            return
        print(f"speed={ctrl.target_v:+.2f} m/s  fork_steer={math.degrees(ctrl.target_steer):+.0f}°", flush=True)

    with mujoco.viewer.launch_passive(model, data, key_callback=on_key) as viewer:
        viewer.cam.type = mujoco.mjtCamera.mjCAMERA_TRACKING
        viewer.cam.trackbodyid = model.body("chassis").id
        viewer.cam.distance = 0.30
        viewer.cam.elevation = -20
        viewer.cam.azimuth = -135
        dt = model.opt.timestep
        while viewer.is_running():
            start = time.time()
            with viewer.lock():
                ctrl(data, dt)
                mujoco.mj_step(model, data)
            viewer.sync()
            left = dt - (time.time() - start)
            if left > 0:
                time.sleep(left)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description="MuJoCo simulation of the Compact LEGO Technic AI Rover")
    p.add_argument("--headless", action="store_true", help="Run automated drive/steer/gear-mesh test")
    p.add_argument("--detached", action="store_true", help="Start with front steering wheel + SG90 servo detached")
    p.add_argument("--render", action="store_true", help="Render preview PNGs")
    args = p.parse_args()
    if args.render:
        render_previews()
    elif args.headless:
        run_headless()
    else:
        run_viewer(detached=args.detached)
