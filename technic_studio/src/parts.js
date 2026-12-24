import * as THREE from 'three';

export const STUD = 8; // 1 LEGO Technic stud = 8.0 mm

export const LEGO_COLORS = [
  { id: 'lbg', name: 'Xám nhạt', hex: '#a8afb8' },
  { id: 'dbg', name: 'Xám đậm', hex: '#4f5661' },
  { id: 'blk', name: 'Đen', hex: '#343a46' },
  { id: 'red', name: 'Đỏ', hex: '#d12c2c' },
  { id: 'blu', name: 'Xanh dương', hex: '#1c63c9' },
  { id: 'yel', name: 'Vàng', hex: '#f2c12e' },
  { id: 'tan', name: 'Kem (Tan)', hex: '#d9c598' },
  { id: 'org', name: 'Cam', hex: '#eb6b1c' },
  { id: 'grn', name: 'Xanh lá', hex: '#288f4c' },
  { id: 'wht', name: 'Trắng', hex: '#eef1f5' },
  { id: 'cyn', name: 'Xanh ngọc', hex: '#18a8b8' },
];

export const CATEGORIES = [
  { id: 'beams', label: 'Thanh & Khung' },
  { id: 'axles', label: 'Trục & Chốt' },
  { id: 'gears', label: 'Bánh răng' },
  { id: 'wheels', label: 'Bánh xe' },
  { id: 'electronics', label: 'Điện tử DIY' },
];

// Shared geometry cache so repeated beams/gears/axles/bushes share 1 GPU VBO!
const geoCache = new Map();
function cachedGeo(key, factory) {
  let g = geoCache.get(key);
  if (!g) {
    g = factory();
    geoCache.set(key, g);
  }
  return g;
}

// Shared material helpers
function plasticMat(hex, roughness = 0.36, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex),
    roughness,
    metalness,
  });
}

function metalMat(hex, roughness = 0.28, metalness = 0.78) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex),
    roughness,
    metalness,
  });
}

// Lighter charcoal rubber so tread details pop cleanly on all backgrounds
function rubberMat(hex = '#3a414f') {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex),
    roughness: 0.72,
    metalness: 0.08,
  });
}

// ==================== BEAMS, FRAMES, PANELS, BRICKS ====================

function buildStraightBeam(lengthStuds, colorHex, thickness = 7.8, width = 7.8) {
  const group = new THREE.Group();
  const geo = cachedGeo(`beam:${lengthStuds}:${thickness}:${width}`, () => {
    const r = width / 2;
    const span = (lengthStuds - 1) * STUD;
    const halfSpan = span / 2;

    const shape = new THREE.Shape();
    if (lengthStuds === 1) {
      shape.absarc(0, 0, r, 0, Math.PI * 2, false);
    } else {
      shape.absarc(-halfSpan, 0, r, Math.PI / 2, (Math.PI * 3) / 2, false);
      shape.absarc(halfSpan, 0, r, -Math.PI / 2, Math.PI / 2, false);
      shape.closePath();
    }

    for (let i = 0; i < lengthStuds; i++) {
      const cx = -halfSpan + i * STUD;
      const hole = new THREE.Path();
      hole.absarc(cx, 0, 2.4, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }

    const g = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelSegments: 1,
      steps: 1,
      bevelSize: 0.25,
      bevelThickness: 0.25,
      curveSegments: 12,
    });
    g.translate(0, 0, -thickness / 2);
    g.rotateX(Math.PI / 2);
    return g;
  });

  const mesh = new THREE.Mesh(geo, plasticMat(colorHex));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

function buildLBeam(armXStuds, armZStuds, colorHex, thickness = 7.8) {
  const group = new THREE.Group();
  const r = 3.9;
  const maxX = (armXStuds - 1) * STUD;
  const maxZ = (armZStuds - 1) * STUD;

  const shape = new THREE.Shape();
  shape.moveTo(-r, maxZ);
  shape.absarc(0, maxZ, r, Math.PI, 0, true);
  shape.lineTo(r, r);
  shape.lineTo(maxX, r);
  shape.absarc(maxX, 0, r, Math.PI / 2, -Math.PI / 2, true);
  shape.lineTo(0, -r);
  shape.absarc(0, 0, r, -Math.PI / 2, Math.PI, true);
  shape.closePath();

  const addHole = (x, y) => {
    const h = new THREE.Path();
    h.absarc(x, y, 2.4, 0, Math.PI * 2, true);
    shape.holes.push(h);
  };
  addHole(0, 0);
  for (let i = 1; i < armXStuds; i++) addHole(i * STUD, 0);
  for (let j = 1; j < armZStuds; j++) addHole(0, j * STUD);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.22,
    bevelThickness: 0.22,
    curveSegments: 16,
  });
  geo.translate(0, 0, -thickness / 2);
  geo.rotateX(Math.PI / 2);

  const mesh = new THREE.Mesh(geo, plasticMat(colorHex));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

// Bent Liftarm (e.g. 1x7 45° or 1x9 53°) built cleanly from 2 angled beam arms joined at knee hole (0,0)
function buildBentBeam(armAStuds, armBStuds, angleDeg, colorHex) {
  const group = new THREE.Group();
  const mat = plasticMat(colorHex);
  const rad = (angleDeg * Math.PI) / 180;

  // Arm A along -X from 0 to -(armAStuds-1)*8
  const armA = buildStraightBeam(armAStuds, colorHex);
  armA.position.x = -((armAStuds - 1) * STUD) / 2;
  group.add(armA);

  // Arm B angled at angleDeg from +X toward +Z
  const armB = buildStraightBeam(armBStuds, colorHex);
  const halfB = ((armBStuds - 1) * STUD) / 2;
  const pivot = new THREE.Group();
  pivot.rotation.y = -rad;
  armB.position.x = halfB;
  pivot.add(armB);
  group.add(pivot);

  // Clean collar cylinder at knee so transition looks solid
  const knee = new THREE.Mesh(new THREE.CylinderGeometry(3.85, 3.85, 7.8, 18), mat);
  knee.castShadow = true;
  group.add(knee);
  return group;
}

function buildTBeam(colorHex, thickness = 7.8) {
  const group = new THREE.Group();
  const r = 3.9;
  const shape = new THREE.Shape();
  shape.absarc(-STUD, 0, r, Math.PI / 2, (Math.PI * 3) / 2, false);
  shape.lineTo(STUD, -r);
  shape.absarc(STUD, 0, r, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(r, r);
  shape.lineTo(r, 2 * STUD);
  shape.absarc(0, 2 * STUD, r, 0, Math.PI, false);
  shape.lineTo(-r, r);
  shape.closePath();

  const coords = [
    [-STUD, 0],
    [0, 0],
    [STUD, 0],
    [0, STUD],
    [0, 2 * STUD],
  ];
  for (const [x, y] of coords) {
    const h = new THREE.Path();
    h.absarc(x, y, 2.4, 0, Math.PI * 2, true);
    shape.holes.push(h);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.22,
    bevelThickness: 0.22,
    curveSegments: 16,
  });
  geo.translate(0, 0, -thickness / 2);
  geo.rotateX(Math.PI / 2);

  const mesh = new THREE.Mesh(geo, plasticMat(colorHex));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

// H-Frame 3x5 (5 studs along X, 3 studs along Z)
function buildHFrame(colorHex) {
  const group = new THREE.Group();
  const b1 = buildStraightBeam(5, colorHex);
  b1.position.z = -STUD;
  const b2 = buildStraightBeam(5, colorHex);
  b2.position.z = STUD;
  const cross = buildStraightBeam(3, colorHex);
  cross.rotation.y = Math.PI / 2;
  group.add(b1, b2, cross);
  return group;
}

function buildFrame(studsX, studsZ, colorHex, thickness = 7.8) {
  const group = new THREE.Group();
  const geo = cachedGeo(`frame:${studsX}:${studsZ}:${thickness}`, () => {
    const halfX = ((studsX - 1) * STUD) / 2 + 3.9;
    const halfZ = ((studsZ - 1) * STUD) / 2 + 3.9;
    const innerX = halfX - 7.8;
    const innerZ = halfZ - 7.8;
    const cr = 2.6;

    const shape = new THREE.Shape();
    shape.moveTo(-halfX + cr, -halfZ);
    shape.lineTo(halfX - cr, -halfZ);
    shape.quadraticCurveTo(halfX, -halfZ, halfX, -halfZ + cr);
    shape.lineTo(halfX, halfZ - cr);
    shape.quadraticCurveTo(halfX, halfZ, halfX - cr, halfZ);
    shape.lineTo(-halfX + cr, halfZ);
    shape.quadraticCurveTo(-halfX, halfZ, -halfX, halfZ - cr);
    shape.lineTo(-halfX, -halfZ + cr);
    shape.quadraticCurveTo(-halfX, -halfZ, -halfX + cr, -halfZ);

    const cutout = new THREE.Path();
    cutout.moveTo(-innerX, -innerZ);
    cutout.lineTo(-innerX, innerZ);
    cutout.lineTo(innerX, innerZ);
    cutout.lineTo(innerX, -innerZ);
    cutout.closePath();
    shape.holes.push(cutout);

    const startX = -((studsX - 1) * STUD) / 2;
    const startZ = -((studsZ - 1) * STUD) / 2;
    for (let ix = 0; ix < studsX; ix++) {
      for (let iz = 0; iz < studsZ; iz++) {
        if (ix === 0 || ix === studsX - 1 || iz === 0 || iz === studsZ - 1) {
          const h = new THREE.Path();
          h.absarc(startX + ix * STUD, startZ + iz * STUD, 2.4, 0, Math.PI * 2, true);
          shape.holes.push(h);
        }
      }
    }

    const g = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelSegments: 1,
      steps: 1,
      bevelSize: 0.22,
      bevelThickness: 0.22,
      curveSegments: 12,
    });
    g.translate(0, 0, -thickness / 2);
    g.rotateX(Math.PI / 2);
    return g;
  });

  const mesh = new THREE.Mesh(geo, plasticMat(colorHex));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

// Technic Side Panel (3x5 or 3x7 flat fairing with mounting holes along bottom edge)
function buildPanel(studsX, studsZ, colorHex) {
  const group = new THREE.Group();
  const w = studsX * STUD - 0.4;
  const h = studsZ * STUD - 0.4;
  const mat = plasticMat(colorHex, 0.26, 0.08);

  const plate = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, h), mat);
  plate.castShadow = true;
  plate.receiveShadow = true;
  group.add(plate);

  // Subtle chamfered trim ridge
  const trim = new THREE.Mesh(new THREE.BoxGeometry(w - 4, 1.0, h - 4), mat);
  trim.position.y = 1.4;
  group.add(trim);

  // Mounting pin flange along -Z edge
  const flange = buildStraightBeam(studsX, colorHex, 7.6, 7.6);
  flange.position.set(0, 0, -h / 2 + 3.8);
  group.add(flange);

  return group;
}

// Classic Technic Brick (with LEGO studs on top + Technic side pin holes along Z!)
function buildTechnicBrick(studsX, colorHex) {
  const group = new THREE.Group();
  const len = studsX * STUD - 0.2;
  const h = 9.6; // Standard LEGO brick height = 9.6 mm
  const w = 7.8;
  const mat = plasticMat(colorHex);

  const shape = new THREE.Shape();
  shape.moveTo(-len / 2, -h / 2);
  shape.lineTo(len / 2, -h / 2);
  shape.lineTo(len / 2, h / 2);
  shape.lineTo(-len / 2, h / 2);
  shape.closePath();

  // Side Technic holes between studs
  for (let i = 0; i < studsX - 1; i++) {
    const cx = -((studsX - 2) * STUD) / 2 + i * STUD;
    const hole = new THREE.Path();
    hole.absarc(cx, 0.8, 2.4, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: w,
    bevelEnabled: true,
    bevelSize: 0.15,
    bevelThickness: 0.15,
    bevelSegments: 1,
    curveSegments: 14,
  });
  geo.translate(0, 0, -w / 2);

  const body = new THREE.Mesh(geo, mat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Top cylindrical studs (Ø4.8 mm × 1.8 mm tall)
  const studGeo = new THREE.CylinderGeometry(2.4, 2.4, 1.8, 16);
  for (let i = 0; i < studsX; i++) {
    const sx = -((studsX - 1) * STUD) / 2 + i * STUD;
    const st = new THREE.Mesh(studGeo, mat);
    st.position.set(sx, h / 2 + 0.9, 0);
    st.castShadow = true;
    group.add(st);
  }
  return group;
}

// ==================== AXLES, PINS, JOINTS, SHOCK ====================

function buildCrossAxle(lengthStuds, colorHex) {
  const group = new THREE.Group();
  const len = lengthStuds * STUD - 0.4;
  const mat = plasticMat(colorHex, 0.34, 0.08);
  const hGeo = cachedGeo(`axleH:${lengthStuds}`, () => new THREE.BoxGeometry(len, 1.75, 4.75));
  const vGeo = cachedGeo(`axleV:${lengthStuds}`, () => new THREE.BoxGeometry(len, 4.75, 1.75));
  const hBar = new THREE.Mesh(hGeo, mat);
  const vBar = new THREE.Mesh(vGeo, mat);
  hBar.castShadow = vBar.castShadow = true;
  hBar.receiveShadow = vBar.receiveShadow = true;
  group.add(hBar, vBar);
  return group;
}

function buildPin(lengthStuds, colorHex, mode = 'normal') {
  const group = new THREE.Group();
  const mat = plasticMat(colorHex, 0.34);
  const darkInner = plasticMat('#14171d', 0.9);

  if (mode === 'stop3l') {
    // Real LEGO 32054 (Pin 3L with Stop Bush):
    // 2L inserted pin section centered at local y ∈ [-7.8, +7.8] (drop-in through 2 beams)
    // 1L protruding stop-bush pull handle at local y ∈ [-15.8, -8.0] (sticks 8 mm outside for easy gripping)
    const pin2L = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 15.6, 20), mat);
    pin2L.position.y = 0;
    pin2L.castShadow = true;
    const stopFlange = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 1.2, 20), mat);
    stopFlange.position.y = -8.2;
    stopFlange.castShadow = true;
    const stopHead = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 7.6, 20), mat);
    stopHead.position.y = -11.8;
    stopHead.castShadow = true;
    const pullRim = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 1.4, 20), mat);
    pullRim.position.y = -15.1;
    pullRim.castShadow = true;
    const topBore = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.6, 14), darkInner);
    topBore.position.y = 7.7;
    const botBore = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.6, 14), darkInner);
    botBore.position.y = -15.7;
    group.add(pin2L, stopFlange, stopHead, pullRim, topBore, botBore);
    return group;
  }

  // Center collar flange
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(2.95, 2.95, 1.0, 20), mat);
  collar.castShadow = true;
  group.add(collar);

  const topLen = lengthStuds === 3 ? 15.6 : 7.6;
  const botLen = 7.6;

  // Bottom cylindrical pin (1L = 7.6 mm)
  const botCyl = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, botLen, 20), mat);
  botCyl.position.y = -botLen / 2;
  botCyl.castShadow = true;
  const botBore = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.6, 14), darkInner);
  botBore.position.y = -botLen + 0.1;
  group.add(botCyl, botBore);

  if (mode === 'axle') {
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(4.6, topLen, 1.7), mat);
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(1.7, topLen, 4.6), mat);
    r1.position.y = r2.position.y = topLen / 2;
    r1.castShadow = r2.castShadow = true;
    group.add(r1, r2);
  } else {
    const topCyl = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, topLen, 20), mat);
    topCyl.position.y = topLen / 2;
    topCyl.castShadow = true;
    const topBore = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.6, 14), darkInner);
    topBore.position.y = topLen - 0.1;
    group.add(topCyl, topBore);
  }

  if (lengthStuds === 3) group.position.y = -4;
  const wrapper = new THREE.Group();
  wrapper.add(group);
  return wrapper;
}

function buildBush(isHalf, colorHex) {
  const group = new THREE.Group();
  const geo = cachedGeo(`bush:${isHalf ? 'half' : 'full'}`, () => {
    const len = isHalf ? 3.8 : 7.6;
    const outerR = isHalf ? 3.8 : 3.9;
    const shape = new THREE.Shape();
    shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, 2.3, 0, Math.PI * 2, true);
    shape.holes.push(hole);

    const g = new THREE.ExtrudeGeometry(shape, {
      depth: len,
      bevelEnabled: true,
      bevelSegments: 1,
      steps: 1,
      bevelSize: 0.2,
      bevelThickness: 0.2,
      curveSegments: 14,
    });
    g.translate(0, 0, -len / 2);
    g.rotateY(Math.PI / 2);
    return g;
  });

  const mesh = new THREE.Mesh(geo, plasticMat(colorHex));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

function buildPerpConnector(colorHex) {
  const group = new THREE.Group();
  const mat = plasticMat(colorHex);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 15.6, 18), mat);
  barrel.rotation.z = Math.PI / 2;
  barrel.castShadow = true;

  const lug = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.9, 7.6, 18), mat);
  lug.position.set(0, 0, STUD);
  lug.castShadow = true;

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(7.2, 6.2, STUD), mat);
  bridge.position.set(0, 0, STUD / 2);
  bridge.castShadow = true;

  const bore = new THREE.Mesh(
    new THREE.CylinderGeometry(2.35, 2.35, 7.9, 14),
    plasticMat('#15171c', 0.9)
  );
  bore.position.set(0, 0, STUD);

  group.add(barrel, lug, bridge, bore);
  return group;
}

function buildDoubleConnector(colorHex) {
  const group = new THREE.Group();
  const mat = plasticMat(colorHex);
  const c1 = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.9, 7.8, 18), mat);
  c1.position.x = -4;
  const c2 = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.9, 7.8, 18), mat);
  c2.position.x = 4;
  const mid = new THREE.Mesh(new THREE.BoxGeometry(8, 7.8, 7.6), mat);
  c1.castShadow = c2.castShadow = mid.castShadow = true;

  const h1 = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 8.1, 14), plasticMat('#15171c', 0.9));
  h1.position.x = -4;
  const h2 = h1.clone();
  h2.position.x = 4;

  group.add(c1, c2, mid, h1, h2);
  return group;
}

// Axle Joiner 2L (16 mm grooved sleeve joining 2 cross-axles end-to-end along X)
function buildAxleJoiner(colorHex) {
  const group = new THREE.Group();
  const mat = plasticMat(colorHex);
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 15.6, 18), mat);
  sleeve.rotation.z = Math.PI / 2;
  sleeve.castShadow = true;
  const groove = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 2.0, 16), plasticMat('#1c2028'));
  groove.rotation.z = Math.PI / 2;
  group.add(sleeve, groove);
  return group;
}

// Universal Joint 3L (24 mm along X)
function buildUniversalJoint(colorHex) {
  const group = new THREE.Group();
  const mat = plasticMat(colorHex);
  const y1 = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.7, 7.6, 16), mat);
  y1.rotation.z = Math.PI / 2;
  y1.position.x = -8;
  const y2 = y1.clone();
  y2.position.x = 8;
  const yoke1 = new THREE.Mesh(new THREE.BoxGeometry(8, 7.0, 2.6), mat);
  yoke1.position.x = -3;
  const yoke2 = new THREE.Mesh(new THREE.BoxGeometry(8, 2.6, 7.0), mat);
  yoke2.position.x = 3;
  const spider = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.4, 4.4), plasticMat('#4f5661'));
  y1.castShadow = y2.castShadow = spider.castShadow = true;
  group.add(y1, y2, yoke1, yoke2, spider);
  return group;
}

// Shock Absorber 6.5L (52 mm tall along Y, spring + piston + eyelets)
function buildShockAbsorber(springColor) {
  const group = new THREE.Group();
  const dark = plasticMat('#252932');
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 44, 14), metalMat('#cfd6df'));
  const upperBody = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 20, 16), dark);
  upperBody.position.y = 10;

  // Top & bottom mounting eyelets
  const eyeTop = new THREE.Mesh(new THREE.TorusGeometry(3.2, 1.3, 10, 18), dark);
  eyeTop.position.y = 23;
  const eyeBot = eyeTop.clone();
  eyeBot.position.y = -23;

  // Helical coil spring rings
  const sMat = metalMat(springColor, 0.25, 0.72);
  for (let i = -4; i <= 4; i++) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(5.2, 1.05, 8, 20), sMat);
    coil.rotation.x = Math.PI / 2 + 0.12;
    coil.position.y = i * 3.8;
    coil.castShadow = true;
    group.add(coil);
  }

  group.add(shaft, upperBody, eyeTop, eyeBot);
  return group;
}

// ==================== GEARS, BEVELS, RACK, DIFFERENTIAL ====================

function buildGear(teeth, colorHex) {
  const group = new THREE.Group();
  const pitchR = teeth * 0.5;
  const dedendum = Math.min(1.15, pitchR * 0.28);
  const rootR = Math.max(2.9, pitchR - dedendum);
  const thickness = teeth <= 8 ? 7.6 : 5.4;

  const geo = cachedGeo(`gear:${teeth}`, () => {
    const addendum = Math.min(0.95, pitchR * 0.24);
    const outerR = pitchR + addendum;
    const shape = new THREE.Shape();
    const step = (Math.PI * 2) / teeth;

    for (let i = 0; i < teeth; i++) {
      const a0 = i * step;
      const a1 = a0 + step * 0.22;
      const a2 = a0 + step * 0.34;
      const a3 = a0 + step * 0.66;
      const a4 = a0 + step * 0.78;

      const p0x = Math.cos(a0) * rootR;
      const p0y = Math.sin(a0) * rootR;
      if (i === 0) shape.moveTo(p0x, p0y);
      else shape.lineTo(p0x, p0y);

      shape.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
      shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
      shape.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
      shape.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
    }
    shape.closePath();

    const centerHole = new THREE.Path();
    centerHole.absarc(0, 0, 2.35, 0, Math.PI * 2, true);
    shape.holes.push(centerHole);

    if (teeth >= 24) {
      const holeRingR = teeth >= 36 ? 11.5 : 7.0;
      const count = teeth >= 36 ? 6 : 4;
      for (let k = 0; k < count; k++) {
        const ang = (k / count) * Math.PI * 2 + Math.PI / 4;
        const h = new THREE.Path();
        h.absarc(Math.cos(ang) * holeRingR, Math.sin(ang) * holeRingR, 2.35, 0, Math.PI * 2, true);
        shape.holes.push(h);
      }
    }

    const g = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelSegments: 1,
      steps: 1,
      bevelSize: 0.16,
      bevelThickness: 0.16,
      curveSegments: 10,
    });
    g.translate(0, 0, -thickness / 2);
    g.rotateY(Math.PI / 2);
    return g;
  });

  const mesh = new THREE.Mesh(geo, plasticMat(colorHex, 0.34, 0.06));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  const dotGeo = cachedGeo(`gearDot:${thickness}`, () => new THREE.CylinderGeometry(1.1, 1.1, thickness + 0.5, 10));
  const dot = new THREE.Mesh(dotGeo, plasticMat('#ffffff', 0.3));
  dot.rotation.z = Math.PI / 2;
  dot.position.set(0, Math.max(3.2, rootR * 0.62), 0);
  group.add(dot);

  return group;
}

// Bevel Gear (12T or 20T conical 90° drive gear, axle along X)
function buildBevelGear(teeth, colorHex) {
  const group = new THREE.Group();
  const pitchR = teeth * 0.5;
  const mat = plasticMat(colorHex, 0.32, 0.08);

  const cone = new THREE.Mesh(
    new THREE.CylinderGeometry(pitchR * 0.68, pitchR + 0.5, 5.2, teeth),
    mat
  );
  cone.rotation.z = -Math.PI / 2;
  cone.castShadow = true;
  group.add(cone);

  // Conical bevel teeth around circumference
  const toothGeo = new THREE.BoxGeometry(4.4, 1.4, 1.5);
  for (let i = 0; i < teeth; i++) {
    const ang = (i / teeth) * Math.PI * 2;
    const t = new THREE.Mesh(toothGeo, mat);
    t.position.set(0.3, Math.cos(ang) * (pitchR * 0.92), Math.sin(ang) * (pitchR * 0.92));
    t.rotation.x = ang;
    t.rotation.z = 0.38;
    t.castShadow = true;
    group.add(t);
  }

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 7.2, 16), mat);
  hub.rotation.z = Math.PI / 2;
  group.add(hub);
  return group;
}

// Gear Rack 1x7 (56 mm long along X, teeth pointing +Y)
function buildGearRack(studsX, colorHex) {
  const group = new THREE.Group();
  const len = studsX * STUD;
  const mat = plasticMat(colorHex);
  const base = new THREE.Mesh(new THREE.BoxGeometry(len, 3.2, 7.8), mat);
  base.position.y = -1.6;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const toothCount = Math.floor(len / 3.14);
  const tGeo = new THREE.BoxGeometry(1.5, 2.2, 7.4);
  for (let i = 0; i < toothCount; i++) {
    const tx = -len / 2 + 1.6 + i * 3.14;
    const t = new THREE.Mesh(tGeo, mat);
    t.position.set(tx, 1.0, 0);
    t.castShadow = true;
    group.add(t);
  }
  return group;
}

// Differential 28T Housing (3L wide along X with outer 28T ring + 3 inner bevel spider gears)
function buildDifferential(colorHex) {
  const group = new THREE.Group();
  const mat = plasticMat(colorHex, 0.35);

  // Outer 28T bevel ring on -X side
  const ring = buildGear(28, colorHex);
  ring.position.x = -8;
  group.add(ring);

  // Cage pillars
  const endCap = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 11.5, 3.6, 22), mat);
  endCap.rotation.z = Math.PI / 2;
  endCap.position.x = 8;
  endCap.castShadow = true;
  group.add(endCap);

  for (const ang of [0, Math.PI]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(16, 3.4, 5.0), mat);
    strut.position.set(0, Math.cos(ang) * 9.5, Math.sin(ang) * 9.5);
    strut.castShadow = true;
    group.add(strut);
  }

  // 3 Inner tan bevel spider gears!
  const bL = buildBevelGear(12, '#d9c598');
  bL.scale.setScalar(0.75);
  bL.position.x = -4.2;
  const bR = buildBevelGear(12, '#d9c598');
  bR.scale.setScalar(0.75);
  bR.rotation.y = Math.PI;
  bR.position.x = 4.2;
  const bMid = buildBevelGear(12, '#d9c598');
  bMid.scale.setScalar(0.75);
  bMid.rotation.z = Math.PI / 2;
  bMid.position.y = -4.2;
  group.add(bL, bR, bMid);

  return group;
}

function buildWormGear(colorHex) {
  const group = new THREE.Group();
  const mat = plasticMat(colorHex, 0.34);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 15.4, 18), mat);
  core.rotation.z = Math.PI / 2;
  core.castShadow = true;
  group.add(core);

  for (let i = -2; i <= 2; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.5, 1.05, 8, 22), mat);
    ring.rotation.y = Math.PI / 2;
    ring.rotation.x = 0.14;
    ring.position.x = i * 3.0;
    ring.castShadow = true;
    group.add(ring);
  }
  return group;
}

// ==================== WHEELS ====================

function buildWheel(outerDia, width, rimColor, style = 'ribbed') {
  const group = new THREE.Group();
  const r = outerDia / 2;
  const rimR = r * (style === 'big' ? 0.56 : 0.68);

  const tireMat = rubberMat('#3d4452');
  const lugMat = rubberMat('#2d333e');
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r - 1.2, r - 1.2, width, 32), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  tire.receiveShadow = true;
  group.add(tire);

  const treadCount = style === 'big' ? 18 : style === 'side' ? 32 : 20;
  const treadH = style === 'big' ? 2.4 : 1.5;
  const treadW = style === 'big' ? width * 0.96 : width * 0.92;
  const treadT = style === 'big' ? 4.8 : style === 'side' ? 2.2 : 2.8;
  const treadGeo = new THREE.BoxGeometry(treadW, treadH, treadT);

  for (let i = 0; i < treadCount; i++) {
    const ang = (i / treadCount) * Math.PI * 2;
    const lug = new THREE.Mesh(treadGeo, lugMat);
    lug.position.set(0, Math.cos(ang) * (r - treadH / 2), Math.sin(ang) * (r - treadH / 2));
    lug.rotation.x = ang;
    lug.castShadow = true;
    group.add(lug);
  }

  const rMat = plasticMat(rimColor, 0.32, 0.12);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, width * 0.84, 24), rMat);
  rim.rotation.z = Math.PI / 2;
  rim.castShadow = true;
  group.add(rim);

  const spokeMat = plasticMat('#3a404c', 0.4);
  for (let k = 0; k < 5; k++) {
    const ang = (k / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(width * 0.88, rimR * 0.78, 3.2), spokeMat);
    spoke.position.set(0, Math.cos(ang) * rimR * 0.45, Math.sin(ang) * rimR * 0.45);
    spoke.rotation.x = ang;
    group.add(spoke);
  }

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, width * 0.95, 16), spokeMat);
  hub.rotation.z = Math.PI / 2;
  group.add(hub);

  return group;
}

function buildWheelTT65(rimColor = '#eef1f5') {
  // Exact 1:1 mm Ø65 × 15 mm thin rubber-tire TT wheel (7 circular rim holes + ribs + D-hub)
  const group = new THREE.Group();
  const r = 32.5;
  const width = 15;
  const rimR = 26.5;

  const tireMat = rubberMat('#2b303a');
  const lugMat = rubberMat('#20242d');
  // Hollow-looking rubber tire ring (extruded annulus so rim holes are visible right through!)
  const tireShape = new THREE.Shape();
  tireShape.absarc(0, 0, r - 1.1, 0, Math.PI * 2, false);
  const tireHole = new THREE.Path();
  tireHole.absarc(0, 0, rimR - 0.8, 0, Math.PI * 2, true);
  tireShape.holes.push(tireHole);
  const tireGeo = new THREE.ExtrudeGeometry(tireShape, { depth: width, bevelEnabled: false, curveSegments: 36 });
  tireGeo.translate(0, 0, -width / 2);
  tireGeo.rotateY(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  group.add(tire);

  const treadGeo = new THREE.BoxGeometry(width * 0.92, 1.2, 2.2);
  for (let i = 0; i < 36; i++) {
    const ang = (i / 36) * Math.PI * 2;
    const lug = new THREE.Mesh(treadGeo, lugMat);
    lug.position.set(0, Math.cos(ang) * (r - 0.6), Math.sin(ang) * (r - 0.6));
    lug.rotation.x = ang;
    group.add(lug);
  }

  const rMat = plasticMat(rimColor, 0.28, 0.08);
  // Outer white dish wall
  const dishShape = new THREE.Shape();
  dishShape.absarc(0, 0, rimR, 0, Math.PI * 2, false);
  const dishHole = new THREE.Path();
  dishHole.absarc(0, 0, rimR - 2.6, 0, Math.PI * 2, true);
  dishShape.holes.push(dishHole);
  const dishGeo = new THREE.ExtrudeGeometry(dishShape, { depth: width - 1.4, bevelEnabled: false, curveSegments: 32 });
  dishGeo.translate(0, 0, -(width - 1.4) / 2);
  dishGeo.rotateY(Math.PI / 2);
  const dish = new THREE.Mesh(dishGeo, rMat);
  dish.castShadow = true;
  group.add(dish);

  // Recessed center web with 7 real circular lightening holes + center TT shaft hole
  const webShape = new THREE.Shape();
  webShape.absarc(0, 0, rimR - 2.2, 0, Math.PI * 2, false);
  const centerHole = new THREE.Path();
  centerHole.absarc(0, 0, 2.8, 0, Math.PI * 2, true);
  webShape.holes.push(centerHole);
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    const h = new THREE.Path();
    h.absarc(Math.cos(a) * 14.5, Math.sin(a) * 14.5, 4.4, 0, Math.PI * 2, true);
    webShape.holes.push(h);
  }
  const webGeo = new THREE.ExtrudeGeometry(webShape, { depth: 2.6, bevelEnabled: false, curveSegments: 20 });
  webGeo.translate(0, 0, -1.3);
  webGeo.rotateY(Math.PI / 2);
  const web = new THREE.Mesh(webGeo, rMat);
  web.castShadow = true;
  group.add(web);

  // 7 radial reinforcement ribs + raised TT center boss
  const ribGeo = new THREE.BoxGeometry(5.0, rimR - 10, 1.2);
  for (let k = 0; k < 7; k++) {
    const a = ((k + 0.5) / 7) * Math.PI * 2;
    const rib = new THREE.Mesh(ribGeo, rMat);
    rib.position.set(0, Math.cos(a) * 15.2, Math.sin(a) * 15.2);
    rib.rotation.x = a;
    group.add(rib);
  }

  const hubShape = new THREE.Shape();
  hubShape.absarc(0, 0, 5.4, 0, Math.PI * 2, false);
  const dHole = new THREE.Path();
  dHole.absarc(0, 0, 2.7, 0, Math.PI * 2, true);
  hubShape.holes.push(dHole);
  const hubGeo = new THREE.ExtrudeGeometry(hubShape, { depth: 11.5, bevelEnabled: false, curveSegments: 16 });
  hubGeo.translate(0, 0, -5.75);
  hubGeo.rotateY(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, rMat);
  group.add(hub);

  return group;
}

function buildBallCaster() {
  const group = new THREE.Group();
  const housing = new THREE.Mesh(
    new THREE.CylinderGeometry(8.5, 7.6, 10, 20),
    plasticMat('#292e38', 0.4)
  );
  housing.position.y = 4;
  housing.castShadow = true;

  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(6.8, 20, 16),
    metalMat('#dde3ec', 0.16, 0.88)
  );
  ball.position.y = -2.2;
  ball.castShadow = true;

  group.add(housing, ball);
  return group;
}

// ==================== DIY ELECTRONICS (EXACT 1:1 mm) ====================

function buildDC130Motor() {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  const rw = 10;
  const rh = 7.5;
  shape.moveTo(-6.2, -rh);
  shape.lineTo(6.2, -rh);
  shape.quadraticCurveTo(rw, -rh, rw, 0);
  shape.quadraticCurveTo(rw, rh, 6.2, rh);
  shape.lineTo(-6.2, rh);
  shape.quadraticCurveTo(-rw, rh, -rw, 0);
  shape.quadraticCurveTo(-rw, -rh, -6.2, -rh);

  const canGeo = new THREE.ExtrudeGeometry(shape, { depth: 20, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.3, bevelSegments: 1 });
  canGeo.translate(0, 0, -10);
  canGeo.rotateY(Math.PI / 2);
  const can = new THREE.Mesh(canGeo, metalMat('#c2c8d0', 0.3, 0.82));
  can.position.x = 2.5;
  can.castShadow = true;

  const capGeo = new THREE.ExtrudeGeometry(shape, { depth: 5, bevelEnabled: false });
  capGeo.translate(0, 0, -2.5);
  capGeo.rotateY(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, plasticMat('#eceff3', 0.45));
  cap.position.x = -10;
  cap.castShadow = true;

  const tMat = metalMat('#d8a63c', 0.3, 0.8);
  const t1 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 2.5), tMat);
  t1.position.set(-13.5, 0, -4.5);
  const t2 = t1.clone();
  t2.position.z = 4.5;

  const boss = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 2.0, 14), metalMat('#9ea6b0'));
  boss.rotation.z = Math.PI / 2;
  boss.position.x = 13.5;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 9.0, 12), metalMat('#e5ebf2', 0.2, 0.9));
  shaft.rotation.z = Math.PI / 2;
  shaft.position.x = 18.0;

  group.add(can, cap, t1, t2, boss, shaft);
  return group;
}

function buildN20Motor() {
  const group = new THREE.Group();
  const motor = new THREE.Mesh(new THREE.BoxGeometry(15, 10, 12), metalMat('#cfd5dc', 0.28, 0.82));
  motor.position.x = -5.5;
  motor.castShadow = true;

  const gearbox = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 12), metalMat('#d8ae42', 0.32, 0.78));
  gearbox.position.x = 7.0;
  gearbox.castShadow = true;

  const cap = new THREE.Mesh(new THREE.BoxGeometry(2.2, 9.4, 11.4), plasticMat('#1e2228'));
  cap.position.x = -13.6;

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 10, 12), metalMat('#e2e8f0', 0.2, 0.9));
  shaft.rotation.z = Math.PI / 2;
  shaft.position.x = 17.0;

  group.add(motor, gearbox, cap, shaft);
  return group;
}

function buildTTMotor() {
  // Exact 1:1 mm standard yellow dual-shaft TT geared motor (DG01D / 1:48):
  // Overall length 70.0 mm (front ear +29.0 to rear white endcap -41.0),
  // Gearbox 37.0 x 22.5 x 18.8 mm, Dual D-shaft 37.0 mm tip-to-tip (Ø5.4 mm) at local x=+13.0
  const group = new THREE.Group();
  const yellow = plasticMat('#f2bf1d', 0.38);
  const body = new THREE.Mesh(new THREE.BoxGeometry(37, 22.5, 18.8), yellow);
  body.position.x = 6;
  body.castShadow = true;

  // Front mounting tab / nose ear (+24.5 .. +29.0, total 16 mm in front of shaft center)
  const frontEar = new THREE.Mesh(new THREE.BoxGeometry(4.5, 10, 18.8), yellow);
  frontEar.position.x = 26.75;
  frontEar.castShadow = true;

  // Yellow retaining strap around rear DC 130 canister
  const strap = new THREE.Mesh(new THREE.BoxGeometry(8, 22.5, 19.2), yellow);
  strap.position.x = -16;

  // Rear DC 130 steel motor canister (-37.5 .. -12.5, 25 mm long)
  const motor = new THREE.Mesh(new THREE.BoxGeometry(25, 20, 15.2), metalMat('#c4cad2', 0.32, 0.8));
  motor.position.x = -25;
  motor.castShadow = true;

  // Rear white nylon brush endcap (-41.0 .. -37.5, total body length = 70.0 mm)
  const endcap = new THREE.Mesh(new THREE.BoxGeometry(3.5, 19.6, 14.8), plasticMat('#eef1f5', 0.45));
  endcap.position.x = -39.25;
  endcap.castShadow = true;

  // Copper solder terminals at rear
  const copper = metalMat('#d48a46', 0.3, 0.85);
  const tabGeo = new THREE.BoxGeometry(1.5, 2.2, 0.8);
  const tab1 = new THREE.Mesh(tabGeo, copper);
  tab1.position.set(-41.5, 4.5, 0);
  const tab2 = new THREE.Mesh(tabGeo, copper);
  tab2.position.set(-41.5, -4.5, 0);

  // Dual white output shaft: 37.0 mm tip-to-tip (protrudes ~9.1 mm each side), Ø5.4 mm
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 37, 14), plasticMat('#f5f7fa', 0.4));
  shaft.rotation.x = Math.PI / 2;
  shaft.position.set(13, 0, 0);

  group.add(body, frontEar, strap, motor, endcap, tab1, tab2, shaft);
  return group;
}

function buildSG90Servo() {
  const group = new THREE.Group();
  const blue = new THREE.MeshStandardMaterial({
    color: '#1b7be0',
    roughness: 0.25,
    metalness: 0.05,
    transparent: true,
    opacity: 0.88,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(23, 22.5, 12.2), blue);
  body.castShadow = true;
  const ears = new THREE.Mesh(new THREE.BoxGeometry(32.2, 2.5, 12.2), blue);
  ears.position.y = 4.8;
  ears.castShadow = true;
  const dome = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 4.2, 18), blue);
  dome.position.set(5.5, 13.3, 0);
  const spline = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 3.8, 14), plasticMat('#f4f6f9'));
  spline.position.set(5.5, 16.5, 0);
  const horn = new THREE.Mesh(new THREE.BoxGeometry(18, 1.8, 4.6), plasticMat('#f4f6f9'));
  horn.position.set(10.5, 17.8, 0);

  group.add(body, ears, dome, spline, horn);
  return group;
}

function buildESP12S() {
  const group = new THREE.Group();
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(32, 1.8, 22), plasticMat('#115e38', 0.45));
  pcb.castShadow = true;
  const shield = new THREE.Mesh(new THREE.BoxGeometry(16, 3.0, 15), metalMat('#d5dce4', 0.26, 0.85));
  shield.position.set(-4, 2.3, 0);
  shield.castShadow = true;
  const ant = new THREE.Mesh(new THREE.BoxGeometry(7, 0.4, 14), metalMat('#d9a832', 0.35, 0.7));
  ant.position.set(9.5, 1.1, 0);
  group.add(pcb, shield, ant);
  return group;
}

let cachedTftTexture = null;
function getTftTexture() {
  if (cachedTftTexture) return cachedTftTexture;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 170;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#07111a';
  ctx.fillRect(0, 0, 256, 170);
  ctx.fillStyle = '#18d8ff';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('AI BOT  •  WIFI OK  •  3.9V', 14, 22);

  ctx.shadowColor = '#18f0ff';
  ctx.shadowBlur = 22;
  ctx.fillStyle = '#38f5ff';
  const drawEye = (x) => {
    ctx.beginPath();
    ctx.roundRect(x, 54, 62, 68, 16);
    ctx.fill();
  };
  drawEye(50);
  drawEye(144);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#6feaff';
  ctx.font = '12px monospace';
  ctx.fillText('Ready to build...', 66, 152);

  cachedTftTexture = new THREE.CanvasTexture(c);
  cachedTftTexture.colorSpace = THREE.SRGBColorSpace;
  return cachedTftTexture;
}

function buildTFT20() {
  const group = new THREE.Group();
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(58, 38, 1.8), plasticMat('#0f498f', 0.42));
  pcb.castShadow = true;
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(48, 34, 2.2), plasticMat('#11151b', 0.25));
  bezel.position.set(0, 0, 1.8);
  const screenMat = new THREE.MeshStandardMaterial({
    map: getTftTexture(),
    emissive: new THREE.Color('#0c4c5c'),
    emissiveMap: getTftTexture(),
    emissiveIntensity: 0.75,
    roughness: 0.15,
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(44, 30), screenMat);
  screen.position.set(0, 0, 3.0);

  const padMat = metalMat('#e0c052', 0.3, 0.8);
  for (const sx of [-25.5, 25.5]) {
    for (const sy of [-15.5, 15.5]) {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 2.1, 12), padMat);
      pad.rotation.x = Math.PI / 2;
      pad.position.set(sx, sy, 0);
      group.add(pad);
    }
  }
  group.add(pcb, bezel, screen);
  return group;
}

function buildLiPo406080() {
  const group = new THREE.Group();
  const cell = new THREE.Mesh(new THREE.BoxGeometry(80, 5.2, 60), metalMat('#bcc4ce', 0.28, 0.72));
  cell.castShadow = true;
  cell.receiveShadow = true;
  const tape = new THREE.Mesh(new THREE.BoxGeometry(8, 5.5, 60.4), plasticMat('#d99b18', 0.35));
  tape.position.x = 36;
  const wRed = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 14, 8), plasticMat('#d92626'));
  wRed.rotation.z = Math.PI / 2;
  wRed.position.set(46, 0, -5);
  const wBlk = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 14, 8), plasticMat('#1b1d22'));
  wBlk.rotation.z = Math.PI / 2;
  wBlk.position.set(46, 0, 5);
  group.add(cell, tape, wRed, wBlk);
  return group;
}

function buildTP4056() {
  const group = new THREE.Group();
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(26, 1.6, 17), plasticMat('#1450a3', 0.4));
  pcb.castShadow = true;
  const usbc = new THREE.Mesh(new THREE.BoxGeometry(7.5, 3.2, 9.0), metalMat('#ced5de', 0.24, 0.85));
  usbc.position.set(-10, 2.2, 0);
  const ic = new THREE.Mesh(new THREE.BoxGeometry(5, 1.4, 4), plasticMat('#181a1f'));
  ic.position.set(2, 1.4, 0);
  const ledR = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 1.0, 1.0),
    new THREE.MeshStandardMaterial({ color: '#ff3b3b', emissive: '#ff1e1e', emissiveIntensity: 0.9 })
  );
  ledR.position.set(-4, 1.2, -5);
  const ledB = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 1.0, 1.0),
    new THREE.MeshStandardMaterial({ color: '#3b9eff', emissive: '#1e7eff', emissiveIntensity: 0.9 })
  );
  ledB.position.set(-4, 1.2, 5);
  group.add(pcb, usbc, ic, ledR, ledB);
  return group;
}

function buildSwitchKCD1() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(15, 11, 10), plasticMat('#1d2026', 0.4));
  body.castShadow = true;
  const rocker = new THREE.Mesh(new THREE.BoxGeometry(11, 4.5, 7), plasticMat('#d62828', 0.3));
  rocker.position.y = 6.2;
  rocker.rotation.z = 0.22;
  group.add(body, rocker);
  return group;
}

// TB6612FNG Dual Motor Driver (20 x 20 x 4 mm)
function buildTB6612() {
  const group = new THREE.Group();
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(20, 1.6, 20), plasticMat('#b91c1c', 0.4));
  pcb.castShadow = true;
  const ic = new THREE.Mesh(new THREE.BoxGeometry(8, 1.5, 6), plasticMat('#1b1f26'));
  ic.position.y = 1.5;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 4.0, 12), metalMat('#cbd5e1'));
  cap.position.set(-6, 2.8, 5);
  const pinMat = metalMat('#eab308');
  for (let i = -3; i <= 3; i++) {
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.8, 5, 0.8), pinMat);
    p1.position.set(i * 2.5, -1.2, -8.5);
    const p2 = p1.clone();
    p2.position.z = 8.5;
    group.add(p1, p2);
  }
  group.add(pcb, ic, cap);
  return group;
}

// L298N Dual H-Bridge Motor Driver (43 x 43 x 26 mm)
function buildL298N() {
  const group = new THREE.Group();
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(43, 1.8, 43), plasticMat('#b91c1c', 0.42));
  pcb.castShadow = true;
  const sink = new THREE.Mesh(new THREE.BoxGeometry(24, 24, 14), plasticMat('#1f232b', 0.35, 0.4));
  sink.position.set(0, 12.8, -6);
  sink.castShadow = true;
  const termMat = plasticMat('#1d64c2');
  const t1 = new THREE.Mesh(new THREE.BoxGeometry(10, 9, 14), termMat);
  t1.position.set(-16, 5.2, 6);
  const t2 = t1.clone();
  t2.position.set(16, 5.2, 6);
  const t3 = new THREE.Mesh(new THREE.BoxGeometry(16, 9, 8), termMat);
  t3.position.set(0, 5.2, 16);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 11, 16), plasticMat('#17191f'));
  cap.position.set(-6, 6.2, 10);
  group.add(pcb, sink, t1, t2, t3, cap);
  return group;
}

// MT3608 DC-DC Step-Up Boost Module (36 x 17 x 14 mm)
function buildMT3608() {
  const group = new THREE.Group();
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(36, 1.6, 17), plasticMat('#134f9c', 0.4));
  pcb.castShadow = true;
  const inductor = new THREE.Mesh(new THREE.BoxGeometry(10, 5.5, 10), plasticMat('#262a33'));
  inductor.position.set(-6, 3.5, 0);
  const pot = new THREE.Mesh(new THREE.BoxGeometry(9.5, 9.5, 4.8), plasticMat('#1e74d4'));
  pot.position.set(8, 5.5, 0);
  const screw = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 1.4, 12), metalMat('#eab308'));
  screw.position.set(11, 10.6, 0);
  group.add(pcb, inductor, pot, screw);
  return group;
}

// HC-SR04 Ultrasonic Sensor (45 x 20 x 15 mm, transducers pointing +Z)
function buildHCSR04() {
  const group = new THREE.Group();
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(45, 20, 1.8), plasticMat('#1456a8', 0.4));
  pcb.castShadow = true;
  const canMat = metalMat('#cfd6df', 0.25, 0.85);
  const meshMat = plasticMat('#1b2028', 0.8);
  for (const sx of [-13, 13]) {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(8.0, 8.0, 12, 22), canMat);
    can.rotation.x = Math.PI / 2;
    can.position.set(sx, 0, 6.5);
    can.castShadow = true;
    const grill = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 6.8, 0.8, 20), meshMat);
    grill.rotation.x = Math.PI / 2;
    grill.position.set(sx, 0, 12.4);
    group.add(can, grill);
  }
  const crystal = new THREE.Mesh(new THREE.BoxGeometry(8, 3.5, 3.5), metalMat('#dbe2ea'));
  crystal.position.set(0, 6.5, 2.5);
  group.add(pcb, crystal);
  return group;
}

// 18650 Battery Holder (1-Cell or 2-Cell)
function build18650Holder(cells = 1) {
  const group = new THREE.Group();
  const w = cells === 2 ? 41 : 21;
  const tray = new THREE.Mesh(new THREE.BoxGeometry(77, 14, w), plasticMat('#1f232c', 0.45));
  tray.position.y = -3;
  tray.castShadow = true;
  group.add(tray);

  const offsets = cells === 2 ? [-10, 10] : [0];
  for (const oz of offsets) {
    const cell = new THREE.Mesh(new THREE.CylinderGeometry(9.0, 9.0, 65, 22), plasticMat('#187bcd', 0.3));
    cell.rotation.z = Math.PI / 2;
    cell.position.set(0, 1, oz);
    cell.castShadow = true;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.0, 2, 14), metalMat('#dce3ec'));
    cap.rotation.z = Math.PI / 2;
    cap.position.set(33, 1, oz);
    group.add(cell, cap);
  }
  return group;
}

// Mini Speaker + INMP441 AI Mic Module (28 x 20 x 12 mm)
function buildSpeakerMic() {
  const group = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(28, 10, 18), plasticMat('#20242c', 0.45));
  box.castShadow = true;
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 5.2, 2.5, 22), plasticMat('#353b47', 0.6));
  cone.position.set(-4, 5.2, 0);
  const mic = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 2.0, 18), plasticMat('#581c87', 0.35));
  mic.position.set(9, 5.5, 0);
  const micPort = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 2.4, 12), metalMat('#eab308'));
  micPort.position.set(9, 5.6, 0);
  group.add(box, cone, mic, micPort);
  return group;
}

// Glowing LED Light Tube Bar (56 x 10 x 10 mm — like the dual top LED bars on user's rover!)
function buildLedBarTube(colorHex) {
  const group = new THREE.Group();
  const col = colorHex || '#38bdf8';
  const tubeMat = new THREE.MeshStandardMaterial({
    color: '#e2f4ff',
    emissive: new THREE.Color(col),
    emissiveIntensity: 0.7,
    roughness: 0.18,
    transparent: true,
    opacity: 0.86,
  });
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 46, 18), tubeMat);
  tube.rotation.z = Math.PI / 2;
  tube.castShadow = true;

  const capMat = plasticMat('#1e222a', 0.35);
  const c1 = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 5.1, 6, 18), capMat);
  c1.rotation.z = Math.PI / 2;
  c1.position.x = -25;
  const c2 = c1.clone();
  c2.position.x = 25;

  const lens = new THREE.Mesh(
    new THREE.CylinderGeometry(3.6, 3.6, 1.0, 16),
    new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#bae6fd', emissiveIntensity: 0.9 })
  );
  lens.rotation.z = Math.PI / 2;
  lens.position.x = 28.2;

  group.add(tube, c1, c2, lens);
  return group;
}

function buildPhoneS26U() {
  const group = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(163.6, 7.9, 78.1), metalMat('#9aa3ae', 0.25, 0.82));
  frame.castShadow = true;
  frame.receiveShadow = true;
  const screen = new THREE.Mesh(new THREE.BoxGeometry(158, 0.5, 73.5), plasticMat('#11161f', 0.12, 0.2));
  screen.position.y = 3.9;

  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 240;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 512, 240);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(1, '#1e293b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 240);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, 492, 220);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('Galaxy S26 Ultra (1:1)', 82, 106);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 24px monospace';
  ctx.fillText('163.6 × 78.1 × 7.9 mm', 110, 154);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(154, 70),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.2 })
  );
  label.rotation.x = -Math.PI / 2;
  label.position.y = 4.25;

  group.add(frame, screen, label);
  return group;
}

// ==================== PART CATALOG (68 PARTS) ====================

export const PART_CATALOG = [
  // --- BEAMS, FRAMES, PANELS, BRICKS ---
  { id: 'beam_1x3', name: 'Thanh 1×3', category: 'beams', sizeLabel: '3 lỗ • 24 mm', defaultColor: '#a8afb8', colorable: true, icon: 'beam', build: (c) => buildStraightBeam(3, c) },
  { id: 'beam_1x5', name: 'Thanh 1×5', category: 'beams', sizeLabel: '5 lỗ • 40 mm', defaultColor: '#a8afb8', colorable: true, icon: 'beam', build: (c) => buildStraightBeam(5, c) },
  { id: 'beam_1x7', name: 'Thanh 1×7', category: 'beams', sizeLabel: '7 lỗ • 56 mm', defaultColor: '#4f5661', colorable: true, icon: 'beam', build: (c) => buildStraightBeam(7, c) },
  { id: 'beam_1x9', name: 'Thanh 1×9', category: 'beams', sizeLabel: '9 lỗ • 72 mm', defaultColor: '#4f5661', colorable: true, icon: 'beam', build: (c) => buildStraightBeam(9, c) },
  { id: 'beam_1x11', name: 'Thanh 1×11', category: 'beams', sizeLabel: '11 lỗ • 88 mm', defaultColor: '#252932', colorable: true, icon: 'beam', build: (c) => buildStraightBeam(11, c) },
  { id: 'beam_1x13', name: 'Thanh 1×13', category: 'beams', sizeLabel: '13 lỗ • 104 mm', defaultColor: '#252932', colorable: true, icon: 'beam', build: (c) => buildStraightBeam(13, c) },
  { id: 'beam_1x15', name: 'Thanh 1×15', category: 'beams', sizeLabel: '15 lỗ • 120 mm', defaultColor: '#252932', colorable: true, icon: 'beam', build: (c) => buildStraightBeam(15, c) },
  { id: 'beam_thin_1x5', name: 'Thanh mỏng 1×5', category: 'beams', sizeLabel: '½ dày • 40 mm', defaultColor: '#d12c2c', colorable: true, icon: 'beam', build: (c) => buildStraightBeam(5, c, 3.8) },
  { id: 'beam_thin_1x7', name: 'Thanh mỏng 1×7', category: 'beams', sizeLabel: '½ dày • 56 mm', defaultColor: '#eb6b1c', colorable: true, icon: 'beam', build: (c) => buildStraightBeam(7, c, 3.8) },
  { id: 'beam_L_2x4', name: 'Thanh góc L 2×4', category: 'beams', sizeLabel: 'L 16×32 mm', defaultColor: '#eb6b1c', colorable: true, icon: 'lbeam', build: (c) => buildLBeam(4, 2, c) },
  { id: 'beam_L_3x5', name: 'Thanh góc L 3×5', category: 'beams', sizeLabel: 'L 24×40 mm', defaultColor: '#252932', colorable: true, icon: 'lbeam', build: (c) => buildLBeam(5, 3, c) },
  { id: 'beam_bent_1x7', name: 'Thanh nghiêng 45°', category: 'beams', sizeLabel: 'Bent 1×7 (4×4)', defaultColor: '#f2c12e', colorable: true, icon: 'bent', build: (c) => buildBentBeam(4, 4, 45, c) },
  { id: 'beam_bent_1x9', name: 'Thanh nghiêng 53°', category: 'beams', sizeLabel: 'Bent 1×9 (6×4)', defaultColor: '#d12c2c', colorable: true, icon: 'bent', build: (c) => buildBentBeam(6, 4, 53, c) },
  { id: 'beam_T_3x3', name: 'Thanh chữ T 3×3', category: 'beams', sizeLabel: 'T 24×24 mm', defaultColor: '#4f5661', colorable: true, icon: 'tbeam', build: (c) => buildTBeam(c) },
  { id: 'frame_H_3x5', name: 'Khung chữ H 3×5', category: 'beams', sizeLabel: '40×24 mm', defaultColor: '#a8afb8', colorable: true, icon: 'hframe', build: (c) => buildHFrame(c) },
  { id: 'frame_5x7', name: 'Khung 5×7', category: 'beams', sizeLabel: '56×40 mm', defaultColor: '#a8afb8', colorable: true, icon: 'frame', build: (c) => buildFrame(7, 5, c) },
  { id: 'frame_7x11', name: 'Khung 7×11', category: 'beams', sizeLabel: '88×56 mm', defaultColor: '#a8afb8', colorable: true, icon: 'frame', build: (c) => buildFrame(11, 7, c) },
  { id: 'panel_3x5', name: 'Panel ốp 3×5', category: 'beams', sizeLabel: '40×24 mm', defaultColor: '#1c63c9', colorable: true, icon: 'panel', build: (c) => buildPanel(5, 3, c) },
  { id: 'panel_3x7', name: 'Panel ốp 3×7', category: 'beams', sizeLabel: '56×24 mm', defaultColor: '#eb6b1c', colorable: true, icon: 'panel', build: (c) => buildPanel(7, 3, c) },
  { id: 'brick_1x4', name: 'Gạch Brick 1×4', category: 'beams', sizeLabel: 'Có gai stud • 32 mm', defaultColor: '#f2c12e', colorable: true, icon: 'brick', build: (c) => buildTechnicBrick(4, c) },
  { id: 'brick_1x6', name: 'Gạch Brick 1×6', category: 'beams', sizeLabel: 'Có gai stud • 48 mm', defaultColor: '#d12c2c', colorable: true, icon: 'brick', build: (c) => buildTechnicBrick(6, c) },

  // --- AXLES, PINS, JOINTS, SHOCK ---
  { id: 'axle_3', name: 'Trục + 3L', category: 'axles', sizeLabel: '24 mm', defaultColor: '#a8afb8', colorable: true, spinAxis: 'x', spinSpeed: 1.4, icon: 'axle', build: (c) => buildCrossAxle(3, c) },
  { id: 'axle_5', name: 'Trục + 5L', category: 'axles', sizeLabel: '40 mm', defaultColor: '#d9c598', colorable: true, spinAxis: 'x', spinSpeed: 1.4, icon: 'axle', build: (c) => buildCrossAxle(5, c) },
  { id: 'axle_7', name: 'Trục + 7L', category: 'axles', sizeLabel: '56 mm', defaultColor: '#a8afb8', colorable: true, spinAxis: 'x', spinSpeed: 1.4, icon: 'axle', build: (c) => buildCrossAxle(7, c) },
  { id: 'axle_9', name: 'Trục + 9L', category: 'axles', sizeLabel: '72 mm', defaultColor: '#4f5661', colorable: true, spinAxis: 'x', spinSpeed: 1.4, icon: 'axle', build: (c) => buildCrossAxle(9, c) },
  { id: 'axle_12', name: 'Trục + 12L', category: 'axles', sizeLabel: '96 mm', defaultColor: '#252932', colorable: true, spinAxis: 'x', spinSpeed: 1.4, icon: 'axle', build: (c) => buildCrossAxle(12, c) },
  { id: 'pin_2', name: 'Chốt Pin 2L (Đen)', category: 'axles', sizeLabel: '16 mm • nối 2 thanh', defaultColor: '#343a46', colorable: true, icon: 'pin', build: (c) => buildPin(2, c, 'normal') },
  { id: 'pin_3', name: 'Chốt Pin 3L (Xanh)', category: 'axles', sizeLabel: '24 mm • nối 3 thanh', defaultColor: '#1c63c9', colorable: true, icon: 'pin', build: (c) => buildPin(3, c, 'normal') },
  { id: 'pin_3_stop', name: 'Chốt 3L đầu lòi', category: 'axles', sizeLabel: '32054 • lòi 1L (8 mm)', defaultColor: '#1c63c9', colorable: true, icon: 'pin', build: (c) => buildPin(3, c, 'stop3l') },
  { id: 'pin_axle', name: 'Chốt Pin-Trục 2L', category: 'axles', sizeLabel: 'Tròn + Dấu cộng', defaultColor: '#1c63c9', colorable: true, icon: 'pin', build: (c) => buildPin(2, c, 'axle') },
  { id: 'bush_full', name: 'Bạc chặn 1L', category: 'axles', sizeLabel: 'Full Bush 8 mm', defaultColor: '#a8afb8', colorable: true, icon: 'bush', build: (c) => buildBush(false, c) },
  { id: 'bush_half', name: 'Bạc chặn ½L', category: 'axles', sizeLabel: 'Half Bush 4 mm', defaultColor: '#f2c12e', colorable: true, icon: 'bush', build: (c) => buildBush(true, c) },
  { id: 'axle_joiner_2l', name: 'Khớp nối trục 2L', category: 'axles', sizeLabel: 'Axle Joiner 16 mm', defaultColor: '#d12c2c', colorable: true, icon: 'pin', build: (c) => buildAxleJoiner(c) },
  { id: 'conn_perp', name: 'Khớp vuông góc', category: 'axles', sizeLabel: 'Pin-Axle 90°', defaultColor: '#4f5661', colorable: true, icon: 'conn', build: (c) => buildPerpConnector(c) },
  { id: 'conn_double', name: 'Khớp nối đôi', category: 'axles', sizeLabel: '2 lỗ song song', defaultColor: '#252932', colorable: true, icon: 'conn', build: (c) => buildDoubleConnector(c) },
  { id: 'ujoint_3l', name: 'Khớp các-đăng 3L', category: 'axles', sizeLabel: 'Universal Joint 24 mm', defaultColor: '#a8afb8', colorable: true, spinAxis: 'x', spinSpeed: 1.4, icon: 'ujoint', build: (c) => buildUniversalJoint(c) },
  { id: 'shock_65l', name: 'Giảm xóc 6.5L', category: 'axles', sizeLabel: 'Lò xo • 52 mm', defaultColor: '#f2c12e', colorable: true, icon: 'shock', build: (c) => buildShockAbsorber(c) },

  // --- GEARS, BEVELS, RACK, DIFFERENTIAL ---
  { id: 'gear_8t', name: 'Bánh răng 8T', category: 'gears', sizeLabel: 'Pitch Ø8 mm', defaultColor: '#4f5661', colorable: true, spinAxis: 'x', spinSpeed: 3.0, teeth: 8, icon: 'gear', build: (c) => buildGear(8, c) },
  { id: 'gear_12t', name: 'Bánh răng 12T', category: 'gears', sizeLabel: 'Pitch Ø12 mm', defaultColor: '#d12c2c', colorable: true, spinAxis: 'x', spinSpeed: 2.0, teeth: 12, icon: 'gear', build: (c) => buildGear(12, c) },
  { id: 'gear_16t', name: 'Bánh răng 16T', category: 'gears', sizeLabel: 'Pitch Ø16 mm', defaultColor: '#a8afb8', colorable: true, spinAxis: 'x', spinSpeed: 1.5, teeth: 16, icon: 'gear', build: (c) => buildGear(16, c) },
  { id: 'gear_20t', name: 'Bánh răng 20T', category: 'gears', sizeLabel: 'Pitch Ø20 mm', defaultColor: '#d9c598', colorable: true, spinAxis: 'x', spinSpeed: 1.2, teeth: 20, icon: 'gear', build: (c) => buildGear(20, c) },
  { id: 'gear_24t', name: 'Bánh răng 24T', category: 'gears', sizeLabel: 'Pitch Ø24 mm', defaultColor: '#d9c598', colorable: true, spinAxis: 'x', spinSpeed: 1.0, teeth: 24, icon: 'gear', build: (c) => buildGear(24, c) },
  { id: 'gear_36t', name: 'Bánh răng 36T', category: 'gears', sizeLabel: 'Pitch Ø36 mm', defaultColor: '#252932', colorable: true, spinAxis: 'x', spinSpeed: 0.67, teeth: 36, icon: 'gear', build: (c) => buildGear(36, c) },
  { id: 'gear_40t', name: 'Bánh răng 40T', category: 'gears', sizeLabel: 'Pitch Ø40 mm', defaultColor: '#a8afb8', colorable: true, spinAxis: 'x', spinSpeed: 0.6, teeth: 40, icon: 'gear', build: (c) => buildGear(40, c) },
  { id: 'bevel_12t', name: 'Bánh côn 12T', category: 'gears', sizeLabel: 'Bevel 90° • Ø12', defaultColor: '#d9c598', colorable: true, spinAxis: 'x', spinSpeed: 2.0, teeth: 12, icon: 'bevel', build: (c) => buildBevelGear(12, c) },
  { id: 'bevel_20t', name: 'Bánh côn 20T', category: 'gears', sizeLabel: 'Bevel 90° • Ø20', defaultColor: '#252932', colorable: true, spinAxis: 'x', spinSpeed: 1.2, teeth: 20, icon: 'bevel', build: (c) => buildBevelGear(20, c) },
  { id: 'gear_rack_7', name: 'Thanh răng 1×7', category: 'gears', sizeLabel: 'Gear Rack • 56 mm', defaultColor: '#4f5661', colorable: true, icon: 'rack', build: (c) => buildGearRack(7, c) },
  { id: 'diff_28t', name: 'Bộ vi sai 28T', category: 'gears', sizeLabel: 'Differential 3L', defaultColor: '#4f5661', colorable: true, spinAxis: 'x', spinSpeed: 0.85, teeth: 28, icon: 'diff', build: (c) => buildDifferential(c) },
  { id: 'worm_gear', name: 'Trục vít Worm', category: 'gears', sizeLabel: '2L • 16 mm', defaultColor: '#4f5661', colorable: true, spinAxis: 'x', spinSpeed: 4.0, icon: 'axle', build: (c) => buildWormGear(c) },

  // --- WHEELS ---
  { id: 'wheel_tt_65', name: 'Bánh TT mỏng Ø65', category: 'wheels', sizeLabel: 'Ø65 × 15 mm (7 lỗ)', defaultColor: '#eef1f5', colorable: true, spinAxis: 'x', spinSpeed: 1.0, icon: 'wheel', build: (c) => buildWheelTT65(c) },
  { id: 'wheel_thin_36', name: 'Bánh nhỏ dẹp Ø38', category: 'wheels', sizeLabel: 'Ø38 × 8 mm (cỡ 36T)', defaultColor: '#eef1f5', colorable: true, spinAxis: 'x', spinSpeed: 1.0, icon: 'wheel', build: (c) => buildWheel(38, 8, c, 'side') },
  { id: 'wheel_small', name: 'Bánh nhỏ gân', category: 'wheels', sizeLabel: 'Ø42 × 20 mm', defaultColor: '#eef1f5', colorable: true, spinAxis: 'x', spinSpeed: 1.0, icon: 'wheel', build: (c) => buildWheel(42, 20, c, 'small') },
  { id: 'wheel_side', name: 'Bánh 2 bên mảnh', category: 'wheels', sizeLabel: 'Ø76 × 18 mm', defaultColor: '#eef1f5', colorable: true, spinAxis: 'x', spinSpeed: 1.0, icon: 'wheel', build: (c) => buildWheel(76, 18, c, 'side') },
  { id: 'wheel_big', name: 'Bánh gai lớn', category: 'wheels', sizeLabel: 'Ø88 × 36 mm', defaultColor: '#eef1f5', colorable: true, spinAxis: 'x', spinSpeed: 1.0, icon: 'wheel', build: (c) => buildWheel(88, 36, c, 'big') },
  { id: 'caster_ball', name: 'Bánh bi 360°', category: 'wheels', sizeLabel: 'Ø17 mm', defaultColor: '#252932', colorable: false, icon: 'wheel', build: () => buildBallCaster() },

  // --- DIY ELECTRONICS ---
  { id: 'motor_dc130', name: 'Động cơ DC 130', category: 'electronics', sizeLabel: '25×20×15 mm (TT)', defaultColor: '#c2c8d0', colorable: false, icon: 'motor', build: () => buildDC130Motor() },
  { id: 'motor_n20', name: 'Động cơ N20', category: 'electronics', sizeLabel: '26×12×10 mm', defaultColor: '#d8ae42', colorable: false, icon: 'motor', build: () => buildN20Motor() },
  { id: 'motor_tt', name: 'Giảm tốc vàng TT', category: 'electronics', sizeLabel: '70×22.5×19 mm (trục 37)', defaultColor: '#f2bf1d', colorable: false, icon: 'motor', build: () => buildTTMotor() },
  { id: 'servo_sg90', name: 'Servo SG90', category: 'electronics', sizeLabel: '23×12×29 mm', defaultColor: '#1b7be0', colorable: false, icon: 'motor', build: () => buildSG90Servo() },
  { id: 'driver_tb6612', name: 'Driver TB6612FNG', category: 'electronics', sizeLabel: '20×20×4 mm (2 DC)', defaultColor: '#b91c1c', colorable: false, icon: 'chip', build: () => buildTB6612() },
  { id: 'driver_l298n', name: 'Driver L298N', category: 'electronics', sizeLabel: '43×43×26 mm', defaultColor: '#b91c1c', colorable: false, icon: 'chip', build: () => buildL298N() },
  { id: 'boost_mt3608', name: 'Tăng áp MT3608', category: 'electronics', sizeLabel: '36×17 mm (3.7→5V)', defaultColor: '#134f9c', colorable: false, icon: 'chip', build: () => buildMT3608() },
  { id: 'esp12s', name: 'Mạch ESP-12S', category: 'electronics', sizeLabel: '32×22×5 mm', defaultColor: '#115e38', colorable: false, icon: 'chip', build: () => buildESP12S() },
  { id: 'tft_20', name: 'Màn TFT 2.0" SPI', category: 'electronics', sizeLabel: '58×38×4 mm', defaultColor: '#0f498f', colorable: false, icon: 'screen', build: () => buildTFT20() },
  { id: 'sensor_hcsr04', name: 'Siêu âm HC-SR04', category: 'electronics', sizeLabel: '45×20×15 mm', defaultColor: '#1456a8', colorable: false, icon: 'sensor', build: () => buildHCSR04() },
  { id: 'speaker_mic', name: 'Loa + Mic AI', category: 'electronics', sizeLabel: '28×18×12 mm', defaultColor: '#581c87', colorable: false, icon: 'speaker', build: () => buildSpeakerMic() },
  { id: 'led_bar_tube', name: 'Đèn LED ống', category: 'electronics', sizeLabel: '56×10 mm (đổi màu)', defaultColor: '#38bdf8', colorable: true, icon: 'ledbar', build: (c) => buildLedBarTube(c) },
  { id: 'lipo_406080', name: 'Pin Li-Po 3000mAh', category: 'electronics', sizeLabel: '406080 • 80×60×5', defaultColor: '#bcc4ce', colorable: false, icon: 'battery', build: () => buildLiPo406080() },
  { id: 'bat_18650_1s', name: 'Đế pin 18650 (1s)', category: 'electronics', sizeLabel: '77×21×21 mm', defaultColor: '#187bcd', colorable: false, icon: 'battery18650', build: () => build18650Holder(1) },
  { id: 'bat_18650_2s', name: 'Đế pin 18650 (2s)', category: 'electronics', sizeLabel: '77×41×21 mm', defaultColor: '#187bcd', colorable: false, icon: 'battery18650', build: () => build18650Holder(2) },
  { id: 'tp4056', name: 'Sạc TP4056', category: 'electronics', sizeLabel: 'Type-C • 26×17 mm', defaultColor: '#1450a3', colorable: false, icon: 'chip', build: () => buildTP4056() },
  { id: 'switch_kcd1', name: 'Công tắc KCD1', category: 'electronics', sizeLabel: '15×10×12 mm', defaultColor: '#d62828', colorable: false, icon: 'chip', build: () => buildSwitchKCD1() },
  { id: 'phone_s26u', name: 'Galaxy S26 Ultra', category: 'electronics', sizeLabel: '163.6×78.1 mm (1:1)', defaultColor: '#9aa3ae', colorable: false, icon: 'phone', build: () => buildPhoneS26U() },
];

export const PARTS_BY_ID = Object.fromEntries(PART_CATALOG.map((p) => [p.id, p]));

export function getPartSvg(part) {
  const col = part.defaultColor;
  switch (part.icon) {
    case 'beam':
      return `<svg viewBox="0 0 48 24" class="part-svg"><rect x="3" y="6" width="42" height="12" rx="6" fill="${col}" stroke="#ffffff33"/><circle cx="11" cy="12" r="2.6" fill="#0d1117"/><circle cx="24" cy="12" r="2.6" fill="#0d1117"/><circle cx="37" cy="12" r="2.6" fill="#0d1117"/></svg>`;
    case 'lbeam':
      return `<svg viewBox="0 0 48 32" class="part-svg"><path d="M10 4 h8 v14 h20 v8 H10 z" fill="${col}" stroke="#ffffff33" stroke-linejoin="round"/><circle cx="14" cy="9" r="2" fill="#0d1117"/><circle cx="14" cy="22" r="2" fill="#0d1117"/><circle cx="24" cy="22" r="2" fill="#0d1117"/><circle cx="34" cy="22" r="2" fill="#0d1117"/></svg>`;
    case 'bent':
      return `<svg viewBox="0 0 48 32" class="part-svg"><path d="M6 22 L22 22 L38 8" fill="none" stroke="${col}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9" cy="22" r="2" fill="#0d1117"/><circle cx="22" cy="22" r="2" fill="#0d1117"/><circle cx="35" cy="11" r="2" fill="#0d1117"/></svg>`;
    case 'tbeam':
      return `<svg viewBox="0 0 48 32" class="part-svg"><path d="M8 5 h32 v8 h-12 v14 h-8 V13 H8 z" fill="${col}" stroke="#ffffff33" stroke-linejoin="round"/><circle cx="14" cy="9" r="2" fill="#0d1117"/><circle cx="24" cy="9" r="2" fill="#0d1117"/><circle cx="34" cy="9" r="2" fill="#0d1117"/><circle cx="24" cy="21" r="2" fill="#0d1117"/></svg>`;
    case 'hframe':
      return `<svg viewBox="0 0 48 32" class="part-svg"><rect x="6" y="4" width="36" height="6" rx="3" fill="${col}"/><rect x="6" y="22" width="36" height="6" rx="3" fill="${col}"/><rect x="21" y="6" width="6" height="20" fill="${col}"/></svg>`;
    case 'frame':
      return `<svg viewBox="0 0 48 32" class="part-svg"><rect x="6" y="4" width="36" height="24" rx="3" fill="none" stroke="${col}" stroke-width="5"/><circle cx="8" cy="6" r="1.5" fill="#0d1117"/><circle cx="40" cy="6" r="1.5" fill="#0d1117"/><circle cx="8" cy="26" r="1.5" fill="#0d1117"/><circle cx="40" cy="26" r="1.5" fill="#0d1117"/></svg>`;
    case 'panel':
      return `<svg viewBox="0 0 48 30" class="part-svg"><path d="M6 6 L36 6 L42 24 L6 24 Z" fill="${col}" stroke="#ffffff44" stroke-linejoin="round"/><circle cx="13" cy="20" r="1.8" fill="#0d1117"/><circle cx="24" cy="20" r="1.8" fill="#0d1117"/><circle cx="35" cy="20" r="1.8" fill="#0d1117"/></svg>`;
    case 'brick':
      return `<svg viewBox="0 0 48 30" class="part-svg"><rect x="11" y="5" width="6" height="4" fill="${col}"/><rect x="21" y="5" width="6" height="4" fill="${col}"/><rect x="31" y="5" width="6" height="4" fill="${col}"/><rect x="6" y="9" width="36" height="16" rx="1.5" fill="${col}" stroke="#ffffff33"/><circle cx="17" cy="17" r="2.6" fill="#0d1117"/><circle cx="31" cy="17" r="2.6" fill="#0d1117"/></svg>`;
    case 'axle':
      return `<svg viewBox="0 0 48 24" class="part-svg"><line x1="6" y1="12" x2="42" y2="12" stroke="${col}" stroke-width="5" stroke-linecap="round"/><line x1="6" y1="12" x2="42" y2="12" stroke="#ffffff55" stroke-width="1.5"/></svg>`;
    case 'pin':
      return `<svg viewBox="0 0 48 24" class="part-svg"><rect x="12" y="8" width="24" height="8" rx="2" fill="${col}"/><rect x="22" y="5" width="4" height="14" rx="1" fill="${col}" stroke="#ffffff44"/></svg>`;
    case 'bush':
      return `<svg viewBox="0 0 48 24" class="part-svg"><circle cx="24" cy="12" r="8" fill="${col}" stroke="#ffffff33"/><circle cx="24" cy="12" r="3.5" fill="#0d1117"/></svg>`;
    case 'conn':
      return `<svg viewBox="0 0 48 24" class="part-svg"><rect x="10" y="6" width="28" height="12" rx="4" fill="${col}"/><circle cx="17" cy="12" r="3" fill="#0d1117"/><circle cx="31" cy="12" r="3" fill="#0d1117"/></svg>`;
    case 'ujoint':
      return `<svg viewBox="0 0 48 24" class="part-svg"><rect x="6" y="8" width="12" height="8" rx="2" fill="${col}"/><rect x="30" y="8" width="12" height="8" rx="2" fill="${col}"/><circle cx="24" cy="12" r="4.5" fill="#4f5661" stroke="#ffffff44"/></svg>`;
    case 'shock':
      return `<svg viewBox="0 0 48 28" class="part-svg"><line x1="8" y1="14" x2="40" y2="14" stroke="#94a3b8" stroke-width="3"/><path d="M14 8 L18 20 L22 8 L26 20 L30 8 L34 20" fill="none" stroke="${col}" stroke-width="2.5"/><circle cx="7" cy="14" r="3" fill="none" stroke="#94a3b8" stroke-width="2"/><circle cx="41" cy="14" r="3" fill="none" stroke="#94a3b8" stroke-width="2"/></svg>`;
    case 'gear':
      return `<svg viewBox="0 0 48 32" class="part-svg"><circle cx="24" cy="16" r="10" fill="${col}" stroke="${col}" stroke-width="3" stroke-dasharray="3 2"/><circle cx="24" cy="16" r="3.2" fill="#0d1117"/></svg>`;
    case 'bevel':
      return `<svg viewBox="0 0 48 30" class="part-svg"><polygon points="10,22 18,8 30,8 38,22" fill="${col}" stroke="#ffffff44" stroke-linejoin="round"/><line x1="16" y1="22" x2="20" y2="10" stroke="#0d1117" stroke-width="1.5"/><line x1="24" y1="22" x2="24" y2="10" stroke="#0d1117" stroke-width="1.5"/><line x1="32" y1="22" x2="28" y2="10" stroke="#0d1117" stroke-width="1.5"/></svg>`;
    case 'rack':
      return `<svg viewBox="0 0 48 24" class="part-svg"><rect x="4" y="14" width="40" height="6" fill="${col}"/><path d="M6 14 V9 H10 V14 H14 V9 H18 V14 H22 V9 H26 V14 H30 V9 H34 V14 H38 V9 H42 V14" fill="${col}"/></svg>`;
    case 'diff':
      return `<svg viewBox="0 0 48 30" class="part-svg"><rect x="10" y="5" width="6" height="20" rx="1" fill="${col}"/><rect x="32" y="7" width="5" height="16" rx="1" fill="${col}"/><rect x="16" y="7" width="16" height="3" fill="${col}"/><rect x="16" y="20" width="16" height="3" fill="${col}"/><circle cx="24" cy="15" r="4" fill="#d9c598"/></svg>`;
    case 'wheel':
      return `<svg viewBox="0 0 48 32" class="part-svg"><circle cx="24" cy="16" r="12" fill="#2d333f" stroke="#5b6475" stroke-width="2"/><circle cx="24" cy="16" r="6.5" fill="${col}"/><circle cx="24" cy="16" r="2.2" fill="#1a1d24"/></svg>`;
    case 'motor':
      return `<svg viewBox="0 0 48 28" class="part-svg"><rect x="8" y="6" width="24" height="16" rx="3" fill="${col}" stroke="#ffffff44"/><rect x="32" y="12" width="10" height="4" fill="#cbd5e1"/></svg>`;
    case 'screen':
      return `<svg viewBox="0 0 48 30" class="part-svg"><rect x="6" y="4" width="36" height="22" rx="2" fill="${col}"/><rect x="10" y="7" width="28" height="16" rx="1" fill="#07131e"/><rect x="15" y="11" width="6" height="8" rx="2" fill="#38f5ff"/><rect x="27" y="11" width="6" height="8" rx="2" fill="#38f5ff"/></svg>`;
    case 'phone':
      return `<svg viewBox="0 0 48 30" class="part-svg"><rect x="5" y="5" width="38" height="20" rx="3" fill="${col}" stroke="#ffffff55"/><rect x="8" y="7" width="32" height="16" rx="1.5" fill="#0f172a"/><circle cx="37" cy="15" r="1.4" fill="#38bdf8"/></svg>`;
    case 'sensor':
      return `<svg viewBox="0 0 48 28" class="part-svg"><rect x="6" y="5" width="36" height="18" rx="2" fill="${col}"/><circle cx="16" cy="14" r="6" fill="#cbd5e1" stroke="#334155"/><circle cx="32" cy="14" r="6" fill="#cbd5e1" stroke="#334155"/></svg>`;
    case 'speaker':
      return `<svg viewBox="0 0 48 28" class="part-svg"><rect x="7" y="6" width="34" height="16" rx="3" fill="#20242c" stroke="#ffffff33"/><circle cx="18" cy="14" r="5.5" fill="#475569"/><circle cx="33" cy="14" r="3.5" fill="${col}"/></svg>`;
    case 'ledbar':
      return `<svg viewBox="0 0 48 24" class="part-svg"><rect x="5" y="8" width="6" height="8" rx="1" fill="#1e222a"/><rect x="37" y="8" width="6" height="8" rx="1" fill="#1e222a"/><rect x="11" y="8.5" width="26" height="7" fill="${col}" stroke="#ffffff88"/></svg>`;
    case 'battery':
      return `<svg viewBox="0 0 48 28" class="part-svg"><rect x="6" y="6" width="34" height="16" rx="2" fill="${col}" stroke="#ffffff44"/><rect x="36" y="6" width="4" height="16" fill="#d99b18"/></svg>`;
    case 'battery18650':
      return `<svg viewBox="0 0 48 28" class="part-svg"><rect x="5" y="6" width="38" height="16" rx="2" fill="#1f232c"/><rect x="9" y="9" width="28" height="10" rx="4" fill="${col}"/><rect x="37" y="11" width="3" height="6" fill="#cbd5e1"/></svg>`;
    default:
      return `<svg viewBox="0 0 48 28" class="part-svg"><rect x="10" y="6" width="28" height="16" rx="2" fill="${col}" stroke="#ffffff33"/><rect x="16" y="10" width="10" height="8" fill="#cbd5e1"/></svg>`;
  }
}
