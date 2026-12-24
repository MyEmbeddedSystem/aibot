import * as THREE from 'three';
import { PARTS_BY_ID } from './parts.js';

function hexToRgba(hex, alpha = 1) {
  const c = new THREE.Color(hex || '#9aa3ae');
  return `${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)} ${alpha}`;
}

// Convert Three.js (X, Y_up, Z) in mm -> MuJoCo (X, -Z, Y_up) in meters
function toMjPos(pos) {
  return `${(pos[0] / 1000).toFixed(4)} ${(-pos[2] / 1000).toFixed(4)} ${(pos[1] / 1000).toFixed(4)}`;
}

const BASIS_THREE_TO_MJ = new THREE.Matrix4().set(
  1, 0, 0, 0,
  0, 0, -1, 0,
  0, 1, 0, 0,
  0, 0, 0, 1
);
const BASIS_MJ_TO_THREE = BASIS_THREE_TO_MJ.clone().transpose();
const CYL_Z_TO_X = new THREE.Matrix4().makeRotationY(Math.PI / 2);

function toMjQuat(rotDeg, alignCylToX = false) {
  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(rotDeg[0]),
    THREE.MathUtils.degToRad(rotDeg[1]),
    THREE.MathUtils.degToRad(rotDeg[2]),
    'XYZ'
  );
  const mThree = new THREE.Matrix4().makeRotationFromEuler(euler);
  const mMj = new THREE.Matrix4()
    .multiplyMatrices(BASIS_THREE_TO_MJ, mThree)
    .multiply(BASIS_MJ_TO_THREE);
  if (alignCylToX) {
    mMj.multiply(CYL_Z_TO_X);
  }
  const q = new THREE.Quaternion().setFromRotationMatrix(mMj);
  return `${q.w.toFixed(5)} ${q.x.toFixed(5)} ${q.y.toFixed(5)} ${q.z.toFixed(5)}`;
}

export function exportToMuJoCoXML(items, meshMap) {
  const chassisGeoms = [];
  const wheelBodies = [];
  const actuators = [];
  const excludes = [];

  for (const item of items) {
    if (item.hidden) continue;
    const def = PARTS_BY_ID[item.partId];
    if (!def) continue;
    if (!meshMap.get(item.id)) continue;

    const clone = def.build(def.colorable ? item.color : def.defaultColor);
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    box.getSize(size);

    const sx = Math.max(0.002, size.x / 2000);
    const sy = Math.max(0.002, size.z / 2000);
    const sz = Math.max(0.002, size.y / 2000);
    const rgba = hexToRgba(def.colorable ? item.color : def.defaultColor);
    const pos = toMjPos(item.pos);

    if (def.category === 'wheels' && item.partId !== 'caster_ball') {
      const radius = Math.max(sy, sz);
      const halfW = sx;
      const bodyName = `wheel_${item.id}`;
      const jointName = `j_${bodyName}`;
      const quat = toMjQuat(item.rot, false);
      const isCenterSupportWheel = Math.abs(item.pos[0]) < 8;
      if (isCenterSupportWheel) {
        // Passive low-side-friction support wheel on fixed rear swing-arm (rolls freely, glides cleanly on turns)
        wheelBodies.push(`      <body name="${bodyName}" pos="${pos}" quat="${quat}">
        <joint name="${jointName}" type="hinge" axis="1 0 0" damping="0.0008"/>
        <geom type="cylinder" size="${radius.toFixed(4)} ${halfW.toFixed(4)}" euler="0 90 0" rgba="0.24 0.27 0.33 1" mass="0.018" friction="0.12 0.002 0.0001"/>
      </body>`);
        excludes.push(`    <exclude body1="robot_assembly" body2="${bodyName}"/>`);
      } else {
        wheelBodies.push(`      <body name="${bodyName}" pos="${pos}" quat="${quat}">
        <joint name="${jointName}" type="hinge" axis="1 0 0" damping="0.002"/>
        <geom type="cylinder" size="${radius.toFixed(4)} ${halfW.toFixed(4)}" euler="0 90 0" rgba="0.18 0.21 0.26 1" mass="0.035" friction="1.1 0.005 0.0002"/>
      </body>`);
        excludes.push(`    <exclude body1="robot_assembly" body2="${bodyName}"/>`);
        actuators.push(`    <velocity name="drive_${bodyName}" joint="${jointName}" kv="0.02" forcerange="-0.3 0.3"/>`);
      }
    } else if (item.partId === 'caster_ball') {
      chassisGeoms.push(
        `      <geom name="part_${item.id}_caster_ball" type="sphere" pos="${(item.pos[0] / 1000).toFixed(4)} ${(-item.pos[2] / 1000).toFixed(4)} ${((item.pos[1] - 2.2) / 1000).toFixed(4)}" size="0.0068" rgba="0.86 0.89 0.92 1" mass="0.012" friction="0.02 0.001 0.0001"/>`
      );
    } else if (def.category === 'gears' && item.partId !== 'gear_rack_7') {
      const radius = Math.max(sy, sz);
      const halfW = sx;
      const quat = toMjQuat(item.rot, true);
      chassisGeoms.push(
        `      <geom name="part_${item.id}_${item.partId}" type="cylinder" pos="${pos}" quat="${quat}" size="${radius.toFixed(4)} ${halfW.toFixed(4)}" rgba="${rgba}" mass="0.008"/>`
      );
    } else {
      const mass = def.category === 'electronics' ? '0.025' : '0.006';
      const quat = toMjQuat(item.rot, false);
      chassisGeoms.push(
        `      <geom name="part_${item.id}_${item.partId}" type="box" pos="${pos}" quat="${quat}" size="${sx.toFixed(4)} ${sy.toFixed(4)} ${sz.toFixed(4)}" rgba="${rgba}" mass="${mass}"/>`
      );
    }
  }

  return `<mujoco model="technic_studio_export">
  <compiler angle="degree" coordinate="local"/>
  <option timestep="0.002" gravity="0 0 -9.81"/>

  <visual>
    <headlight ambient="0.45 0.45 0.45" diffuse="0.75 0.75 0.75"/>
  </visual>

  <asset>
    <texture name="grid_tex" type="2d" builtin="checker" rgb1="0.88 0.90 0.93" rgb2="0.78 0.82 0.87" width="256" height="256"/>
    <material name="grid_mat" texture="grid_tex" texrepeat="12 12" reflectance="0.15"/>
  </asset>

  <worldbody>
    <light pos="0.4 -0.4 1.2" dir="-0.2 0.2 -1" directional="true"/>
    <geom name="floor" type="plane" size="2 2 0.05" material="grid_mat"/>

    <body name="robot_assembly" pos="0 0 0.005">
      <freejoint name="root"/>
${chassisGeoms.join('\n')}
${wheelBodies.join('\n')}
    </body>
  </worldbody>

  <contact>
${excludes.join('\n')}
  </contact>

  <actuator>
${actuators.join('\n')}
  </actuator>
</mujoco>
`;
}
