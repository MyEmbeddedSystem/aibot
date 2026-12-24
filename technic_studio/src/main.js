import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  STUD,
  LEGO_COLORS,
  CATEGORIES,
  PART_CATALOG,
  PARTS_BY_ID,
  getPartSvg,
} from './parts.js';
import { PRESETS } from './presets.js';
import { exportToMuJoCoXML } from './exporter.js';

const STORAGE_KEY = 'technic_studio_scene_v2';
const DEG = Math.PI / 180;

// ==================== APPLICATION STATE ====================
const state = {
  mode: 'place', // 'place' | 'select' | 'delete'
  activeCategory: 'beams',
  searchQuery: '',
  activePartId: 'beam_1x7',
  activeColor: LEGO_COLORS[0].hex,
  snapStep: 8, // 8 mm (1 stud), 4 mm (1/2 stud), 2 mm (fine)
  layerY: 4,
  ghostRot: [0, 0, 0],
  ghostPos: [0, 4, 0],
  pointerInViewport: false,
  selectedIds: new Set(),
  spinning: false,
  xray: false,
  lightTheme: true,
  showPhoneRef: true,
  stepMode: false,
  currentStep: 1,
  stepIsolate: false,
  stepSolidPrev: false,
  stepsMeta: [],
  items: [], // { id, partId, pos: [x,y,z], rot: [rx,ry,rz], color, hidden?, step? }
  undoStack: [],
  redoStack: [],
};

let nextItemId = 1;
const meshMap = new Map(); // id -> THREE.Group
const selectionBoxes = [];

// ==================== THREE.JS SCENE SETUP ====================
const viewport = document.getElementById('viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#98a4b5');

const camera = new THREE.PerspectiveCamera(42, 1, 1, 4000);
camera.position.set(170, 145, 210);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.96;
viewport.appendChild(renderer.domElement);

// On-demand render scheduler (0% GPU when idle, instant 60fps when interacting or spinning!)
const clock = new THREE.Clock();
let renderRequested = false;
let rafActive = false;
let dampingFrames = 0;

function markShadowsDirty() {
  renderer.shadowMap.needsUpdate = true;
  requestRender();
}

function requestRender(extraDampFrames = 0) {
  if (extraDampFrames > dampingFrames) dampingFrames = extraDampFrames;
  renderRequested = true;
  if (!rafActive) {
    rafActive = true;
    clock.getDelta(); // reset dt after idle pause
    requestAnimationFrame(renderLoop);
  }
}

// Studio IBL Environment (subtle reflections without glare)
const pmremGen = new THREE.PMREMGenerator(renderer);
const roomEnv = new RoomEnvironment();
scene.environment = pmremGen.fromScene(roomEnv, 0.04).texture;
scene.environmentIntensity = 0.48;
roomEnv.dispose();
pmremGen.dispose();

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.set(0, 40, 0);
controls.addEventListener('change', () => requestRender(20));
controls.addEventListener('start', () => requestRender(30));
controls.addEventListener('end', () => requestRender(35));
// Trackpad-friendly: Left-drag orbits, Shift+Left-drag or Right-drag pans, Scroll zooms!
// Quick click (drag < 6px) places/selects/deletes parts cleanly.
controls.mouseButtons = {
  LEFT: THREE.MOUSE.ROTATE,
  MIDDLE: THREE.MOUSE.PAN,
  RIGHT: THREE.MOUSE.PAN,
};

// Balanced Neutral CAD 3-Point Lighting (no harsh glare)
const hemiLight = new THREE.HemisphereLight('#f1f5f9', '#64748b', 0.95);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight('#ffffff', 1.18);
keyLight.position.set(160, 280, 200);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 20;
keyLight.shadow.camera.far = 900;
const shadowD = 240;
keyLight.shadow.camera.left = -shadowD;
keyLight.shadow.camera.right = shadowD;
keyLight.shadow.camera.top = shadowD;
keyLight.shadow.camera.bottom = -shadowD;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight('#d8e6f8', 0.62);
fillLight.position.set(-190, 150, -140);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight('#e2e8f0', 0.45);
rimLight.position.set(0, 110, -240);
scene.add(rimLight);

// Ground Plane + Grid Helpers (matte mid-grey CAD studio)
const groundGeo = new THREE.PlaneGeometry(800, 800);
const groundMat = new THREE.MeshStandardMaterial({
  color: '#8894a6',
  roughness: 0.94,
  metalness: 0.0,
});
const groundMesh = new THREE.Mesh(groundGeo, groundMat);
groundMesh.rotation.x = -Math.PI / 2;
groundMesh.receiveShadow = true;
scene.add(groundMesh);

let minorGrid = null;
let majorGrid = null;
function rebuildGrids() {
  if (minorGrid) scene.remove(minorGrid);
  if (majorGrid) scene.remove(majorGrid);
  if (state.lightTheme) {
    minorGrid = new THREE.GridHelper(480, 60, '#6e7b8f', '#7a879b');
    majorGrid = new THREE.GridHelper(480, 12, '#4f5d73', '#647287');
  } else {
    minorGrid = new THREE.GridHelper(480, 60, '#3a4a63', '#2e3c52');
    majorGrid = new THREE.GridHelper(480, 12, '#516585', '#405370');
  }
  minorGrid.position.y = 0.05;
  majorGrid.position.y = 0.08;
  scene.add(minorGrid, majorGrid);
}
rebuildGrids();

const layerPlane = new THREE.GridHelper(320, 40, '#22d3ee', '#164e63');
layerPlane.material.transparent = true;
layerPlane.material.opacity = 0.35;
layerPlane.visible = false;
scene.add(layerPlane);

const partsRoot = new THREE.Group();
scene.add(partsRoot);

// 1:1 Samsung Galaxy S26 Ultra scale reference (ON by default)
const phoneRefGroup = PARTS_BY_ID['phone_s26u'].build('#9aa3ae');
phoneRefGroup.position.set(0, 4, -128);
phoneRefGroup.visible = true;
scene.add(phoneRefGroup);

// ==================== TRANSFORM GIZMO (DRAG X/Y/Z WITH GRID SNAP) ====================
const gizmoProxy = new THREE.Object3D();
scene.add(gizmoProxy);

const transformControls = new TransformControls(camera, renderer.domElement);
transformControls.setMode('translate');
transformControls.setSize(0.75);
transformControls.setTranslationSnap(state.snapStep);
scene.add(transformControls.getHelper());

let gizmoDragging = false;
let gizmoStartProxyPos = new THREE.Vector3();
let gizmoStartItemPositions = new Map(); // id -> [x, y, z]

transformControls.addEventListener('dragging-changed', (e) => {
  gizmoDragging = e.value;
  controls.enabled = !e.value;
  if (e.value) {
    snapshotForUndo();
    gizmoStartProxyPos.copy(gizmoProxy.position);
    gizmoStartItemPositions.clear();
    for (const id of state.selectedIds) {
      const it = state.items.find((x) => x.id === id);
      if (it) gizmoStartItemPositions.set(id, [...it.pos]);
    }
  } else {
    persistToLocalStorage();
    updateInspector();
    updateDimensions();
  }
});

transformControls.addEventListener('change', () => requestRender());

transformControls.addEventListener('objectChange', () => {
  if (!gizmoDragging || state.selectedIds.size === 0) return;
  const dx = snapVal(gizmoProxy.position.x - gizmoStartProxyPos.x);
  const dy = snapVal(gizmoProxy.position.y - gizmoStartProxyPos.y);
  const dz = snapVal(gizmoProxy.position.z - gizmoStartProxyPos.z);

  for (const [id, origPos] of gizmoStartItemPositions.entries()) {
    const it = state.items.find((x) => x.id === id);
    const grp = meshMap.get(id);
    if (!it || !grp) continue;
    it.pos = [origPos[0] + dx, origPos[1] + dy, origPos[2] + dz];
    grp.position.set(it.pos[0], it.pos[1], it.pos[2]);
  }
  updateSelectionBoxes();
  updateInspectorValuesOnly();
  markShadowsDirty();
});

function syncGizmoAttachment() {
  if (state.mode !== 'select' || state.selectedIds.size === 0) {
    transformControls.detach();
    return;
  }
  const centroid = new THREE.Vector3();
  let count = 0;
  for (const id of state.selectedIds) {
    const it = state.items.find((x) => x.id === id);
    if (it && !it.hidden) {
      centroid.x += it.pos[0];
      centroid.y += it.pos[1];
      centroid.z += it.pos[2];
      count++;
    }
  }
  if (count === 0) {
    transformControls.detach();
    return;
  }
  centroid.divideScalar(count);
  gizmoProxy.position.copy(centroid);
  transformControls.setTranslationSnap(state.snapStep);
  transformControls.attach(gizmoProxy);
}

// ==================== GHOST PREVIEW (ONLY VISIBLE INSIDE VIEWPORT) ====================
let ghostGroup = null;
function updateGhostVisibility() {
  if (!ghostGroup) return;
  ghostGroup.visible = state.mode === 'place' && state.pointerInViewport;
  requestRender();
}

function disposeGroupMaterials(group) {
  if (!group) return;
  group.traverse((obj) => {
    if (obj.isMesh && obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
      else obj.material.dispose();
    }
  });
}

function rebuildGhost() {
  if (ghostGroup) {
    disposeGroupMaterials(ghostGroup);
    scene.remove(ghostGroup);
    ghostGroup = null;
  }
  const def = PARTS_BY_ID[state.activePartId];
  if (!def) return;
  const col = def.colorable ? state.activeColor : def.defaultColor;
  ghostGroup = def.build(col);
  ghostGroup.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      const cloned = obj.material.clone();
      cloned.transparent = true;
      cloned.opacity = 0.52;
      cloned.depthWrite = false;
      obj.material = cloned;
    }
  });
  ghostGroup.rotation.set(
    state.ghostRot[0] * DEG,
    state.ghostRot[1] * DEG,
    state.ghostRot[2] * DEG
  );
  ghostGroup.position.set(...state.ghostPos);
  updateGhostVisibility();
  scene.add(ghostGroup);
}

// ==================== SCENE ITEM MANAGEMENT ====================
function buildItemMesh(item) {
  const def = PARTS_BY_ID[item.partId];
  if (!def) return null;
  const col = def.colorable ? item.color : def.defaultColor;
  const wrapper = new THREE.Group();
  wrapper.userData.itemId = item.id;
  wrapper.userData.partId = item.partId;

  const inner = def.build(col);
  inner.name = 'spinTarget';
  wrapper.add(inner);

  wrapper.position.set(item.pos[0], item.pos[1], item.pos[2]);
  wrapper.rotation.set(item.rot[0] * DEG, item.rot[1] * DEG, item.rot[2] * DEG);
  wrapper.visible = !item.hidden;

  wrapper.traverse((obj) => {
    if (obj.isMesh) obj.userData.itemId = item.id;
  });

  return wrapper;
}

function getItemStep(item) {
  if (typeof item.step === 'number' && item.step >= 1) return item.step;
  const def = PARTS_BY_ID[item.partId];
  if (!def) return 1;
  if (def.category === 'beams') return 1;
  if (def.category === 'axles') return 2;
  if (def.category === 'gears' || def.category === 'wheels') return 3;
  return 4;
}

function getEffectiveStepsMeta() {
  const maxStep = state.items.reduce((m, it) => Math.max(m, getItemStep(it)), 1);
  if (state.stepsMeta && state.stepsMeta.length >= maxStep) {
    return state.stepsMeta.slice(0, maxStep);
  }
  const fallbackTitles = [
    'Khung & Thanh kết cấu',
    'Trục & Chốt liên kết',
    'Bánh răng & Bánh xe',
    'Linh kiện điện tử DIY',
  ];
  const out = [];
  for (let s = 1; s <= maxStep; s++) {
    out.push({
      step: s,
      title: fallbackTitles[s - 1] || `Cụm lắp ráp ${s}`,
      tip: 'Lắp các chi tiết đang sáng rõ vào đúng vị trí lưới 8 mm.',
    });
  }
  return out;
}

function applyVisualStateToItem(item) {
  const grp = meshMap.get(item.id);
  const def = PARTS_BY_ID[item.partId];
  if (!grp || !def) return;

  if (item.hidden) {
    grp.visible = false;
    return;
  }

  let fadeOpacity = null;
  if (state.stepMode) {
    const s = getItemStep(item);
    if (state.stepIsolate) {
      grp.visible = s === state.currentStep;
    } else {
      grp.visible = s <= state.currentStep;
      if (s < state.currentStep && !state.stepSolidPrev) fadeOpacity = 0.34;
    }
  } else {
    grp.visible = true;
  }

  if (state.xray && def.category === 'beams') {
    fadeOpacity = fadeOpacity === null ? 0.22 : Math.min(fadeOpacity, 0.22);
  }

  grp.traverse((obj) => {
    if (obj.isMesh && obj.material) {
      if (obj.userData.origOpacity === undefined) {
        obj.userData.origOpacity = obj.material.opacity;
        obj.userData.origTransparent = obj.material.transparent;
      }
      if (fadeOpacity !== null) {
        obj.material.transparent = true;
        obj.material.opacity = fadeOpacity;
        obj.material.depthWrite = false;
      } else {
        obj.material.transparent = obj.userData.origTransparent;
        obj.material.opacity = obj.userData.origOpacity;
        obj.material.depthWrite = true;
      }
      obj.material.needsUpdate = true;
    }
  });
}

function refreshXrayAll() {
  for (const item of state.items) {
    applyVisualStateToItem(item);
  }
  invalidatePickCache();
  markShadowsDirty();
}

function snapshotForUndo() {
  state.undoStack.push(JSON.stringify(state.items));
  if (state.undoStack.length > 60) state.undoStack.shift();
  state.redoStack = [];
}

function restoreItems(itemsData, saveLocal = true) {
  for (const grp of meshMap.values()) {
    disposeGroupMaterials(grp);
    partsRoot.remove(grp);
  }
  meshMap.clear();

  state.items = itemsData.map((it) => ({
    id: it.id || nextItemId++,
    partId: it.partId,
    pos: [...it.pos],
    rot: [...it.rot],
    color: it.color,
    hidden: Boolean(it.hidden),
    ...(typeof it.step === 'number' ? { step: it.step } : {}),
  }));
  nextItemId = state.items.reduce((m, it) => Math.max(m, it.id + 1), nextItemId);

  for (const item of state.items) {
    const grp = buildItemMesh(item);
    if (grp) {
      partsRoot.add(grp);
      meshMap.set(item.id, grp);
      applyVisualStateToItem(item);
    }
  }

  for (const id of [...state.selectedIds]) {
    if (!meshMap.has(id)) state.selectedIds.delete(id);
  }
  renderStepBar();
  invalidatePickCache();
  updateSelectionUI();
  updateBOM();
  updateDimensions();
  updateUnhideButton();
  markShadowsDirty();
  if (saveLocal) persistToLocalStorage();
}

function addItem(partId, pos, rot, color, pushUndo = true) {
  if (pushUndo) snapshotForUndo();
  const item = {
    id: nextItemId++,
    partId,
    pos: [...pos],
    rot: [...rot],
    color,
    hidden: false,
    ...(state.stepMode ? { step: state.currentStep } : {}),
  };
  state.items.push(item);
  const grp = buildItemMesh(item);
  if (grp) {
    partsRoot.add(grp);
    meshMap.set(item.id, grp);
    applyVisualStateToItem(item);
  }
  invalidatePickCache();
  updateBOM();
  updateDimensions();
  markShadowsDirty();
  persistToLocalStorage();
  return item;
}

function deleteItems(idsSet) {
  if (idsSet.size === 0) return;
  snapshotForUndo();
  for (const id of idsSet) {
    const idx = state.items.findIndex((x) => x.id === id);
    if (idx !== -1) state.items.splice(idx, 1);
    const grp = meshMap.get(id);
    if (grp) {
      disposeGroupMaterials(grp);
      partsRoot.remove(grp);
      meshMap.delete(id);
    }
    state.selectedIds.delete(id);
  }
  invalidatePickCache();
  updateSelectionUI();
  updateBOM();
  updateDimensions();
  updateUnhideButton();
  markShadowsDirty();
  persistToLocalStorage();
}

function updateItemTransform(id, newPos, newRot, newColor = null, pushUndo = true) {
  const item = state.items.find((x) => x.id === id);
  if (!item) return;
  if (pushUndo) snapshotForUndo();

  if (newPos) item.pos = [...newPos];
  if (newRot) item.rot = newRot.map((a) => ((a % 360) + 360) % 360);

  if (newColor && newColor !== item.color) {
    item.color = newColor;
    const oldGrp = meshMap.get(id);
    if (oldGrp) {
      disposeGroupMaterials(oldGrp);
      partsRoot.remove(oldGrp);
    }
    const newGrp = buildItemMesh(item);
    if (newGrp) {
      partsRoot.add(newGrp);
      meshMap.set(id, newGrp);
      applyVisualStateToItem(item);
    }
    invalidatePickCache();
  } else {
    const grp = meshMap.get(id);
    if (grp) {
      grp.position.set(item.pos[0], item.pos[1], item.pos[2]);
      grp.rotation.set(item.rot[0] * DEG, item.rot[1] * DEG, item.rot[2] * DEG);
    }
  }

  updateSelectionUI();
  updateBOM();
  updateDimensions();
  markShadowsDirty();
  persistToLocalStorage();
}

function updateSelectionBoxes() {
  while (selectionBoxes.length > 0) {
    const b = selectionBoxes.pop();
    scene.remove(b);
    b.dispose();
  }
  for (const id of state.selectedIds) {
    const grp = meshMap.get(id);
    if (grp && grp.visible) {
      const box = new THREE.BoxHelper(grp, 0x22d3ee);
      scene.add(box);
      selectionBoxes.push(box);
    }
  }
  requestRender();
}

function updateSelectionUI() {
  updateSelectionBoxes();
  syncGizmoAttachment();
  updateInspector();
}

function updateUnhideButton() {
  const hiddenCount = state.items.filter((x) => x.hidden).length;
  const btn = document.getElementById('btn-unhide-all');
  if (hiddenCount > 0) {
    btn.hidden = false;
    btn.textContent = `👁 Hiện lại (${hiddenCount})`;
  } else {
    btn.hidden = true;
  }
}

function persistToLocalStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.items));
  } catch {
    // ignore
  }
}

// ==================== RAYCASTING & SNAPPING ====================
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const snapPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function snapVal(v, step = state.snapStep) {
  return Math.round(v / step) * step;
}

function snapYVal(v, step = state.snapStep) {
  if (step === 8) return Math.max(4, Math.round((v - 4) / 8) * 8 + 4);
  return Math.max(2, Math.round(v / step) * step);
}

function setPointerFromEvent(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}

// Cached list of visible pickable meshes (rebuilt only on scene mutations!)
let cachedPickMeshes = null;
function invalidatePickCache() {
  cachedPickMeshes = null;
}

function getVisiblePartMeshes() {
  if (cachedPickMeshes) return cachedPickMeshes;
  const arr = [];
  for (const grp of meshMap.values()) {
    if (!grp.visible) continue;
    grp.traverse((obj) => {
      if (obj.isMesh) arr.push(obj);
    });
  }
  cachedPickMeshes = arr;
  return arr;
}

function updateGhostFromPointer(e) {
  if (state.mode !== 'place' || !ghostGroup) return;
  setPointerFromEvent(e);
  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(getVisiblePartMeshes(), false);
  if (hits.length > 0 && !e.altKey) {
    const hit = hits[0];
    const normal = hit.face
      ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
      : new THREE.Vector3(0, 1, 0);
    const offset = hit.point.clone().addScaledVector(normal, STUD * 0.5);
    state.ghostPos = [snapVal(offset.x), snapYVal(offset.y), snapVal(offset.z)];
  } else {
    snapPlane.constant = -(state.layerY - 4);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(snapPlane, pt)) {
      state.ghostPos = [snapVal(pt.x), state.layerY, snapVal(pt.z)];
    }
  }
  ghostGroup.position.set(...state.ghostPos);
  requestRender();
}

// Mouse Interaction (rAF-throttled ghost raycasting!)
let pointerDownPos = null;
let pendingMoveEvent = null;
let moveRafScheduled = false;

renderer.domElement.addEventListener('pointerenter', () => {
  state.pointerInViewport = true;
  updateGhostVisibility();
});

renderer.domElement.addEventListener('pointerleave', () => {
  state.pointerInViewport = false;
  pendingMoveEvent = null;
  updateGhostVisibility();
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (!state.pointerInViewport) {
    state.pointerInViewport = true;
    updateGhostVisibility();
  }
  if (state.mode === 'place' && !pointerDownPos) {
    pendingMoveEvent = e;
    if (!moveRafScheduled) {
      moveRafScheduled = true;
      requestAnimationFrame(() => {
        moveRafScheduled = false;
        if (pendingMoveEvent && state.mode === 'place' && !pointerDownPos) {
          updateGhostFromPointer(pendingMoveEvent);
          pendingMoveEvent = null;
        }
      });
    }
  }
});

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || gizmoDragging) return;
  pointerDownPos = { x: e.clientX, y: e.clientY };
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (e.button !== 0 || !pointerDownPos || gizmoDragging) {
    pointerDownPos = null;
    return;
  }
  const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  pointerDownPos = null;
  if (dist > 6) return; // was an orbit/pan drag, not a click

  if (state.mode === 'place') {
    updateGhostFromPointer(e);
    const def = PARTS_BY_ID[state.activePartId];
    if (!def) return;
    const col = def.colorable ? state.activeColor : def.defaultColor;
    const created = addItem(state.activePartId, state.ghostPos, state.ghostRot, col);
    setStatus(`Đã đặt ${def.name} tại (${created.pos[0]}, ${created.pos[1]}, ${created.pos[2]}) mm`);
    return;
  }

  setPointerFromEvent(e);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(getVisiblePartMeshes(), false);

  if (state.mode === 'delete') {
    if (hits.length > 0) {
      const id = hits[0].object.userData.itemId;
      const item = state.items.find((x) => x.id === id);
      const def = item ? PARTS_BY_ID[item.partId] : null;
      deleteItems(new Set([id]));
      setStatus(`Đã xóa ${def ? def.name : 'linh kiện'}`);
    }
    return;
  }

  if (state.mode === 'select') {
    if (hits.length > 0) {
      const id = hits[0].object.userData.itemId;
      if (e.shiftKey) {
        if (state.selectedIds.has(id)) state.selectedIds.delete(id);
        else state.selectedIds.add(id);
      } else {
        state.selectedIds = new Set([id]);
      }
      if (state.selectedIds.size === 1) {
        const onlyId = [...state.selectedIds][0];
        const it = state.items.find((x) => x.id === onlyId);
        const def = it ? PARTS_BY_ID[it.partId] : null;
        setStatus(`Đang chọn: ${def ? def.name : ''} — Kéo mũi tên X/Y/Z hoặc bấm R/T/F/M/D`);
      } else {
        setStatus(`Đang chọn ${state.selectedIds.size} linh kiện — Kéo mũi tên hoặc dùng M (Đối xứng) / D (Nhân đôi)`);
      }
    } else if (!e.shiftKey) {
      state.selectedIds.clear();
      setStatus('Đã bỏ chọn');
    }
    updateSelectionUI();
  }
});

// ==================== UI RENDERING ====================
const statusEl = document.getElementById('status-msg');
function setStatus(msg) {
  statusEl.textContent = msg;
}

function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  viewport.className = `mode-${mode}`;
  updateGhostVisibility();
  if (mode !== 'select') {
    state.selectedIds.clear();
    updateSelectionUI();
  } else {
    syncGizmoAttachment();
  }
  if (mode === 'place') {
    setStatus(`Chế độ Đặt: click lên lưới hoặc mặt thanh khác để gắn ${PARTS_BY_ID[state.activePartId]?.name || ''}`);
  } else if (mode === 'select') {
    setStatus('Chế độ Chọn: click linh kiện để kéo trực tiếp theo trục X/Y/Z • Shift+Click chọn nhiều món');
  } else {
    setStatus('Chế độ Xóa nhanh: click vào linh kiện để xóa (Cmd+Z hoàn tác)');
  }
}

function updateLayerBadge() {
  document.getElementById('layer-badge').textContent = `Y: ${state.layerY} mm`;
  layerPlane.position.y = state.layerY - 4 + 0.12;
  layerPlane.visible = state.layerY > 4;
  requestRender();
}

// Presets
const presetSelect = document.getElementById('preset-select');
PRESETS.forEach((p) => {
  const opt = document.createElement('option');
  opt.value = p.id;
  opt.textContent = p.name;
  presetSelect.appendChild(opt);
});

function loadPreset(presetId) {
  const preset = PRESETS.find((p) => p.id === presetId);
  if (!preset) return;
  snapshotForUndo();
  state.selectedIds.clear();
  state.stepsMeta = preset.steps ? [...preset.steps] : [];
  state.currentStep = 1;
  restoreItems(preset.items, true);
  fitCameraToModel();
  setStatus(`Đã tải mẫu: ${preset.name} (${preset.items.length} linh kiện)`);
}
presetSelect.addEventListener('change', (e) => loadPreset(e.target.value));

// Color Swatches
const swatchesEl = document.getElementById('color-swatches');
const colorNameEl = document.getElementById('active-color-name');
function renderSwatches() {
  swatchesEl.innerHTML = '';
  LEGO_COLORS.forEach((c) => {
    const btn = document.createElement('button');
    btn.className = 'swatch' + (c.hex === state.activeColor ? ' active' : '');
    btn.style.background = c.hex;
    btn.title = c.name;
    btn.addEventListener('click', () => {
      state.activeColor = c.hex;
      colorNameEl.textContent = c.name;
      renderSwatches();
      rebuildGhost();
      if (state.selectedIds.size > 0) {
        snapshotForUndo();
        for (const id of state.selectedIds) {
          const it = state.items.find((x) => x.id === id);
          const def = it ? PARTS_BY_ID[it.partId] : null;
          if (def && def.colorable) updateItemTransform(id, null, null, c.hex, false);
        }
      }
    });
    swatchesEl.appendChild(btn);
  });
}

// Categories & Parts Grid
const catTabsEl = document.getElementById('category-tabs');
const partsGridEl = document.getElementById('parts-grid');
const partCountBadgeEl = document.getElementById('part-count-badge');

function renderCategories() {
  catTabsEl.innerHTML = '';
  CATEGORIES.forEach((cat) => {
    const btn = document.createElement('button');
    btn.className = 'cat-tab' + (cat.id === state.activeCategory ? ' active' : '');
    btn.textContent = cat.label;
    btn.addEventListener('click', () => {
      state.activeCategory = cat.id;
      renderCategories();
      renderPartsGrid();
    });
    catTabsEl.appendChild(btn);
  });
}

function renderPartsGrid() {
  const q = state.searchQuery.trim().toLowerCase();
  const list = PART_CATALOG.filter((p) => {
    if (q) {
      return (
        p.name.toLowerCase().includes(q) ||
        p.sizeLabel.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    }
    return p.category === state.activeCategory;
  });

  partCountBadgeEl.textContent = `${PART_CATALOG.length} món`;
  partsGridEl.innerHTML = '';

  list.forEach((p) => {
    const card = document.createElement('div');
    card.className = 'part-card' + (p.id === state.activePartId ? ' active' : '');
    card.innerHTML = `
      ${getPartSvg(p)}
      <div class="part-name">${p.name}</div>
      <div class="part-size">${p.sizeLabel}</div>
    `;
    card.addEventListener('click', () => {
      state.activePartId = p.id;
      if (state.mode !== 'place') setMode('place');
      renderPartsGrid();
      rebuildGhost();
      setStatus(`Đã chọn ${p.name} (${p.sizeLabel}) — Click lên lưới 3D để đặt`);
    });
    partsGridEl.appendChild(card);
  });
}

document.getElementById('part-search').addEventListener('input', (e) => {
  state.searchQuery = e.target.value;
  renderPartsGrid();
});

// Inspector Panel
const inspectorEl = document.getElementById('inspector-body');
const selCountBadge = document.getElementById('sel-count-badge');

function updateInspectorValuesOnly() {
  if (state.selectedIds.size !== 1) return;
  const id = [...state.selectedIds][0];
  const item = state.items.find((x) => x.id === id);
  if (!item) return;
  const ix = document.getElementById('inp-x');
  const iy = document.getElementById('inp-y');
  const iz = document.getElementById('inp-z');
  if (ix) ix.value = item.pos[0];
  if (iy) iy.value = item.pos[1];
  if (iz) iz.value = item.pos[2];
}

function updateInspector() {
  const count = state.selectedIds.size;
  selCountBadge.hidden = count === 0;
  selCountBadge.textContent = `${count} món`;

  if (count === 0) {
    inspectorEl.innerHTML = `<div class="empty-hint">Chuyển sang <b>Chọn (2)</b> rồi bấm linh kiện để kéo trực tiếp bằng mũi tên 3D, xoay 90°, đối xứng X hoặc <b>Shift+Click</b> chọn nhiều món.</div>`;
    return;
  }

  if (count > 1) {
    inspectorEl.innerHTML = `
      <div>
        <div class="insp-title">Nhóm ${count} linh kiện</div>
        <div class="insp-sub">Kéo mũi tên X/Y/Z trên sàn 3D để di chuyển cả nhóm</div>
      </div>
      <div class="insp-actions">
        <button id="insp-rot-y" class="btn-small">↻ Y +90°</button>
        <button id="insp-rot-x" class="btn-small">↻ X +90°</button>
        <button id="insp-rot-z" class="btn-small">↻ Z +90°</button>
      </div>
      <div class="insp-actions two-col">
        <button id="insp-mirror" class="btn-small">⇄ Đối xứng X (M)</button>
        <button id="insp-dup" class="btn-small">⧉ Nhân đôi (D)</button>
        <button id="insp-hide" class="btn-small">👁 Ẩn nhóm (H)</button>
        <button id="insp-del" class="btn-small danger">✕ Xóa (${count})</button>
      </div>
    `;
    bindGroupInspectorButtons();
    return;
  }

  const onlyId = [...state.selectedIds][0];
  const item = state.items.find((x) => x.id === onlyId);
  if (!item) return;
  const def = PARTS_BY_ID[item.partId];

  inspectorEl.innerHTML = `
    <div>
      <div class="insp-title">${def.name}</div>
      <div class="insp-sub">${def.sizeLabel} • #${item.id}</div>
    </div>
    <div class="insp-grid">
      <div class="insp-field"><label>X (mm)</label><input id="inp-x" type="number" step="${state.snapStep}" value="${item.pos[0]}" /></div>
      <div class="insp-field"><label>Y (mm)</label><input id="inp-y" type="number" step="${state.snapStep}" value="${item.pos[1]}" /></div>
      <div class="insp-field"><label>Z (mm)</label><input id="inp-z" type="number" step="${state.snapStep}" value="${item.pos[2]}" /></div>
    </div>
    <div class="insp-grid">
      <div class="insp-field"><label>Xoay X°</label><input id="inp-rx" type="number" step="90" value="${item.rot[0]}" /></div>
      <div class="insp-field"><label>Xoay Y°</label><input id="inp-ry" type="number" step="90" value="${item.rot[1]}" /></div>
      <div class="insp-field"><label>Xoay Z°</label><input id="inp-rz" type="number" step="90" value="${item.rot[2]}" /></div>
    </div>
    <div class="insp-actions">
      <button id="insp-rot-y" class="btn-small">↻ Y +90°</button>
      <button id="insp-rot-x" class="btn-small">↻ X +90°</button>
      <button id="insp-rot-z" class="btn-small">↻ Z +90°</button>
    </div>
    <div class="insp-actions two-col">
      <button id="insp-mirror" class="btn-small">⇄ Đối xứng X (M)</button>
      <button id="insp-dup" class="btn-small">⧉ Nhân đôi (D)</button>
      <button id="insp-hide" class="btn-small">👁 Ẩn (H)</button>
      <button id="insp-del" class="btn-small danger">✕ Xóa (Del)</button>
    </div>
  `;

  const bindNum = (id, cb) => {
    document.getElementById(id).addEventListener('change', (e) => {
      const v = parseFloat(e.target.value);
      if (!Number.isNaN(v)) cb(v);
    });
  };
  bindNum('inp-x', (v) => updateItemTransform(item.id, [v, item.pos[1], item.pos[2]], null));
  bindNum('inp-y', (v) => updateItemTransform(item.id, [item.pos[0], v, item.pos[2]], null));
  bindNum('inp-z', (v) => updateItemTransform(item.id, [item.pos[0], item.pos[1], v], null));
  bindNum('inp-rx', (v) => updateItemTransform(item.id, null, [v, item.rot[1], item.rot[2]]));
  bindNum('inp-ry', (v) => updateItemTransform(item.id, null, [item.rot[0], v, item.rot[2]]));
  bindNum('inp-rz', (v) => updateItemTransform(item.id, null, [item.rot[0], item.rot[1], v]));
  bindGroupInspectorButtons();
}

function bindGroupInspectorButtons() {
  document.getElementById('insp-rot-y')?.addEventListener('click', () => rotateActive(1));
  document.getElementById('insp-rot-x')?.addEventListener('click', () => rotateActive(0));
  document.getElementById('insp-rot-z')?.addEventListener('click', () => rotateActive(2));
  document.getElementById('insp-mirror')?.addEventListener('click', mirrorSelectedX);
  document.getElementById('insp-dup')?.addEventListener('click', duplicateSelected);
  document.getElementById('insp-hide')?.addEventListener('click', hideSelected);
  document.getElementById('insp-del')?.addEventListener('click', () => deleteItems(new Set(state.selectedIds)));
}

// Live BOM & Dimensions
const bomListEl = document.getElementById('bom-list');
const bomTotalEl = document.getElementById('bom-total');
const dimsBoxEl = document.getElementById('dims-box');

function updateBOM() {
  const activeItems = state.stepMode
    ? state.items.filter((it) => getItemStep(it) === state.currentStep)
    : state.items;

  bomTotalEl.textContent = state.stepMode
    ? `Bước ${state.currentStep}: ${activeItems.length} món`
    : `${state.items.length} món`;

  const counts = new Map();
  for (const it of activeItems) {
    const def = PARTS_BY_ID[it.partId];
    if (!def) continue;
    const key = def.colorable ? `${it.partId}|${it.color}` : it.partId;
    const entry = counts.get(key) || {
      name: def.name,
      color: def.colorable ? it.color : def.defaultColor,
      qty: 0,
    };
    entry.qty++;
    counts.set(key, entry);
  }

  if (counts.size === 0) {
    bomListEl.innerHTML = `<div class="empty-hint">Chưa có linh kiện nào${state.stepMode ? ' ở bước này' : ' trên bàn'}.</div>`;
    return;
  }

  const rows = [...counts.values()].sort((a, b) => b.qty - a.qty);
  const hdr = state.stepMode
    ? `<div class="bom-step-hdr">Cần lấy cho Bước ${state.currentStep} (${activeItems.length}/${state.items.length} món)</div>`
    : '';
  bomListEl.innerHTML =
    hdr +
    rows
      .map(
        (r) => `
      <div class="bom-row">
        <div class="bom-left">
          <span class="bom-dot" style="background:${r.color}"></span>
          <span class="bom-name">${r.name}</span>
        </div>
        <span class="bom-qty">×${r.qty}</span>
      </div>`
      )
      .join('');
}

// ==================== STEP-BY-STEP BUILD GUIDE ====================
const stepBarEl = document.getElementById('step-guide-bar');
const stepBtnToolbar = document.getElementById('btn-steps');
const stepCounterEl = document.getElementById('step-counter');
const stepPillsEl = document.getElementById('step-pills');
const stepTitleEl = document.getElementById('step-title');
const stepTipEl = document.getElementById('step-tip');
const stepSolidBtn = document.getElementById('step-solid');
const stepIsolateBtn = document.getElementById('step-isolate');

function renderStepBar() {
  stepBtnToolbar.classList.toggle('active', state.stepMode);
  stepBarEl.hidden = !state.stepMode;
  if (!state.stepMode) return;

  const steps = getEffectiveStepsMeta();
  const total = Math.max(1, steps.length);
  if (state.currentStep > total) state.currentStep = total;
  if (state.currentStep < 1) state.currentStep = 1;

  const cur = steps[state.currentStep - 1] || {
    step: state.currentStep,
    title: `Bước ${state.currentStep}`,
    tip: '',
  };
  stepCounterEl.textContent = `Bước ${state.currentStep} / ${total}`;
  stepTitleEl.textContent = `${cur.step}. ${cur.title}`;
  stepTipEl.textContent = cur.tip;
  stepSolidBtn.classList.toggle('active', !state.stepIsolate && state.stepSolidPrev);
  stepSolidBtn.textContent = !state.stepIsolate && state.stepSolidPrev ? '◉ Đang hiện rõ' : '◉ Hiện rõ cụm cũ';
  stepIsolateBtn.classList.toggle('active', state.stepIsolate);
  stepIsolateBtn.textContent = state.stepIsolate ? '◎ Đang tách cụm' : '◎ Chỉ cụm này';

  stepPillsEl.innerHTML = '';
  steps.forEach((st) => {
    const b = document.createElement('button');
    b.className =
      'step-pill' +
      (st.step === state.currentStep ? ' active' : st.step < state.currentStep ? ' done' : '');
    b.textContent = String(st.step);
    b.title = `${st.step}. ${st.title}`;
    b.addEventListener('click', () => setBuildStep(st.step));
    stepPillsEl.appendChild(b);
  });
}

function setBuildStep(stepNum, autoFit = false) {
  const steps = getEffectiveStepsMeta();
  const total = Math.max(1, steps.length);
  state.currentStep = Math.max(1, Math.min(total, stepNum));
  refreshXrayAll();
  renderStepBar();
  updateBOM();
  updateDimensions();
  if (autoFit) fitCameraToModel();
  const cur = steps[state.currentStep - 1];
  setStatus(`Bước ${state.currentStep}/${total}: ${cur ? cur.title : ''}`);
}

function toggleStepMode(forceVal = null) {
  const next = forceVal !== null ? forceVal : !state.stepMode;
  if (next && state.items.length === 0) {
    setStatus('Bàn đang trống — hãy tải 1 mẫu trước khi mở hướng dẫn từng bước');
    return;
  }
  state.stepMode = next;
  if (state.stepMode) {
    state.selectedIds.clear();
    updateSelectionUI();
    setBuildStep(state.currentStep, false);
  } else {
    refreshXrayAll();
    renderStepBar();
    updateBOM();
    updateDimensions();
    setStatus('Đã thoát chế độ từng bước — hiển thị toàn bộ mô hình');
  }
}

stepBtnToolbar.addEventListener('click', () => toggleStepMode());
document.getElementById('step-prev').addEventListener('click', () => setBuildStep(state.currentStep - 1));
document.getElementById('step-next').addEventListener('click', () => setBuildStep(state.currentStep + 1));
document.getElementById('step-close').addEventListener('click', () => toggleStepMode(false));
stepSolidBtn.addEventListener('click', () => {
  if (state.stepIsolate) {
    state.stepIsolate = false;
    state.stepSolidPrev = true;
  } else {
    state.stepSolidPrev = !state.stepSolidPrev;
  }
  refreshXrayAll();
  renderStepBar();
  updateDimensions();
  setStatus(
    state.stepSolidPrev
      ? `Đang hiện rõ 100% Bước 1 → ${state.currentStep} (không làm mờ cụm cũ)`
      : `Đang hiện tích lũy Bước 1 → ${state.currentStep} (bước cũ làm mờ để dễ căn lỗ)`
  );
});
stepIsolateBtn.addEventListener('click', () => {
  state.stepIsolate = !state.stepIsolate;
  refreshXrayAll();
  renderStepBar();
  updateDimensions();
  setStatus(
    state.stepIsolate
      ? `Đang tách riêng cụm Bước ${state.currentStep} để soi 360°`
      : state.stepSolidPrev
        ? `Đang hiện rõ 100% Bước 1 → ${state.currentStep}`
        : `Đang hiện tích lũy Bước 1 → ${state.currentStep} (bước cũ làm mờ để dễ căn lỗ)`
  );
});

function updateDimensions() {
  const visibleGroups = [...meshMap.values()].filter((g) => g.visible);
  if (visibleGroups.length === 0) {
    dimsBoxEl.innerHTML = `0 × 0 × 0 mm<br><span style="color:#8b9bb4">0 × 0 × 0 studs</span>`;
    return;
  }
  const box = new THREE.Box3();
  for (const grp of visibleGroups) box.expandByObject(grp);
  const size = new THREE.Vector3();
  box.getSize(size);
  const sx = Math.round(size.x);
  const sy = Math.round(size.y);
  const sz = Math.round(size.z);
  dimsBoxEl.innerHTML = `Rộng X: <b>${sx}</b> mm • Cao Y: <b>${sy}</b> mm • Dài Z: <b>${sz}</b> mm<br><span style="color:#8b9bb4">≈ ${(sx / STUD).toFixed(1)} × ${(sy / STUD).toFixed(1)} × ${(sz / STUD).toFixed(1)} studs</span>`;
}

// ==================== ACTIONS & SHORTCUTS ====================
function duplicateSelected() {
  if (state.selectedIds.size === 0) return;
  snapshotForUndo();
  const newSel = new Set();
  for (const id of state.selectedIds) {
    const it = state.items.find((x) => x.id === id);
    if (!it) continue;
    const dup = addItem(
      it.partId,
      [it.pos[0] + state.snapStep, it.pos[1], it.pos[2]],
      it.rot,
      it.color,
      false
    );
    newSel.add(dup.id);
  }
  state.selectedIds = newSel;
  updateSelectionUI();
  setStatus(`Đã nhân đôi ${newSel.size} linh kiện`);
}

function mirrorSelectedX() {
  if (state.selectedIds.size === 0) return;
  snapshotForUndo();
  const newSel = new Set();
  for (const id of state.selectedIds) {
    const it = state.items.find((x) => x.id === id);
    if (!it) continue;
    const mPos = [-it.pos[0], it.pos[1], it.pos[2]];
    const mRot = [it.rot[0], (180 - it.rot[1] + 360) % 360, it.rot[2]];
    const dup = addItem(it.partId, mPos, mRot, it.color, false);
    newSel.add(dup.id);
  }
  state.selectedIds = newSel;
  updateSelectionUI();
  setStatus(`Đã tạo bản đối xứng qua trục X (${newSel.size} linh kiện)`);
}

function hideSelected() {
  if (state.selectedIds.size === 0) return;
  snapshotForUndo();
  const count = state.selectedIds.size;
  for (const id of state.selectedIds) {
    const it = state.items.find((x) => x.id === id);
    const grp = meshMap.get(id);
    if (it && grp) {
      it.hidden = true;
      grp.visible = false;
    }
  }
  state.selectedIds.clear();
  invalidatePickCache();
  updateSelectionUI();
  updateDimensions();
  updateUnhideButton();
  markShadowsDirty();
  persistToLocalStorage();
  setStatus(`Đã ẩn ${count} linh kiện — Bấm "👁 Hiện lại" góc trên phải để hiện`);
}

function unhideAll() {
  snapshotForUndo();
  for (const it of state.items) {
    it.hidden = false;
    applyVisualStateToItem(it);
  }
  invalidatePickCache();
  updateUnhideButton();
  updateDimensions();
  markShadowsDirty();
  persistToLocalStorage();
  setStatus('Đã hiện lại toàn bộ linh kiện');
}

function rotateActive(axisIdx) {
  if (state.mode === 'place') {
    state.ghostRot[axisIdx] = (state.ghostRot[axisIdx] + 90) % 360;
    if (ghostGroup) {
      ghostGroup.rotation.set(
        state.ghostRot[0] * DEG,
        state.ghostRot[1] * DEG,
        state.ghostRot[2] * DEG
      );
      requestRender();
    }
    setStatus(`Góc đặt: X=${state.ghostRot[0]}° Y=${state.ghostRot[1]}° Z=${state.ghostRot[2]}°`);
  } else if (state.selectedIds.size > 0) {
    snapshotForUndo();
    for (const id of state.selectedIds) {
      const it = state.items.find((x) => x.id === id);
      if (!it) continue;
      const r = [...it.rot];
      r[axisIdx] = (r[axisIdx] + 90) % 360;
      updateItemTransform(it.id, null, r, null, false);
    }
  }
}

function nudgeSelected(dx, dy, dz) {
  if (state.selectedIds.size === 0) return;
  snapshotForUndo();
  for (const id of state.selectedIds) {
    const it = state.items.find((x) => x.id === id);
    if (!it) continue;
    updateItemTransform(it.id, [it.pos[0] + dx, it.pos[1] + dy, it.pos[2] + dz], null, null, false);
  }
}

function undo() {
  if (state.undoStack.length === 0) return;
  state.redoStack.push(JSON.stringify(state.items));
  const prev = JSON.parse(state.undoStack.pop());
  restoreItems(prev);
  setStatus('Đã hoàn tác');
}

function redo() {
  if (state.redoStack.length === 0) return;
  state.undoStack.push(JSON.stringify(state.items));
  const next = JSON.parse(state.redoStack.pop());
  restoreItems(next);
  setStatus('Đã làm lại');
}

function fitCameraToModel() {
  const visibleGroups = [...meshMap.values()].filter((g) => g.visible);
  if (visibleGroups.length === 0) {
    camera.position.set(170, 145, 210);
    controls.target.set(0, 32, 0);
    controls.update();
    return;
  }
  const box = new THREE.Box3();
  for (const grp of visibleGroups) box.expandByObject(grp);
  if (state.showPhoneRef) box.expandByObject(phoneRefGroup);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z, 80);
  controls.target.copy(center);
  camera.position.set(center.x + maxDim * 1.15, center.y + maxDim * 0.9, center.z + maxDim * 1.35);
  controls.update();
  requestRender(12);
}

function setCameraView(view) {
  const target = controls.target.clone();
  const dist = Math.max(camera.position.distanceTo(target), 180);
  if (view === 'iso') camera.position.set(target.x + dist * 0.62, target.y + dist * 0.52, target.z + dist * 0.72);
  else if (view === 'front') camera.position.set(target.x, target.y + 10, target.z + dist);
  else if (view === 'side') camera.position.set(target.x + dist, target.y + 10, target.z);
  else if (view === 'top') camera.position.set(target.x, target.y + dist, target.z + 0.1);
  else if (view === 'fit') {
    fitCameraToModel();
    return;
  }
  controls.update();
  requestRender(12);
}

const themeBtn = document.getElementById('btn-theme');
function toggleTheme() {
  state.lightTheme = !state.lightTheme;
  if (state.lightTheme) {
    scene.background = new THREE.Color('#98a4b5');
    groundMat.color.set('#8894a6');
    hemiLight.intensity = 0.95;
    scene.environmentIntensity = 0.48;
    renderer.toneMappingExposure = 0.96;
    themeBtn.classList.add('active');
    themeBtn.textContent = '🌙 Nền tối';
    setStatus('Đã chuyển nền Xám dịu (Neutral CAD)');
  } else {
    scene.background = new THREE.Color('#273244');
    groundMat.color.set('#2f3b4f');
    hemiLight.intensity = 1.05;
    scene.environmentIntensity = 0.58;
    renderer.toneMappingExposure = 1.02;
    themeBtn.classList.remove('active');
    themeBtn.textContent = '☀ Nền xám';
    setStatus('Đã chuyển nền Tối dịu');
  }
  rebuildGrids();
  requestRender();
}

// Toolbar Listeners
document.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => setMode(btn.dataset.mode));
});
document.querySelectorAll('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => setCameraView(btn.dataset.cam));
});
document.getElementById('btn-unhide-all').addEventListener('click', unhideAll);

const snapBtn = document.getElementById('btn-snap');
function cycleSnap() {
  state.snapStep = state.snapStep === 8 ? 4 : state.snapStep === 4 ? 2 : 8;
  snapBtn.innerHTML = `⊞ Lưới: <b>${state.snapStep} mm</b>`;
  transformControls.setTranslationSnap(state.snapStep);
  setStatus(`Bước bắt lưới: ${state.snapStep} mm (${state.snapStep / 8} stud)`);
}
snapBtn.addEventListener('click', cycleSnap);

document.getElementById('btn-layer-up').addEventListener('click', () => {
  state.layerY += state.snapStep;
  updateLayerBadge();
});
document.getElementById('btn-layer-down').addEventListener('click', () => {
  state.layerY = Math.max(4, state.layerY - state.snapStep);
  updateLayerBadge();
});

const spinBtn = document.getElementById('btn-spin');
function toggleSpin() {
  state.spinning = !state.spinning;
  spinBtn.classList.toggle('running', state.spinning);
  spinBtn.innerHTML = state.spinning ? '⏸ Dừng' : '▶ Quay thử';
  setStatus(state.spinning ? 'Đang chạy thử quay bánh răng & bánh xe' : 'Đã dừng chạy thử');
  if (state.spinning) requestRender();
}
spinBtn.addEventListener('click', toggleSpin);

const xrayBtn = document.getElementById('btn-xray');
function toggleXray() {
  state.xray = !state.xray;
  xrayBtn.classList.toggle('active', state.xray);
  refreshXrayAll();
  setStatus(state.xray ? 'X-Ray BẬT: Làm mờ thanh khung để soi động cơ' : 'X-Ray TẮT');
}
xrayBtn.addEventListener('click', toggleXray);

const phoneBtn = document.getElementById('btn-phone');
phoneBtn.addEventListener('click', () => {
  state.showPhoneRef = !state.showPhoneRef;
  phoneBtn.classList.toggle('active', state.showPhoneRef);
  phoneRefGroup.visible = state.showPhoneRef;
  markShadowsDirty();
  setStatus(state.showPhoneRef ? 'Đã bật Galaxy S26 Ultra (163.6×78.1 mm) 1:1' : 'Đã ẩn thước Galaxy S26 Ultra');
});

themeBtn.addEventListener('click', toggleTheme);
document.getElementById('btn-undo').addEventListener('click', undo);
document.getElementById('btn-redo').addEventListener('click', redo);

document.getElementById('btn-clear').addEventListener('click', () => {
  if (state.items.length === 0) return;
  snapshotForUndo();
  state.selectedIds.clear();
  restoreItems([]);
  presetSelect.value = 'empty';
  setStatus('Đã xóa sạch bàn (Cmd+Z để hoàn tác)');
});

document.getElementById('btn-save').addEventListener('click', () => {
  const payload = {
    version: 2,
    ...(state.stepsMeta.length > 0 ? { steps: state.stepsMeta } : {}),
    items: state.items,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `technic-model-${Date.now()}.json`;
  a.click();
  setStatus('Đã xuất file mô hình .json (kèm danh sách bước lắp)');
});

const fileInput = document.getElementById('file-input');
document.getElementById('btn-load').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const items = Array.isArray(parsed) ? parsed : parsed.items;
      if (!Array.isArray(items)) throw new Error('Invalid format');
      snapshotForUndo();
      state.selectedIds.clear();
      state.stepsMeta = Array.isArray(parsed.steps) ? parsed.steps : [];
      state.currentStep = 1;
      restoreItems(items);
      fitCameraToModel();
      setStatus(`Đã mở ${file.name} (${items.length} linh kiện)`);
    } catch {
      setStatus('Lỗi: File JSON không hợp lệ');
    }
  };
  reader.readAsText(file);
  fileInput.value = '';
});

document.getElementById('btn-mujoco').addEventListener('click', () => {
  if (state.items.length === 0) {
    setStatus('Bàn đang trống — chưa có gì để xuất sang MuJoCo');
    return;
  }
  const xml = exportToMuJoCoXML(state.items, meshMap);
  const blob = new Blob([xml], { type: 'application/xml' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `technic-mujoco-${Date.now()}.xml`;
  a.click();
  setStatus('Đã xuất MuJoCo .xml — chạy bằng: mjpython -m mujoco.viewer --mjcf=<file.xml>');
});

document.getElementById('btn-shot').addEventListener('click', () => {
  renderer.render(scene, camera);
  const a = document.createElement('a');
  a.href = renderer.domElement.toDataURL('image/png');
  a.download = `technic-studio-${Date.now()}.png`;
  a.click();
  setStatus('Đã tải ảnh chụp PNG');
});

// Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }

  const key = e.key.toLowerCase();
  if (e.key === 'Escape') {
    if (state.mode !== 'select') {
      setMode('select');
    } else if (state.selectedIds.size > 0) {
      state.selectedIds.clear();
      updateSelectionUI();
      setStatus('Đã bỏ chọn');
    }
    return;
  }
  if (key === '1') setMode('place');
  else if (key === '2') setMode('select');
  else if (key === '3') setMode('delete');
  else if (key === 'r') rotateActive(1);
  else if (key === 't') rotateActive(0);
  else if (key === 'f') rotateActive(2);
  else if (key === 'g') cycleSnap();
  else if (key === 'x') toggleXray();
  else if (key === 'b') toggleStepMode();
  else if (e.key === '[' && state.stepMode) setBuildStep(state.currentStep - 1);
  else if (e.key === ']' && state.stepMode) setBuildStep(state.currentStep + 1);
  else if (key === 'l') toggleTheme();
  else if (key === 'm') mirrorSelectedX();
  else if (key === 'h') hideSelected();
  else if (key === 'd') duplicateSelected();
  else if (key === ' ') {
    e.preventDefault();
    toggleSpin();
  } else if (key === 'w' || e.key === 'PageUp') {
    if (state.mode === 'select' && state.selectedIds.size > 0) nudgeSelected(0, state.snapStep, 0);
    else {
      state.layerY += state.snapStep;
      updateLayerBadge();
    }
  } else if (key === 's' || e.key === 'PageDown') {
    if (state.mode === 'select' && state.selectedIds.size > 0) nudgeSelected(0, -state.snapStep, 0);
    else {
      state.layerY = Math.max(4, state.layerY - state.snapStep);
      updateLayerBadge();
    }
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (state.selectedIds.size > 0) deleteItems(new Set(state.selectedIds));
  } else if (state.selectedIds.size > 0 && e.key.startsWith('Arrow')) {
    e.preventDefault();
    const step = state.snapStep;
    if (e.key === 'ArrowLeft') nudgeSelected(-step, 0, 0);
    else if (e.key === 'ArrowRight') nudgeSelected(step, 0, 0);
    else if (e.key === 'ArrowUp') nudgeSelected(0, 0, -step);
    else if (e.key === 'ArrowDown') nudgeSelected(0, 0, step);
  }
});

// ==================== RESIZE & ON-DEMAND RENDER LOOP ====================
function onResize() {
  const w = viewport.clientWidth;
  const h = viewport.clientHeight;
  if (w === 0 || h === 0) return;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  requestRender();
}
window.addEventListener('resize', onResize);

let frameCount = 0;

function renderLoop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const moved = controls.update();

  if (state.spinning) {
    for (const item of state.items) {
      if (item.hidden) continue;
      const def = PARTS_BY_ID[item.partId];
      if (!def || !def.spinAxis) continue;
      const grp = meshMap.get(item.id);
      if (!grp || !grp.visible) continue;
      const inner = grp.getObjectByName('spinTarget');
      if (!inner) continue;
      const dir = (Math.round(item.pos[0] / 8) + Math.round(item.pos[2] / 8)) % 2 === 0 ? 1 : -1;
      inner.rotation[def.spinAxis] += dt * (def.spinSpeed || 1.2) * 1.8 * dir;
    }
    renderer.shadowMap.needsUpdate = true;
  }

  renderer.render(scene, camera);
  frameCount++;
  renderRequested = false;

  if (dampingFrames > 0) dampingFrames--;
  if (state.spinning || moved || dampingFrames > 0 || renderRequested || gizmoDragging) {
    requestAnimationFrame(renderLoop);
  } else {
    rafActive = false;
  }
}

// Expose lightweight perf stats for verification
window.__technicPerf = () => ({
  geometries: renderer.info.memory.geometries,
  textures: renderer.info.memory.textures,
  drawCalls: renderer.info.render.calls,
  triangles: renderer.info.render.triangles,
  frameCount,
  rafActive,
});

// ==================== INITIALIZE ====================
renderSwatches();
renderCategories();
renderPartsGrid();
rebuildGhost();
updateLayerBadge();
onResize();

let loadedFromStorage = false;
try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    const parsed = JSON.parse(saved);
    if (Array.isArray(parsed) && parsed.length > 0) {
      restoreItems(parsed, false);
      fitCameraToModel();
      loadedFromStorage = true;
    }
  }
} catch {
  // ignore
}

// Sync stepsMeta if restored model matches the starter preset
if (!loadedFromStorage) {
  loadPreset('ai_bot_2w');
} else {
  const aiPreset = PRESETS.find((p) => p.id === 'ai_bot_2w');
  if (aiPreset && state.items.length === aiPreset.items.length) {
    state.stepsMeta = [...aiPreset.steps];
    // Backfill step tags if saved scene was saved before step tags existed
    if (state.items.every((it) => it.step === undefined)) {
      state.items.forEach((it, idx) => {
        if (aiPreset.items[idx]?.step) it.step = aiPreset.items[idx].step;
      });
    }
  }
}

requestRender(5);
