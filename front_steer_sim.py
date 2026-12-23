"""Naked open-air MuJoCo motion simulation of SG90/MG90S steering + N20 3-gear rear drive.

No shell, no side walls, no brackets blocking the view (pass `--mounts` to show Technic cradles):
  1. Front steering (2:1): SG90/MG90S servo (red 12T pinion) -> grey 24T steering gear + fork + front wheel.
  2. Rear drive (1.5:1): N20 metal gearmotor (covered brass gearbox) -> tan 16T -> dark-grey 20T -> grey 24T + rear wheel.
  Both gear trains are driven exclusively through the 2 real motor shafts via MuJoCo <equality><joint>.

Controls (viewer window):
    A              toggle Auto-demo (default ON: sweeps steering + drives N20) vs Manual
    Up / Down      manual N20 rear motor throttle (+/- 25%, switches to Manual)
    Left / Right   manual SG90 front steering (+/- 6 deg, switches to Manual)
    C              center steering (0 deg) & stop rear motor
    M              toggle servo spec: SG90 (0.16 N·m) <-> MG90S (0.22 N·m)
    Space          pause,  Backspace: reset

Usage:
    .venv/bin/mjpython front_steer_sim.py            # naked open-air mechanism (default)
    .venv/bin/mjpython front_steer_sim.py --mounts   # show LEGO Technic motor/servo brackets
    .venv/bin/python front_steer_sim.py --headless   # automated 2:1 steer + 1.5:1 N20 test
    .venv/bin/python front_steer_sim.py --render     # save close-up preview PNG
"""

import argparse
import math
import time

import mujoco
import numpy as np
from PIL import Image, ImageDraw

import ai_rover_sim as rover

ASSET_DIR = rover.ASSET_DIR
MM = 0.001

# Synced 1:1 with ai_rover_sim.py coordinates
FRONT_X = rover.FRONT_X          # +0.032 m
GEAR_DX = -rover.SERVO_DX        #  0.021 m (12T + 24T pitch spacing)
STEER_RATIO = rover.STEER_RATIO  #  2.0

REAR_X = rover.REAR_X            # -0.060 m
IDLER_X = rover.IDLER_X          # -0.0345 m (24T + 20T = 25.5 mm)
N20_X = rover.N20_X              # -0.0140 m (20T + 16T = 20.5 mm)
GEAR_PLANE_Y = rover.GEAR_PLANE_Y  # 0.025 m
FRAME_Y = rover.FRAME_Y          # 0.037 m

R_FRONT = rover.R_FRONT          # 0.021 m
W_FRONT = rover.W_FRONT          # 0.020 m
R_REAR = rover.R_REAR            # 0.038 m
W_REAR = rover.W_REAR            # 0.036 m

MAX_FORK_RAD = math.radians(34)
MAX_SERVO_RAD = MAX_FORK_RAD * STEER_RATIO

SERVO_SPECS = rover.SERVO_SPECS
N20_STALL = rover.N20_STALL
N20_NOLOAD = rover.N20_NOLOAD


def build_angle_dial_texture(path):
    """Top-down protractor dial (-30°, 0°, +30°) beneath the front wheel."""
    W, H = 512, 512
    img = Image.new("RGB", (W, H), (44, 48, 56))
    draw = ImageDraw.Draw(img)
    cx, cy = W // 2, H // 2
    draw.ellipse([28, 28, W - 28, H - 28], outline=(110, 120, 138), width=3)
    draw.ellipse([64, 64, W - 64, H - 64], outline=(75, 82, 95), width=2)
    for deg in range(-45, 46, 15):
        rad = math.radians(deg)
        r0 = 175 if deg % 30 == 0 else 192
        r1 = 224
        x0, y0 = cx + r0 * math.cos(rad), cy - r0 * math.sin(rad)
        x1, y1 = cx + r1 * math.cos(rad), cy - r1 * math.sin(rad)
        col = (95, 210, 255) if deg == 0 else (180, 190, 205)
        draw.line([x0, y0, x1, y1], fill=col, width=4 if deg == 0 else 2)
        draw.line([cx - r0 * math.cos(rad), cy + r0 * math.sin(rad),
                   cx - r1 * math.cos(rad), cy + r1 * math.sin(rad)], fill=col, width=4 if deg == 0 else 2)
    draw.line([cx - 28, cy, cx + 28, cy], fill=(95, 210, 255), width=2)
    draw.line([cx, cy - 28, cx, cy + 28], fill=(95, 210, 255), width=2)
    img.save(path)


def build_xml(show_mounts=False):
    rover.build_assets()
    build_angle_dial_texture(ASSET_DIR / "steer_dial.png")

    lift = 0.014
    crown_z = 0.050 + lift          # 0.064 m
    wheel_dz = R_FRONT - 0.050      # -0.029 m
    rear_z = R_REAR + lift          # 0.052 m
    fork_y = 0.016
    gear_z = crown_z + 0.0118       # gears sit cleanly ABOVE stationary H-frame (z = crown_z + 0.0065)
    servo_x = FRONT_X - GEAR_DX     # +0.011 m
    gy = GEAR_PLANE_Y               # 0.025 m

    mounts_xml = (
        f"""
    <!-- 0. REAL PERFORATED GREY LEGO TECHNIC SIDE FRAMES (left & right, exact 1:1 with ai_rover_sim.py) -->
    <geom type="mesh" mesh="technic_frame" pos="-0.005 {FRAME_Y:.4f} {rear_z + 0.031:.4f}" material="lego_grey"/>
    <geom type="mesh" mesh="technic_frame" pos="-0.005 {-FRAME_Y:.4f} {rear_z + 0.031:.4f}" material="lego_grey"/>

    <!-- 1. FLAT STATIONARY LEGO TECHNIC H-FRAME (at z = crown_z + 0.0065: cleanly ABOVE rotating fork & BELOW 24T gear!) -->
    <!-- Front light-grey bearing beam spanning left <-> right grey side frames -->
    <geom type="box" pos="{FRONT_X:.4f} 0 {crown_z + 0.0065:.4f}" size="0.0040 {FRAME_Y - 0.004:.4f} 0.0020" material="lego_grey"/>
    <geom type="cylinder" pos="{FRONT_X:.4f} 0 {crown_z + 0.0065:.4f}" size="0.0048 0.0022" material="lego_grey"/>
    <!-- Left & right dark-grey side beams: bolt directly onto the back of the light-grey bearing beam at y = +/- 10.2 mm -->
    <geom type="box" pos="{(FRONT_X + servo_x - 0.0205) / 2:.4f} 0.0102 {crown_z + 0.0065:.4f}" size="0.0265 0.0032 0.0020" material="lego_dark"/>
    <geom type="box" pos="{(FRONT_X + servo_x - 0.0205) / 2:.4f} -0.0102 {crown_z + 0.0065:.4f}" size="0.0265 0.0032 0.0020" material="lego_dark"/>
    <geom type="cylinder" pos="{FRONT_X:.4f} 0.0102 {crown_z + 0.0065:.4f}" size="0.0018 0.0024" material="lego_blue_pin"/>
    <geom type="cylinder" pos="{FRONT_X:.4f} -0.0102 {crown_z + 0.0065:.4f}" size="0.0018 0.0024" material="lego_blue_pin"/>
    <!-- Rear orange transverse beam spanning left <-> right grey frames & front orange ear ledge -->
    <geom type="box" pos="{servo_x - 0.0205:.4f} 0 {crown_z + 0.0025:.4f}" size="0.0036 {FRAME_Y - 0.004:.4f} 0.0024" material="servo_orange"/>
    <geom type="box" pos="{servo_x + 0.0095:.4f} 0 {crown_z + 0.0050:.4f}" size="0.0028 0.0132 0.0018" material="servo_orange"/>
    <geom type="cylinder" pos="{servo_x + 0.0090:.4f} 0 {crown_z + 0.0055:.4f}" size="0.0014 0.0028" material="silver"/>
    <geom type="cylinder" pos="{servo_x - 0.0190:.4f} 0 {crown_z + 0.0045:.4f}" size="0.0014 0.0028" material="silver"/>
    <geom type="cylinder" pos="{servo_x - 0.0205:.4f} 0.0102 {crown_z + 0.0045:.4f}" size="0.0018 0.0042" material="lego_blue_pin"/>
    <geom type="cylinder" pos="{servo_x - 0.0205:.4f} -0.0102 {crown_z + 0.0045:.4f}" size="0.0018 0.0042" material="lego_blue_pin"/>

    <!-- 2. Rear 1.5:1 gear-train Technic beam + FLUSH OUTER link struts (zero clipping with grey side frames!) -->
    <geom type="mesh" mesh="beam_7" pos="{(N20_X + REAR_X) / 2:.4f} 0.0320 {rear_z:.4f}" material="lego_black"/>
    <!-- Rear angled 8-stud black struts FLUSH ON OUTER FACE (y = +/- 0.0450): rear axle -> grey frame top hole (-0.0387) -->
    <geom type="mesh" mesh="beam_8" pos="-0.0493 {FRAME_Y + 0.008:.4f} {rear_z + 0.0256:.4f}" euler="0 -67.4 0" material="lego_black"/>
    <geom type="mesh" mesh="beam_8" pos="-0.0493 {-FRAME_Y - 0.008:.4f} {rear_z + 0.0256:.4f}" euler="0 -67.4 0" material="lego_black"/>
    <!-- Front vertical 3-stud black link FLUSH ON OUTER FACE (y = +0.0450): N20 axle -> grey frame lower hole (-0.0138) -->
    <geom type="mesh" mesh="beam_3" pos="-0.0138 {FRAME_Y + 0.008:.4f} {rear_z + 0.006:.4f}" euler="0 -90 0" material="lego_black"/>
    <!-- Symmetric right-side 5-stud swingarm & outer vertical 3-stud link -->
    <geom type="mesh" mesh="beam_5" pos="-0.044 {-FRAME_Y + 0.005:.4f} {rear_z:.4f}" material="lego_black"/>
    <geom type="mesh" mesh="beam_3" pos="-0.0303 {-FRAME_Y - 0.008:.4f} {rear_z + 0.006:.4f}" euler="0 -90 0" material="lego_black"/>
    <!-- Blue 3L Technic pins visibly joining outer black beams <-> grey frame <-> inner gear beam -->
    <geom type="cylinder" pos="-0.0387 {FRAME_Y + 0.004:.4f} {rear_z + 0.0512:.4f}" zaxis="0 1 0" size="0.0023 0.0085" material="lego_blue_pin"/>
    <geom type="cylinder" pos="-0.0387 {-FRAME_Y - 0.004:.4f} {rear_z + 0.0512:.4f}" zaxis="0 1 0" size="0.0023 0.0085" material="lego_blue_pin"/>
    <geom type="cylinder" pos="-0.0138 {FRAME_Y + 0.004:.4f} {rear_z + 0.0108:.4f}" zaxis="0 1 0" size="0.0023 0.0085" material="lego_blue_pin"/>
    <geom type="cylinder" pos="-0.0303 {-FRAME_Y - 0.004:.4f} {rear_z + 0.0108:.4f}" zaxis="0 1 0" size="0.0023 0.0085" material="lego_blue_pin"/>
    <geom type="cylinder" pos="-0.0303 {-FRAME_Y - 0.001:.4f} {rear_z:.4f}" zaxis="0 1 0" size="0.0023 0.0110" material="lego_blue_pin"/>
    <!-- Inner double-shear bearing plate + N20 clamp spanning right grey frame -->
    <geom type="box" pos="{(N20_X + IDLER_X) / 2:.4f} 0.0200 {rear_z:.4f}" size="0.0165 0.0018 0.0080" material="lego_dark"/>
    <geom type="box" pos="{N20_X:.4f} -0.007 {rear_z + 0.0075:.4f}" size="0.0065 0.027 0.0024" material="lego_black"/>
    <geom type="box" pos="{N20_X:.4f} -0.007 {rear_z - 0.0075:.4f}" size="0.0065 0.027 0.0024" material="lego_black"/>
    <geom type="box" pos="{N20_X:.4f} -0.014 {rear_z:.4f}" size="0.0064 0.0020 0.0078" material="lego_black"/>"""
        if show_mounts
        else ""
    )

    return f"""
<mujoco model="naked_drivetrain_and_steer">
  <compiler meshdir="{ASSET_DIR}" texturedir="{ASSET_DIR}"/>
  <option timestep="0.002" integrator="implicitfast"/>
  <visual>
    <headlight ambient=".54 .54 .54" diffuse=".66 .66 .66" specular=".38 .38 .38"/>
    <quality shadowsize="4096"/>
    <global offwidth="1280" offheight="960"/>
  </visual>
  <asset>
    <texture name="bench" type="2d" builtin="checker" rgb1=".22 .24 .28" rgb2=".19 .21 .25" width="512" height="512"/>
    <material name="bench_mat" texture="bench" texrepeat="20 20" specular=".1"/>
    <texture name="sky" type="skybox" builtin="gradient" rgb1=".18 .22 .28" rgb2=".06 .08 .10" width="512" height="512"/>
    <texture name="dial_tex" type="2d" file="steer_dial.png"/>
    <material name="dial_mat" texture="dial_tex" specular=".15"/>

    <material name="lego_grey" rgba=".48 .49 .51 1" specular=".35" shininess=".4"/>
    <material name="lego_mid" rgba=".32 .34 .38 1" specular=".35" shininess=".4"/>
    <material name="lego_dark" rgba=".22 .23 .25 1" specular=".3"/>
    <material name="lego_black" rgba=".10 .10 .11 1" specular=".35" shininess=".4"/>
    <material name="lego_blue_pin" rgba=".10 .30 .82 1"/>
    <material name="sg90_blue" rgba=".14 .36 .90 .78" specular=".85" shininess=".8"/>
    <material name="mg90s_metal" rgba=".16 .22 .36 .88" specular=".9" shininess=".85"/>
    <material name="servo_red" rgba=".84 .16 .14 1" specular=".45" shininess=".5"/>
    <material name="servo_orange" rgba=".92 .30 .12 1" specular=".4"/>
    <material name="yellow_pin" rgba=".95 .76 .10 1" specular=".3"/>
    <material name="tan_gear" rgba=".82 .74 .50 1" specular=".3"/>
    <material name="brass" rgba=".86 .70 .24 1" specular=".88" shininess=".85"/>
    <material name="silver" rgba=".78 .80 .82 1" specular=".85" shininess=".8"/>
    <material name="rim_grey" rgba=".74 .75 .77 1" specular=".4"/>
    <material name="tire" rgba=".09 .09 .10 1" specular=".1" shininess=".1"/>
    <material name="wire_orange" rgba=".92 .52 .10 1"/>
    <material name="wire_red" rgba=".82 .14 .14 1"/>
    <material name="wire_brown" rgba=".36 .18 .09 1"/>
    <material name="stand_clear" rgba=".75 .82 .90 .20" specular=".9" shininess=".9"/>

    <mesh name="technic_frame" file="technic_frame.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="beam_8" file="beam_8.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="beam_7" file="beam_7.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="beam_5" file="beam_5.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="beam_3" file="beam_3.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="gear_steer" file="gear_steer.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="gear_servo_red" file="gear_servo_red.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="gear_16t" file="gear_16t.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="gear_20t" file="gear_20t.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="gear_tan" file="gear_tan.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="ribbed_tire" file="ribbed_tire.obj" scale="{MM} {MM} {MM}"/>
    <mesh name="knobby_tire" file="knobby_tire.obj" scale="{MM} {MM} {MM}"/>
  </asset>

  <default>
    <geom contype="0" conaffinity="0"/>
  </default>

  <worldbody>
    <light pos="0.45 0.55 0.85" dir="-.4 -.5 -1" directional="true" castshadow="true"/>
    <light pos="-0.45 -0.35 0.55" dir=".4 .4 -1" directional="true" diffuse=".38 .38 .40"/>

    <geom name="floor" type="plane" size="5 5 .05" material="bench_mat"/>
    <geom type="cylinder" pos="{FRONT_X:.4f} 0 0.0005" size="0.036 0.0005" material="dial_mat"/>
    {mounts_xml}

    <!-- ================================================================ -->
    <!-- 1. FRONT STEERING (NAKED): SG90/MG90S (12T) -> GREY 24T + FORK   -->
    <!-- ================================================================ -->
    <geom name="servo_body" type="box" pos="{servo_x - 0.005:.4f} 0 {crown_z - 0.005:.4f}"
          size="0.0110 0.0061 0.0105" material="sg90_blue"/>
    <geom name="servo_boss" type="cylinder" pos="{servo_x:.4f} 0 {crown_z + 0.006:.4f}"
          size="0.0056 0.0035" material="sg90_blue"/>
    <geom type="box" pos="{servo_x - 0.005:.4f} 0 {crown_z + 0.001:.4f}" size="0.0160 0.0060 0.0012" material="sg90_blue"/>
    <geom type="box" pos="{servo_x - 0.005:.4f} 0.0063 {crown_z - 0.007:.4f}" size="0.0082 0.0003 0.0062" material="lego_black"/>
    <geom type="box" pos="{servo_x - 0.005:.4f} -0.0063 {crown_z - 0.007:.4f}" size="0.0082 0.0003 0.0062" material="lego_black"/>
    <!-- 3-wire SG90 cable -->
    <geom type="capsule" fromto="{servo_x - 0.008:.4f} 0.001 {crown_z - 0.015:.4f} {servo_x - 0.014:.4f} 0.010 0.022" size="0.0010" material="wire_orange"/>
    <geom type="capsule" fromto="{servo_x - 0.008:.4f} 0.000 {crown_z - 0.015:.4f} {servo_x - 0.014:.4f} 0.008 0.022" size="0.0010" material="wire_red"/>
    <geom type="capsule" fromto="{servo_x - 0.008:.4f} -0.001 {crown_z - 0.015:.4f} {servo_x - 0.014:.4f} 0.006 0.022" size="0.0010" material="wire_brown"/>

    <!-- Actuated SG90 shaft + red 12T pinion gear -->
    <body name="servo_pinion" pos="{servo_x:.4f} 0 {gear_z:.4f}">
      <joint name="servo_shaft" type="hinge" axis="0 0 1" range="-68 68" damping="0.001" armature="0.0002"/>
      <geom type="mesh" mesh="gear_servo_red" euler="0 0 15" material="servo_red" mass="0.002"/>
      <geom type="cylinder" pos="0.0045 0 0.0038" size="0.0012 0.0005" material="rim_grey" mass="0.0001"/>
    </body>

    <!-- Driven front steering fork + grey 24T gear + front ribbed wheel (fork crown sits cleanly BELOW H-frame!) -->
    <body name="front_fork" pos="{FRONT_X:.4f} 0 {crown_z:.4f}">
      <joint name="steer_fork" type="hinge" axis="0 0 1" range="-34 34" damping="0.002" armature="0.0004"/>
      <geom type="mesh" mesh="gear_steer" pos="0 0 0.0118" material="lego_grey" mass="0.005"/>
      <!-- Vertical steering shaft passing cleanly through the center hole of the stationary light-grey bearing beam -->
      <geom type="cylinder" pos="0 0 0.006" size="0.0026 0.0085" material="silver" mass="0.001"/>
      <geom type="box" pos="0 0 -0.0008" size="0.0042 {fork_y + 0.0038:.4f} 0.0040" material="lego_grey" mass="0.005"/>
      <geom type="cylinder" pos="0 0 -0.008" size="0.0028 0.005" material="yellow_pin" mass="0.001"/>
      <geom type="box" pos="0 {fork_y:.4f} -0.0035" size="0.0050 0.0050 0.0062" material="lego_black" mass="0.003"/>
      <geom type="box" pos="0 {-fork_y:.4f} -0.0035" size="0.0050 0.0050 0.0062" material="lego_black" mass="0.003"/>
      <geom type="cylinder" pos="0 {fork_y:.4f} -0.014" size="0.0025 0.0085" material="lego_grey" mass="0.002"/>
      <geom type="cylinder" pos="0 {-fork_y:.4f} -0.014" size="0.0025 0.0085" material="lego_grey" mass="0.002"/>
      <geom type="box" pos="0 {fork_y:.4f} {wheel_dz:.4f}" size="0.0056 0.0052 0.0062" material="lego_black" mass="0.003"/>
      <geom type="box" pos="0 {-fork_y:.4f} {wheel_dz:.4f}" size="0.0056 0.0052 0.0062" material="lego_black" mass="0.003"/>
      <geom type="cylinder" pos="0 0 {wheel_dz:.4f}" zaxis="0 1 0" size="0.0025 {fork_y + 0.004:.4f}" material="lego_grey" mass="0.002"/>
      <body name="front_wheel" pos="0 0 {wheel_dz:.4f}">
        <joint name="front_wheel" type="hinge" axis="0 1 0" damping="0.0005" armature="0.0002"/>
        <geom type="mesh" mesh="ribbed_tire" material="tire" mass="0.018"/>
        <geom type="cylinder" size="0.0122 {W_FRONT / 2 - 0.001:.4f}" zaxis="0 1 0" material="rim_grey" mass="0.004"/>
        <geom type="box" size="0.0115 {W_FRONT / 2 + 0.0005:.4f} 0.0022" material="lego_dark" mass="0.0005"/>
        <geom type="box" size="0.0022 {W_FRONT / 2 + 0.0005:.4f} 0.0115" material="lego_dark" mass="0.0005"/>
      </body>
    </body>

    <!-- ================================================================ -->
    <!-- 2. REAR DRIVE (NAKED): N20 MOTOR -> 16T -> 20T -> 24T + WHEEL    -->
    <!-- ================================================================ -->
    <!-- Silver axles spanning cleanly through all 3 meshing gears & outer 8-stud/3-stud Technic links -->
    <geom type="cylinder" pos="{IDLER_X:.4f} 0.029 {rear_z:.4f}" zaxis="0 1 0" size="0.0024 0.010" material="silver"/>
    <geom type="cylinder" pos="{REAR_X:.4f} 0 {rear_z:.4f}" zaxis="0 1 0" size="0.0032 0.050" material="silver"/>

    <!-- Bare N20 micro metal gearmotor (black rear cap + silver body + brass covered gearbox + D-shaft) -->
    <geom type="box" pos="{N20_X:.4f} -0.010 {rear_z:.4f}" size="0.0056 0.0020 0.0048" material="lego_black"/>
    <geom type="box" pos="{N20_X:.4f} -0.001 {rear_z:.4f}" size="0.0060 0.0075 0.0050" material="silver"/>
    <geom type="box" pos="{N20_X:.4f} 0.011 {rear_z:.4f}" size="0.0060 0.0052 0.0050" material="brass"/>
    <geom type="box" pos="{N20_X:.4f} 0.017 {rear_z:.4f}" size="0.0062 0.0010 0.0052" material="silver"/>
    <geom type="cylinder" pos="{N20_X:.4f} 0.033 {rear_z:.4f}" zaxis="0 1 0" size="0.0020 0.016" material="silver"/>
    <!-- N20 red/black power wires -->
    <geom type="capsule" fromto="{N20_X:.4f} -0.012 {rear_z + 0.002:.4f} {N20_X + 0.004:.4f} -0.022 {rear_z - 0.012:.4f}" size="0.0010" material="wire_red"/>
    <geom type="capsule" fromto="{N20_X:.4f} -0.012 {rear_z - 0.002:.4f} {N20_X + 0.001:.4f} -0.022 {rear_z - 0.014:.4f}" size="0.0010" material="lego_black"/>

    <!-- Gear 1 (Actuated): Tan 16T pinion on N20 shaft -->
    <body name="n20_pinion" pos="{N20_X:.4f} {gy:.4f} {rear_z:.4f}">
      <joint name="n20_shaft" type="hinge" axis="0 1 0" damping="0.0004" armature="0.0002"/>
      <geom type="mesh" mesh="gear_16t" material="tan_gear" mass="0.002"/>
      <geom type="cylinder" pos="0.0055 0.0024 0" zaxis="0 1 0" size="0.0014 0.0005" material="servo_red" mass="0.0001"/>
    </body>

    <!-- Gear 2 (Idler): Dark-grey 20T idler gear -->
    <body name="idler_gear" pos="{IDLER_X:.4f} {gy:.4f} {rear_z:.4f}">
      <joint name="idler_shaft" type="hinge" axis="0 1 0" damping="0.0002" armature="0.0002"/>
      <geom type="mesh" mesh="gear_20t" euler="0 9 0" material="lego_mid" mass="0.0025"/>
      <geom type="cylinder" pos="0.0070 0.0024 0" zaxis="0 1 0" size="0.0014 0.0005" material="yellow_pin" mass="0.0001"/>
    </body>

    <!-- Gear 3 + Single Big Knobby Rear Wheel -->
    <body name="rear_wheel" pos="{REAR_X:.4f} 0 {rear_z:.4f}">
      <joint name="rear_wheel" type="hinge" axis="0 1 0" damping="0.0008" armature="0.0004"/>
      <geom type="mesh" mesh="knobby_tire" material="tire" mass="0.080"/>
      <geom type="cylinder" size="0.0225 {W_REAR / 2 - 0.003:.4f}" zaxis="0 1 0" material="rim_grey" mass="0.011"/>
      <geom type="cylinder" size="0.0065 {W_REAR / 2 + 0.001:.4f}" zaxis="0 1 0" material="lego_dark" mass="0.001"/>
      <geom type="box" size="0.020 {W_REAR / 2 - 0.001:.4f} 0.0028" material="lego_dark" mass="0.001"/>
      <geom type="box" size="0.0028 {W_REAR / 2 - 0.001:.4f} 0.020" material="lego_dark" mass="0.001"/>
      <geom type="mesh" mesh="gear_tan" pos="0 {gy:.4f} 0" material="lego_grey" mass="0.003"/>
      <geom type="cylinder" pos="0.0085 {gy + 0.0024:.4f} 0" zaxis="0 1 0" size="0.0015 0.0005" material="sg90_blue" mass="0.0001"/>
    </body>
  </worldbody>

  <!-- Exact physical gear couplings: 12T->24T (2:1 steer) & 16T->20T->24T (1.5:1 rear drive) -->
  <equality>
    <joint name="steer_mesh_2to1" joint1="servo_shaft" joint2="steer_fork"
           polycoef="0 {-STEER_RATIO:.4f} 0 0 0" solref="0.004 1"/>
    <joint name="n20_to_idler" joint1="n20_shaft" joint2="idler_shaft"
           polycoef="0 -1.25 0 0 0" solref="0.004 1"/>
    <joint name="idler_to_rear" joint1="idler_shaft" joint2="rear_wheel"
           polycoef="0 -1.20 0 0 0" solref="0.004 1"/>
  </equality>

  <actuator>
    <motor name="servo_motor" joint="servo_shaft" ctrlrange="-0.30 0.30"/>
    <motor name="n20_motor" joint="n20_shaft" ctrlrange="-0.20 0.20"/>
    <velocity name="front_wheel_match" joint="front_wheel" kv="0.003"/>
  </actuator>
</mujoco>"""


class BenchController:
    def __init__(self, model):
        self.m = model
        self.act_servo = model.actuator("servo_motor").id
        self.act_n20 = model.actuator("n20_motor").id
        self.act_front_w = model.actuator("front_wheel_match").id

        self.q_servo = model.jnt_qposadr[model.joint("servo_shaft").id]
        self.v_servo = model.jnt_dofadr[model.joint("servo_shaft").id]
        self.q_fork = model.jnt_qposadr[model.joint("steer_fork").id]
        self.q_n20 = model.jnt_qposadr[model.joint("n20_shaft").id]
        self.v_n20 = model.jnt_dofadr[model.joint("n20_shaft").id]
        self.q_idler = model.jnt_qposadr[model.joint("idler_shaft").id]
        self.q_rear = model.jnt_qposadr[model.joint("rear_wheel").id]
        self.v_rear = model.jnt_dofadr[model.joint("rear_wheel").id]

        self.servo_type = "SG90"
        self.auto_demo = True
        self.target_fork = 0.0
        self.servo_cmd = 0.0
        self.throttle = 0.0

    def toggle_servo_type(self):
        self.servo_type = "MG90S" if self.servo_type == "SG90" else "SG90"
        mat = self.m.material("mg90s_metal" if self.servo_type == "MG90S" else "sg90_blue").id
        self.m.geom_matid[self.m.geom("servo_body").id] = mat
        self.m.geom_matid[self.m.geom("servo_boss").id] = mat

    def __call__(self, d, dt):
        stall_tau, max_speed = SERVO_SPECS[self.servo_type]
        if self.auto_demo:
            self.target_fork = math.radians(30) * math.sin(1.6 * d.time)
            self.throttle = 0.65 * math.sin(0.75 * d.time)

        # 1. SG90/MG90S front steering servo
        target_servo = float(np.clip(-STEER_RATIO * self.target_fork, -MAX_SERVO_RAD, MAX_SERVO_RAD))
        self.servo_cmd += float(np.clip(target_servo - self.servo_cmd, -max_speed * dt, max_speed * dt))
        err_s = self.servo_cmd - d.qpos[self.q_servo]
        tau_s = 1.6 * err_s - 0.03 * d.qvel[self.v_servo]
        d.ctrl[self.act_servo] = float(np.clip(tau_s, -stall_tau, stall_tau))

        # 2. N20 rear motor -> 16T:20T:24T (1.5:1) -> rear wheel
        w_n20_ref = self.throttle * N20_NOLOAD
        w_n20 = d.qvel[self.v_n20]
        tau_n20 = 0.04 * (w_n20_ref - w_n20)
        tau_n20 = float(np.clip(
            tau_n20,
            -N20_STALL * max(0.0, 1.0 + w_n20 / N20_NOLOAD),
            N20_STALL * max(0.0, 1.0 - w_n20 / N20_NOLOAD),
        ))
        d.ctrl[self.act_n20] = tau_n20
        d.ctrl[self.act_front_w] = d.qvel[self.v_rear] * (R_REAR / R_FRONT)


def load(show_mounts=False):
    model = mujoco.MjModel.from_xml_string(build_xml(show_mounts=show_mounts))
    data = mujoco.MjData(model)
    mujoco.mj_forward(model, data)
    return model, data


def run_headless(show_mounts=False):
    model, data = load(show_mounts=show_mounts)
    ctrl = BenchController(model)
    ctrl.auto_demo = False
    tests = [
        (0.0, 0.0, "idle"),
        (30.0, 0.6, "steer +30 deg & N20 forward 60%"),
        (-30.0, -0.5, "steer -30 deg & N20 reverse 50%"),
        (0.0, 0.0, "center & stop"),
    ]
    max_steer_slip = 0.0
    max_drive_slip = 0.0
    for idx, (deg, thr, label) in enumerate(tests):
        ctrl.target_fork = math.radians(deg)
        ctrl.throttle = thr
        t_end = (idx + 1) * 1.2
        while data.time < t_end:
            ctrl(data, model.opt.timestep)
            mujoco.mj_step(model, data)
            max_steer_slip = max(max_steer_slip, abs(data.qpos[ctrl.q_servo] + STEER_RATIO * data.qpos[ctrl.q_fork]))
            max_drive_slip = max(
                max_drive_slip,
                abs(data.qpos[ctrl.q_n20] + 1.25 * data.qpos[ctrl.q_idler]),
                abs(data.qpos[ctrl.q_idler] + 1.20 * data.qpos[ctrl.q_rear]),
            )
        qf = math.degrees(data.qpos[ctrl.q_fork])
        qs = math.degrees(data.qpos[ctrl.q_servo])
        wr = data.qvel[ctrl.v_rear]
        wn = data.qvel[ctrl.v_n20]
        print(f"{label:35s} | fork={qf:+6.1f}° servo={qs:+6.1f}° | n20_w={wn:+5.1f} rear_w={wr:+5.1f} rad/s")

    assert max_steer_slip < 0.02 and max_drive_slip < 0.02
    print(f"OK: 2:1 steer mesh (slip={math.degrees(max_steer_slip):.2f}°) & 1.5:1 N20 train (slip={math.degrees(max_drive_slip):.2f}°)")


def render_preview(show_mounts=False):
    model, data = load(show_mounts=show_mounts)
    ctrl = BenchController(model)
    ctrl.auto_demo = False
    ctrl.target_fork = math.radians(24)
    ctrl.throttle = 0.6
    for _ in range(450):
        ctrl(data, model.opt.timestep)
        mujoco.mj_step(model, data)

    renderer = mujoco.Renderer(model, height=720, width=960)
    cam = mujoco.MjvCamera()
    cam.type = mujoco.mjtCamera.mjCAMERA_FREE
    cam.lookat[:] = [-0.014, 0.005, 0.052]
    cam.distance = 0.235
    cam.azimuth = -126
    cam.elevation = -20
    renderer.update_scene(data, camera=cam)
    out = ASSET_DIR / "preview_front_steer.png"
    Image.fromarray(renderer.render()).save(out)
    renderer.close()
    print(f"Saved {out}")


KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT = 265, 264, 263, 262


def run_viewer(show_mounts=False):
    import mujoco.viewer

    model, data = load(show_mounts=show_mounts)
    ctrl = BenchController(model)

    def on_key(key):
        if key in (ord("A"), ord("a")):
            ctrl.auto_demo = not ctrl.auto_demo
            print(f"Auto-demo: {'ON' if ctrl.auto_demo else 'OFF (Manual)'}", flush=True)
        elif key == KEY_UP:
            ctrl.auto_demo = False
            ctrl.throttle = min(ctrl.throttle + 0.25, 1.0)
            print(f"N20 throttle={ctrl.throttle:+.0%}  fork={math.degrees(ctrl.target_fork):+.0f}°", flush=True)
        elif key == KEY_DOWN:
            ctrl.auto_demo = False
            ctrl.throttle = max(ctrl.throttle - 0.25, -1.0)
            print(f"N20 throttle={ctrl.throttle:+.0%}  fork={math.degrees(ctrl.target_fork):+.0f}°", flush=True)
        elif key == KEY_LEFT:
            ctrl.auto_demo = False
            ctrl.target_fork = min(ctrl.target_fork + math.radians(6), MAX_FORK_RAD)
            print(f"fork={math.degrees(ctrl.target_fork):+.0f}°  servo={-STEER_RATIO * math.degrees(ctrl.target_fork):+.0f}°", flush=True)
        elif key == KEY_RIGHT:
            ctrl.auto_demo = False
            ctrl.target_fork = max(ctrl.target_fork - math.radians(6), -MAX_FORK_RAD)
            print(f"fork={math.degrees(ctrl.target_fork):+.0f}°  servo={-STEER_RATIO * math.degrees(ctrl.target_fork):+.0f}°", flush=True)
        elif key in (ord("C"), ord("c")):
            ctrl.auto_demo = False
            ctrl.target_fork = 0.0
            ctrl.throttle = 0.0
            print("center & stop", flush=True)
        elif key in (ord("M"), ord("m")):
            ctrl.toggle_servo_type()
            stall, spd = SERVO_SPECS[ctrl.servo_type]
            print(f"Servo: {ctrl.servo_type} (stall={stall:.2f} N·m, speed={spd:.1f} rad/s)", flush=True)

    with mujoco.viewer.launch_passive(model, data, key_callback=on_key) as viewer:
        viewer.cam.type = mujoco.mjtCamera.mjCAMERA_FREE
        viewer.cam.lookat[:] = [-0.014, 0.005, 0.052]
        viewer.cam.distance = 0.235
        viewer.cam.elevation = -20
        viewer.cam.azimuth = -126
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
    p = argparse.ArgumentParser(description="Naked open-air SG90 + N20 drivetrain & steering simulation")
    p.add_argument("--mounts", action="store_true", help="Show LEGO Technic mounting brackets & side rails")
    p.add_argument("--headless", action="store_true", help="Verify all gear constraints headless")
    p.add_argument("--render", action="store_true", help="Render preview PNG")
    args = p.parse_args()
    if args.render:
        render_preview(show_mounts=args.mounts)
    elif args.headless:
        run_headless(show_mounts=args.mounts)
    else:
        run_viewer(show_mounts=args.mounts)
