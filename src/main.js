import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { robotGeometries, zombieGeometries, toonishMaterial, makeBoss, makeSprite, PAL, FONT } from './models.js';
import { createArena, gatePostsGeo, towerGeo, FIELD_W, FORT_Z } from './arena.js';
import { makeLevel } from './levels.js';
import { sfx, unlockAudio, toggleMute, isMuted } from './audio.js';

/* ============================== Renderer ============================== */
/* Phones whose Android System WebView is very old cannot create WebGL2, which the 3D game needs.
   Instead of a blank screen, say so and link to the update. (?nogl2 shows this screen for testing.) */
const HAS_GL2 = !new URLSearchParams(location.search).has('nogl2') && (() => {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
})();
// Old WebViews (Chrome < 87) lack CSS inset and flex gap, so this screen spells both out.
if (!HAS_GL2) {
  const box = document.createElement('div');
  box.setAttribute('role', 'alert');
  box.style.cssText = 'position:fixed;top:0;right:0;bottom:0;left:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:32px;text-align:center;background:#0a5cff;color:#fff;font-family:Nunito,system-ui,sans-serif';
  box.innerHTML = '<div style="font:400 34px Lilita One,system-ui,sans-serif;color:#ffd400;text-shadow:0 3px 0 #14213d">Update needed</div>'
    + '<p style="max-width:300px;margin:14px 0 6px;font-size:16px;line-height:1.5;font-weight:700">This game needs a newer <b>Android System WebView</b>. Update it from the Play Store, then open the game again.</p>'
    + '<a href="https://play.google.com/store/apps/details?id=com.google.android.webview" style="margin-top:8px;padding:14px 26px;border-radius:16px;background:#ffd400;color:#14213d;font-weight:900;font-size:16px;text-decoration:none;box-shadow:0 4px 0 #14213d">Open Play Store</a>';
  document.body.appendChild(box);
  throw new Error('WebGL2 not available');
}
const canvas = document.getElementById('c');
const URLQ = new URLSearchParams(location.search);
const MOBILE = URLQ.has('mobile') || matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
/* Device tiers. Robo Squad has to hold 60 fps on phones like the Oppo F19 (Adreno 610) and budget
   Redmis (Mali-G52 / Adreno 61x) as well as on a Pixel 7, so the renderer picks a tier at start-up
   and then keeps adjusting resolution while you play.
     high: desktop (with bloom) and flagship phones (no bloom) — reflection map, soft 2048 shadows, up to 2x resolution
     mid : recent phones — no bloom, ambient fill instead of the reflection map, 1.0–1.6x resolution
     low : budget phones — as mid, shadows refreshed at 30 Hz, 0.9–1.35x resolution
   ?tier=low|mid|high forces a tier (testing). */
function detectTier() {
  const forced = URLQ.get('tier');
  if (forced === 'low' || forced === 'mid' || forced === 'high') return forced;
  if (!MOBILE) return 'high';
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    gpu = ((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || '').toLowerCase();
  } catch { /* no info: decide from memory / cores */ }
  const adreno = gpu.match(/adreno[^0-9]*(\d{3})/);
  const mali = gpu.match(/mali-([gt])(\d+)/);
  const weakGpu = (adreno && +adreno[1] < 640) || (mali && (mali[1] === 't' || +mali[2] < 77)) || /powervr|sgx|ge8320/.test(gpu);
  const weakDevice = (navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
  // flagship GPUs (Pixel 7+ Mali-G710, Snapdragon 8 Gen 1+ Adreno 730+, Immortalis) get the desktop look: bloom + soft shadows
  const strongGpu = (adreno && +adreno[1] >= 730) || (mali && mali[1] === 'g' && +mali[2] >= 710) || /immortalis|apple/.test(gpu);
  if (strongGpu && !weakDevice) return 'high';
  return weakGpu || weakDevice ? 'low' : 'mid';
}
const TIER = detectTier();
const TIERS = {
  // phones never get bloom: two extra full-screen passes, and the Pixel 7 already looked right without it
  high: { dprMax: 2, dprMin: 1, dprStart: MOBILE ? 1.75 : 2, bloom: !MOBILE, msaa: true, shadowSize: 2048, shadowEvery: 1, soft: true },
  mid: { dprMax: 1.6, dprMin: 1, dprStart: 1.5, bloom: false, msaa: true, shadowSize: 1024, shadowEvery: 1, soft: false },
  // low keeps the same models, shadows and colours; only the starting sharpness is a little lower, and it
  // climbs back up by itself while the phone keeps 60 fps
  low: { dprMax: 1.35, dprMin: 0.9, dprStart: 1.1, bloom: false, msaa: true, shadowSize: 1024, shadowEvery: 2, soft: false },
}[TIER];
const Q = { tier: TIER, mobile: MOBILE, dpr: Math.min(window.devicePixelRatio || 1, TIERS.dprStart), bloom: TIERS.bloom, fps: 0 };
const renderer = new THREE.WebGLRenderer({ canvas, antialias: TIERS.msaa && !TIERS.bloom, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(Q.dpr);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = TIERS.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // refreshed from render() at the tier's rate
renderer.toneMapping = THREE.NoToneMapping; // pure colours

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 700);
/* The room reflection map adds only a faint fill (0.3 × each material's 0.2–0.35) but sampling it costs
   about a third of every frame on phone GPUs. Below the top tier a matching soft ambient light gives the
   same fill for almost nothing. ?env=1 forces the reflection map back for comparison. */
const ambient = new THREE.AmbientLight(0xffffff, 0.3);
let envTex = null;
if (TIER === 'high' || URLQ.get('env') === '1') {
  envTex = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.3;
} else {
  scene.add(ambient);
}
scene.add(new THREE.HemisphereLight(0xffffff, 0xd8b070, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(TIERS.shadowSize);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 26, bottom: -26, near: 1, far: 80 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
sun.position.set(8, 22, -4);
sun.target.position.set(0, 0, -16);
scene.add(sun, sun.target);

let composer = null, bloom = null;
if (Q.bloom) {
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.3, 1.05);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); bloom.resolution.set(w / 2, h / 2); }
  camera.aspect = w / h;
  // keep the field width in view on narrow phones
  const vfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(24.5)) / camera.aspect);
  camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(vfov), 48, 72);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const arena = createArena(scene, { lite: TIER !== 'high' });

/* ============================== Instanced pools ============================== */
const BOT_CAP = TIER === 'high' ? 600 : 380, RED_CAP = 360, PART_CAP = TIER === 'high' ? 900 : TIER === 'mid' ? 500 : 350, PUDDLE_CAP = 80;
const robotGeo = robotGeometries('low');
const botMesh = new THREE.InstancedMesh(robotGeo.body, toonishMaterial({ vertexColors: true, roughness: 0.45 }), BOT_CAP);
const botGlow = new THREE.InstancedMesh(robotGeo.glow,
  new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(3, 3, 3), toneMapped: false }), BOT_CAP);

const zGeo = zombieGeometries('low');
const zGeoHi = zombieGeometries('high'); // the boss is big on screen, keep it detailed
const redBody = new THREE.InstancedMesh(zGeo.body, toonishMaterial({ vertexColors: true }), RED_CAP);
const redAcc = new THREE.InstancedMesh(zGeo.shirt, toonishMaterial({ vertexColors: true }), RED_CAP);
redAcc.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(RED_CAP * 3), 3);
redBody.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(RED_CAP * 3), 3);

const partMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 1), toonishMaterial({ roughness: 0.5 }), PART_CAP);
partMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PART_CAP * 3), 3);
const puddleMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2),
  toonishMaterial({ roughness: 0.3, transparent: true, opacity: 0.85, depthWrite: false }), PUDDLE_CAP);
puddleMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PUDDLE_CAP * 3), 3);

/* Shadow stand-ins. A unit's shadow is a small blob on the sand, so the shadow pass draws a ~50-triangle
   body+head shape instead of the full ~1,700-triangle model. The stand-ins live on layer 1, which only the
   sun's shadow camera sees, and share the real meshes' instance matrices, so they cost no extra CPU. */
const SHADOW_LAYER = 1;
function shadowProxy(src, parts, cap) {
  const geo = mergeGeometries(parts.map(([g, x, y, z, sx = 1, sy = 1, sz = 1]) => g.scale(sx, sy, sz).translate(x, y, z)));
  const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), cap);
  m.instanceMatrix = src.instanceMatrix;
  m.castShadow = true;
  m.layers.set(SHADOW_LAYER);
  return m;
}
const botShadow = shadowProxy(botMesh, [
  [new THREE.BoxGeometry(0.36, 0.22, 0.16), 0, 0.12, 0],
  [new THREE.BoxGeometry(0.5, 0.4, 0.36), 0, 0.47, 0],
  [new THREE.SphereGeometry(0.31, 8, 5), 0, 0.93, 0, 1.05, 0.92, 1],
], BOT_CAP);
const redShadow = shadowProxy(redBody, [
  [new THREE.BoxGeometry(0.4, 0.2, 0.22), 0, 0.1, 0],
  [new THREE.SphereGeometry(0.42, 8, 6), 0, 0.58, 0, 1.15, 1.02, 0.78],
], RED_CAP);
sun.shadow.camera.layers.enable(SHADOW_LAYER);

for (const m of [botMesh, botGlow, redBody, redAcc, partMesh, puddleMesh, botShadow, redShadow]) {
  m.frustumCulled = false;
  m.count = 0;
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(m);
}
const dyn = new THREE.Group();
scene.add(dyn);

/* ============================== Cannon (our own launcher bot) ============================== */
const CANNON_Z = 1.6;
function makeCannon() {
  const g = new THREE.Group();
  const m = c => toonishMaterial({ color: c, roughness: 0.4, metalness: 0.15 });
  const rb = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 3, r);
  const add = (geo, mat, x, y, z, rx = 0, rz = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; g.add(o); return o; };
  const ink = m(PAL.ink), blue = m(PAL.blue), white = m(0xffffff), yel = m(PAL.yellow), steel = m(0x8a98bd);
  for (const s of [-1, 1]) for (const z of [-0.45, 0.45]) {
    add(new THREE.CylinderGeometry(0.32, 0.32, 0.3, 20), ink, s * 0.78, 0.32, z, 0, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.15, 0.15, 0.32, 14), yel, s * 0.79, 0.32, z, 0, Math.PI / 2);
  }
  add(rb(1.4, 0.4, 1.5, 0.12), ink, 0, 0.45, 0);
  add(rb(1.25, 0.6, 1.25, 0.2), blue, 0, 0.9, 0.05);
  add(rb(1.3, 0.1, 1.3, 0.05), yel, 0, 0.66, 0.05);
  const head = new THREE.Group(); head.position.set(0, 1.25, 0); g.add(head);
  const hadd = (geo, mat, x, y, z, rx = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true; head.add(o); return o; };
  hadd(new THREE.SphereGeometry(0.5, 24, 16), white, 0, 0.05, 0.05);
  for (const s of [-1, 1]) {
    hadd(new THREE.CylinderGeometry(0.16, 0.19, 1.0, 16), steel, s * 0.24, 0.1, -0.5, Math.PI / 2);
    hadd(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 16), yel, s * 0.24, 0.1, -0.95, Math.PI / 2);
    hadd(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 16), blue, s * 0.24, 0.1, -0.25, Math.PI / 2);
  }
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 3.2, 4.4), toneMapped: false });
  hadd(new THREE.BoxGeometry(0.5, 0.1, 0.05), glow, 0, 0.18, 0.52);
  g.userData.head = head;
  return g;
}
const cannon = makeCannon();
cannon.position.set(0, 0, CANNON_Z);
scene.add(cannon);

/* gate panel art: chunky blue, white rim, big outlined number */
function gateText(p) {
  if (p.op === 'x') return '×' + p.val;
  if (p.op === '/') return '÷' + p.val;
  return (p.op === '+' ? '+' : '−') + (p.left ?? p.val);
}
function drawPanel(canvas, p) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const bad = p.op === '-' || p.op === '/';
  const spent = (p.op === '-' || p.op === '+') && p.left === 0;
  const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
  rr(6, 6, W - 12, H - 12, 34);
  ctx.fillStyle = spent ? '#9aa7c4' : bad ? '#ff2b4a' : p.op === '+' ? '#00b4ff' : p.val >= 3 ? '#0a4dff' : '#1f7bff'; ctx.fill();
  rr(26, 22, W - 52, H * 0.26, 18); ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fill();
  rr(6, 6, W - 12, H - 12, 34); ctx.lineWidth = 12; ctx.strokeStyle = '#ffffff'; ctx.stroke();
  rr(16, 16, W - 32, H - 32, 26); ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(11,31,102,0.55)'; ctx.stroke();
  const t = gateText(p);
  ctx.font = `170px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = 22; ctx.strokeStyle = '#14213d'; ctx.strokeText(t, W / 2, H / 2 + 10);
  ctx.fillStyle = '#fff'; ctx.fillText(t, W / 2, H / 2 + 10);
}
const postGeo = gatePostsGeo();
const postMat = toonishMaterial({ vertexColors: true, roughness: 0.4 });

/* ============================== Save / upgrades ============================== */
const SAVE_KEY = 'robosquad2-save';
const save = Object.assign({ level: 1, coins: 0, rate: 0, power: 0, mega: 0, stars: {} }, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'));
if (!save.stars || typeof save.stars !== 'object') save.stars = {};
const persist = () => localStorage.setItem(SAVE_KEY, JSON.stringify(save));
const upCost = k => Math.round(150 * Math.pow(1.6, save[k]) / 5) * 5; // 150, 240, 385, 615…
const fireRate = () => 4.2 * (1 + 0.12 * save.rate);         // bots per second
const botPower = () => 1 + 0.25 * save.power;                   // damage on towers
const megaTime = () => 14 / (1 + 0.15 * save.mega);           // seconds of firing to charge
const UP_DESC = {
  rate: () => `${fireRate().toFixed(1)} bots/s`,
  power: () => `Hit x${botPower().toFixed(2)}`,
  mega: () => `Charge ${megaTime().toFixed(1)}s`,
};

/* ============================== Data ============================== */
const RED_TYPES = {
  grunt: { acc: new THREE.Color(0xffffff), speed: 1, hp: 1, bite: 1 },
  runner: { acc: new THREE.Color(PAL.cyan), speed: 1.75, hp: 1, bite: 1 },
  brute: { acc: new THREE.Color(PAL.ink), speed: 0.75, hp: 3, bite: 2 },
  bomber: { acc: new THREE.Color(PAL.orange), speed: 1.2, hp: 1, bite: 2 },
};
const RED = new THREE.Color(PAL.red), BLUE = new THREE.Color(PAL.blue), YEL = new THREE.Color(PAL.yellow), WHITE = new THREE.Color(1, 1, 1);
const BOT_SPEED = 5.4;
const ORANGE = new THREE.Color(PAL.orange);
const rbx = (w, h, d, r = 0.08) => new RoundedBoxGeometry(w, h, d, 3, r);

let G = null;
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3(), tmpC = new THREE.Color();
function setInst(mesh, i, x, y, z, ry, s, rz = 0) {
  tmpQ.setFromEuler(tmpE.set(0, ry, rz));
  tmpM.compose(tmpP.set(x, y, z), tmpQ, tmpS.set(s, s, s));
  mesh.setMatrixAt(i, tmpM);
}

/* spatial grid for reds (linked lists) */
const GX0 = -FIELD_W - 1, GZ0 = FORT_Z - 4, CELL = 1.2;
const GW = Math.ceil((FIELD_W * 2 + 2) / CELL), GH = Math.ceil((CANNON_Z + 4 - GZ0) / CELL);
const gHead = new Int32Array(GW * GH), gNext = new Int32Array(RED_CAP * 2);
const cellOf = (x, z) => {
  const ix = Math.min(GW - 1, Math.max(0, Math.floor((x - GX0) / CELL)));
  const iz = Math.min(GH - 1, Math.max(0, Math.floor((z - GZ0) / CELL)));
  return [ix, iz];
};

/* ============================== Level setup ============================== */
function labelDraw(text, color) {
  return c => {
    const ctx = c.getContext('2d'); ctx.clearRect(0, 0, c.width, c.height);
    ctx.font = `100px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = 18; ctx.strokeStyle = '#14213d'; ctx.strokeText(text, c.width / 2, c.height / 2 + 4);
    ctx.fillStyle = color; ctx.fillText(text, c.width / 2, c.height / 2 + 4);
  };
}
const fmt = v => v >= 1000 ? (v / 1000).toFixed(1) + 'K' : String(Math.ceil(v));

function newGame(levelN = save.level) {
  // free the previous level's meshes on the GPU (geometry, materials, label textures); shared assets stay
  for (const sh of (G && G.shells) || []) if (!sh.done) shellPool.push(sh);
  const keep = new Set([postGeo, postMat, SHELL_GEO.ball, SHELL_GEO.ring, SHELL_MAT, zGeoHi.body, zGeoHi.shirt]);
  for (const sh of shellPool) keep.add(sh.ring.material);
  const freed = new Set();
  while (dyn.children.length) {
    const o = dyn.children.pop();
    o.traverse(c => {
      for (const r of [c.geometry, ...(Array.isArray(c.material) ? c.material : [c.material])]) {
        if (!r || keep.has(r) || freed.has(r)) continue;
        freed.add(r); if (r.map) r.map.dispose(); r.dispose();
      }
    });
  }
  const lv = makeLevel(levelN);
  arena.setTheme(lv.theme);
  G = {
    lv, state: 'ready', t: 0,
    cx: 0, tx: 0, firing: false, fireT: 0, charge: 0,
    bots: [], reds: [], parts: [], puddles: [], pIdx: 0,
    rows: [], towers: [], obstacles: lv.obstacles, boss: null,
    baseHp: 10, baseMax: 10, playT: 0, timeLimit: lv.boss ? 75 : 60, timeUp: false, od: 0, odShown: false, kills: 0, coins: 0, shake: 0, endT: 0, launched: 0, shown: false,
  };
  // gate rows
  lv.rows.forEach(row => {
    const grp = new THREE.Group();
    grp.position.z = row.z;
    const panels = row.panels.map(p => {
      const c = document.createElement('canvas'); c.width = 512; c.height = 300;
      drawPanel(c, p);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.w * 300 / 512),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: false }));
      mesh.position.set(p.x, 0.15 + p.w * 150 / 512, 0);
      mesh.rotation.x = -0.35; // tilt toward the camera so the number reads
      mesh.renderOrder = 2;
      grp.add(mesh);
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(p.x + s * (p.w / 2 + 0.05), 0, 0);
        post.castShadow = true;
        grp.add(post);
      }
      return { ...p, mesh, flash: 0, canvas: c, tex, left: p.val, cnt: 0 };
    });
    dyn.add(grp);
    G.rows.push({ ...row, grp, panels, off: 0 });
  });
  // obstacles: sand-coloured pyramids
  for (const o of lv.obstacles) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(o.r * 1.15, o.r * 1.5, 4), toonishMaterial({ color: 0xd99a4e, flatShading: true }));
    m.position.set(o.x, o.r * 0.75, o.z); m.rotation.y = Math.PI / 4; m.castShadow = true; m.receiveShadow = true;
    dyn.add(m);
  }
  // split-lane divider
  if (lv.divider) {
    const d = lv.divider, len = d.z0 - d.z1;
    const m = new THREE.Mesh(rbx(d.hw * 2, 0.9, len, 0.12), toonishMaterial({ color: PAL.blue, roughness: 0.45 }));
    m.position.set(d.x, 0.45, (d.z0 + d.z1) / 2); m.castShadow = m.receiveShadow = true; dyn.add(m);
    const cap = new THREE.Mesh(rbx(d.hw * 2 + 0.08, 0.14, len + 0.05, 0.05), toonishMaterial({ color: 0x3d8bff, roughness: 0.4 }));
    cap.position.set(d.x, 0.95, (d.z0 + d.z1) / 2); dyn.add(cap);
  }
  // spinning saw arms
  G.saws = lv.saws.map(sw => {
    const g = new THREE.Group(); g.position.set(sw.x, 0, sw.z);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.7, 20), toonishMaterial({ color: PAL.ink, metalness: 0.3, roughness: 0.4 }));
    hub.position.y = 0.35; hub.castShadow = true; g.add(hub);
    const arm = new THREE.Group(); arm.position.y = 0.45; g.add(arm);
    for (let i = 0; i < 8; i++) {
      const seg = new THREE.Mesh(rbx(sw.len * 2 / 8 - 0.04, 0.26, 0.26, 0.06), toonishMaterial({ color: i % 2 ? 0xffffff : PAL.red, roughness: 0.4 }));
      seg.position.x = -sw.len + (i + 0.5) * sw.len * 2 / 8; seg.castShadow = true; arm.add(seg);
    }
    for (const sx of [-1, 1]) {
      const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 10), toonishMaterial({ color: 0xc9d3ea, metalness: 0.6, roughness: 0.25 }));
      blade.position.x = sx * sw.len; arm.add(blade);
    }
    dyn.add(g);
    return { ...sw, arm, ang: Math.random() * 6.28 };
  });
  // mines: red drums with a glowing cap
  G.mines = lv.mines.map(mn => {
    const g = new THREE.Group(); g.position.set(mn.x, 0, mn.z);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.6, 16), toonishMaterial({ color: PAL.red, roughness: 0.4 }));
    drum.position.y = 0.3; drum.castShadow = true; g.add(drum);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.335, 0.335, 0.1, 16), toonishMaterial({ color: PAL.ink }));
    band.position.y = 0.3; g.add(band);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.4, 0.2), toneMapped: false }));
    cap.position.y = 0.64; g.add(cap);
    dyn.add(g);
    return { ...mn, g, cap, alive: true };
  });
  // barricades with their own health
  G.walls = lv.walls.map(w => {
    const g = new THREE.Group(); g.position.set(w.x, 0, w.z);
    const n = Math.max(2, Math.round(w.hw * 2 / 0.6));
    for (let i = 0; i < n; i++) {
      const blk = new THREE.Mesh(rbx(w.hw * 2 / n - 0.05, 0.85, w.hd * 2, 0.08), toonishMaterial({ color: i % 2 ? PAL.ink : 0x3a4a72, roughness: 0.5 }));
      blk.position.set(-w.hw + (i + 0.5) * w.hw * 2 / n, 0.43, 0); blk.castShadow = true; g.add(blk);
      const st = new THREE.Mesh(rbx(w.hw * 2 / n - 0.02, 0.14, w.hd * 2 + 0.04, 0.04), toonishMaterial({ color: PAL.yellow }));
      st.position.set(-w.hw + (i + 0.5) * w.hw * 2 / n, 0.62, 0); g.add(st);
    }
    const label = makeSprite(labelDraw(fmt(w.hp), '#ffd400'), 256, 128, 1.5);
    label.position.set(0, 1.55, 0); g.add(label);
    dyn.add(g);
    return { ...w, g, label, max: w.hp, shown: w.hp, alive: true, flash: 0 };
  });
  G.shells = [];
  // towers
  const tg = towerGeo();
  for (const T0 of lv.towers) {
    const mat = toonishMaterial({ vertexColors: true, roughness: 0.45, emissive: 0x000000 });
    const mesh = new THREE.Mesh(tg, mat);
    mesh.scale.setScalar(T0.scale);
    mesh.position.set(T0.x, 0, T0.z); mesh.castShadow = true;
    dyn.add(mesh);
    if (T0.turret) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.09, 8, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.4, 0.2), toneMapped: false }));
      ring.position.y = 3.35; mesh.add(ring);
    }
    const label = makeSprite(labelDraw(fmt(T0.hp), '#ffffff'), 256, 128, 2.6);
    label.position.set(T0.x, 4.6 * T0.scale + 0.4, T0.z);
    dyn.add(label);
    G.towers.push({ x: T0.x, bx: T0.x, z: T0.z, sc: T0.scale, move: T0.move || 0, turret: !!T0.turret, turretT: 2 + Math.random() * 2,
      hp: T0.hp, max: T0.hp, mesh, mat, label, shown: T0.hp, alive: true,
      spawnT: 1.2 + Math.random() * lv.spawnEvery, giantT: lv.giantEvery ? lv.giantEvery * (0.8 + Math.random() * 0.5) : 1e9, flash: 0 });
  }
  if (lv.boss) {
    const b = makeBoss(zGeoHi, lv.bossColor);
    b.scale.setScalar(3);
    b.position.set(0, 0, FORT_Z + 1);
    dyn.add(b);
    G.boss = { mesh: b, x: 0, z: FORT_Z + 1, hp: lv.boss.hp, max: lv.boss.hp, speed: lv.boss.speed, alive: true, flash: 0, r: 1.25, stompT: 3 };
  }
  cannon.position.x = 0;
}

/* ============================== Entities ============================== */
/* Turret shells are pooled: each shot used to build a new ball + warning ring (geometry, material and
   shader program state) and never free them, which grew GPU memory and caused GC hitches mid-level. */
const SHELL_GEO = { ball: new THREE.SphereGeometry(0.32, 14, 10), ring: new THREE.RingGeometry(0.95, 1.15, 32).rotateX(-Math.PI / 2) };
const SHELL_MAT = toonishMaterial({ color: PAL.ink, emissive: 0x330000 });
const shellPool = [];
function takeShell() {
  const old = shellPool.pop();
  if (old) { old.ring.scale.setScalar(1); return { ball: old.ball, ring: old.ring }; }
  return {
    ball: new THREE.Mesh(SHELL_GEO.ball, SHELL_MAT),
    ring: new THREE.Mesh(SHELL_GEO.ring, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.2, 0.3), transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false })),
  };
}

function addBot(x, z, mega = false) {
  if (G.bots.length >= BOT_CAP) return null;
  const b = { x, z, vx: (Math.random() - 0.5) * 0.6, ph: Math.random() * 6.28, mega, hp: mega ? 40 : 1, sc: mega ? 2.4 : 1.0, alive: true, born: 0 };
  G.bots.push(b);
  return b;
}
function addRed(x, z, type = 'grunt', giant = false) {
  if (G.reds.length >= RED_CAP) return;
  const T = RED_TYPES[type];
  const hp = giant ? G.lv.giantHp : T.hp;
  G.reds.push({ x, z, type, giant, hp, max: hp, sc: giant ? 2.4 : type === 'bomber' ? 1.15 : 1.0, speed: G.lv.redSpeed * T.speed * (giant ? 0.5 : 1),
    bite: giant ? 3 : T.bite, ph: Math.random() * 6.28, flash: 0, alive: true });
}

function compact(arr, keep) { let j = 0; for (let i = 0; i < arr.length; i++) if (keep(arr[i])) arr[j++] = arr[i]; arr.length = j; return arr; }
const isAlive = o => o.alive, notDone = o => !o.done, hasLife = p => p.life > 0;

/* ============================== Effects ============================== */
function burst(x, y, z, color, n, spd = 5) {
  for (let i = 0; i < n; i++) {
    if (G.parts.length >= PART_CAP) return; // pool full: skip extra sparks instead of shifting the array
    const a = Math.random() * 6.28, u = Math.random();
    G.parts.push({ x, y, z, vx: Math.cos(a) * spd * u, vy: 2 + Math.random() * spd, vz: Math.sin(a) * spd * u,
      life: 0.5 + Math.random() * 0.5, s: 0.6 + Math.random() * 0.9, c: color });
  }
}
function puddle(x, z, color, size) {
  G.puddles[G.pIdx++ % PUDDLE_CAP] = { x, z, c: color, s: size * (0.8 + Math.random() * 0.5), sx: 0.8 + Math.random() * 0.5, rot: Math.random() * 6.28, t: 0 };
}
function banner(text) {
  const b = document.getElementById('banner');
  b.textContent = text; b.classList.remove('hidden');
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
  clearTimeout(banner.t); banner.t = setTimeout(() => b.classList.add('hidden'), 1400);
}

/* ============================== Gameplay ============================== */
function passGate(b, p, row) {
  p.flash = 0.15;
  sfx.hitGate();
  const pop = () => { b.alive = false; burst(b.x, 0.5, b.z, BLUE, 4, 3); };
  const redraw = () => { drawPanel(p.canvas, p); p.tex.needsUpdate = true; };
  if (p.op === '-') { // pops the next N bots, then the gate is spent
    if (p.left > 0) { p.left--; pop(); redraw(); }
    return;
  }
  if (p.op === '/') { if (++p.cnt % 2 === 0) pop(); return; } // every second bot pops
  if (p.op === '+') { // hands out N extra bots in total, one per bot that passes
    if (p.left <= 0) return;
    p.left--; redraw();
  }
  const extra = p.op === 'x' ? p.val - 1 : 1;
  for (let i = 0; i < extra; i++) {
    const nb = addBot(b.x + (Math.random() - 0.5) * 1.3, row.z - 0.15 - Math.random() * 0.9);
    if (!nb) break;
    nb.vx = (Math.random() - 0.5) * 2.6;
  }
}

function blast(x, z, rad, color) {
  let k = 0;
  for (const b of G.bots) {
    if (!b.alive) continue;
    const dx = b.x - x, dz = b.z - z;
    if (dx * dx + dz * dz < rad * rad) { if (b.mega) { b.hp -= 8; if (b.hp > 0) continue; } b.alive = false; k++; }
  }
  burst(x, 0.5, z, color, 26, 7);
  burst(x, 0.5, z, YEL, 12, 5);
  puddle(x, z, tmpC.setHex(0x14213d).clone(), rad * 0.9);
  G.shake = Math.max(G.shake, 0.35);
  sfx.slam();
  return k;
}
function hitWall(w, dmg) {
  w.hp -= dmg; w.flash = 0.08;
  if (w.hp <= 0 && w.alive) {
    w.alive = false; w.g.visible = false;
    burst(w.x, 0.6, w.z, new THREE.Color(PAL.ink), 24, 6); burst(w.x, 0.6, w.z, YEL, 12, 5);
    sfx.slam();
  }
}

function redDie(r, big) {
  r.alive = false;
  G.kills++;
  G.coins += r.giant ? 5 : 1;
  burst(r.x, 0.6 * r.sc, r.z, RED, r.giant ? 22 : 7, r.giant ? 7 : 4);
  if (r.giant || Math.random() < 0.25) puddle(r.x, r.z, RED, r.giant ? 1.6 : 0.6);
  sfx.splat(big || r.giant);
}

function hitTower(t, dmg) {
  if (!t.alive) return;
  t.hp -= dmg * (1 + G.od * 1.5);
  t.flash = 0.1;
  if (t.hp <= 0 && t.alive) {
    t.alive = false; t.hp = 0;
    burst(t.x, 2 * t.sc, t.z, RED, 40, 9);
    burst(t.x, 2, t.z, YEL, 20, 7);
    t.label.visible = false;
    G.shake = 0.6;
    sfx.slam();
    banner('TOWER DOWN!');
  }
}

function update(dt) {
  if (!G) return;
  G.t += dt;
  G.shake = Math.max(0, G.shake - dt * 2.5);
  const lv = G.lv;
  const playing = G.state === 'play';

  // cannon
  G.cx += (G.tx - G.cx) * Math.min(1, dt * 14);
  cannon.position.x = G.cx;

  // gate rows slide
  for (const row of G.rows) {
    row.off = row.amp ? Math.sin(G.t * row.freq + row.phase) * row.amp : 0;
    row.grp.position.x = row.off;
    for (const p of row.panels) { p.flash = Math.max(0, p.flash - dt); p.mesh.scale.setScalar(1 + p.flash * 0.5); }
  }

  if (playing) {
    G.playT += dt;
    // overdrive: after 18s the cannon speeds up and bots hit harder, so a level can't drag on
    const od = Math.min(3, Math.max(0, (G.playT - 18) / 15));
    if (od > 0 && !G.odShown) { G.odShown = true; banner('OVERDRIVE!'); sfx.good(); }
    G.od = od;
    // the cannon only fires while a finger is on the screen (tap or drag)
    G.fireT = Math.max(0, G.fireT - dt);
    if (G.firing) {
      while (G.fireT <= 0) {
        G.fireT += 1 / (fireRate() * (1 + Math.min(od, 1.5) * 0.6));
        addBot(G.cx + (Math.random() - 0.5) * 0.35, CANNON_Z - 1.1);
        G.launched++;
        sfx.shoot();
        cannon.userData.head.position.z = 0.12;
      }
      G.charge = Math.min(1, G.charge + dt / megaTime());
    }
    cannon.userData.head.position.z *= 0.8;

    // towers spawn reds, move, shoot
    for (const t of G.towers) {
      if (!t.alive) continue;
      if (t.move) { t.x = t.bx + Math.sin(G.t * 0.55) * t.move; t.mesh.position.x = t.x; t.label.position.x = t.x; }
      if (t.turret) {
        t.turretT -= dt;
        if (t.turretT <= 0) {
          t.turretT = lv.turretEvery * (0.8 + Math.random() * 0.4);
          const cand = G.bots.filter(b => b.z > t.z + 3 && b.z < -10);
          if (cand.length) {
            const tg = cand[Math.floor(Math.random() * cand.length)];
            const tz = tg.z + 1.2, tx = tg.x;
            const { ball, ring } = takeShell();
            ring.position.set(tx, 0.03, tz);
            dyn.add(ball, ring);
            G.shells.push({ x0: t.x, z0: t.z + 0.6, y0: 3.6 * t.sc, x1: tx, z1: tz, t: 0, dur: 1.15, ball, ring });
            sfx.shoot();
          }
        }
      }
      t.spawnT -= dt;
      if (t.spawnT <= 0) {
        t.spawnT += lv.spawnEvery * (0.75 + Math.random() * 0.5);
        const k = lv.waveSize[0] + Math.floor(Math.random() * (lv.waveSize[1] - lv.waveSize[0] + 1));
        for (let i = 0; i < k; i++) {
          const q = Math.random();
          const type = q < lv.runnerChance ? 'runner' : q < lv.runnerChance + lv.bruteChance ? 'brute' : q < lv.runnerChance + lv.bruteChance + lv.bomberChance ? 'bomber' : 'grunt';
          addRed(t.x + (Math.random() - 0.5) * 1.6 * t.sc, t.z + 1.2 * t.sc + Math.random() * 0.6, type);
        }
      }
      t.giantT -= dt;
      if (t.giantT <= 0) { t.giantT = lv.giantEvery * (0.8 + Math.random() * 0.4); addRed(t.x, t.z + 1.8 * t.sc, 'grunt', true); }
    }
  }

  // boss walks down the field
  const B = G.boss && G.boss.alive ? G.boss : null;
  if (B && playing) {
    B.z += B.speed * dt;
    B.x += (G.cx * 0.4 - B.x) * dt * 0.3;
    B.stompT -= dt;
    if (B.stompT <= 0) {
      B.stompT = 4;
      G.shake = Math.max(G.shake, 0.35);
      sfx.slam();
      for (let i = 0; i < 2 + Math.floor(lv.n / 10); i++) addRed(B.x + (Math.random() - 0.5) * 3, B.z + 1.5, 'grunt');
    }
    if (B.z > CANNON_Z - 1.2) G.baseHp = 0;
  }
  if (G.boss) G.boss.flash = Math.max(0, G.boss.flash - dt);

  // turret shells
  for (const sh of G.shells) {
    sh.t += dt;
    const k = Math.min(1, sh.t / sh.dur);
    sh.ball.position.set(sh.x0 + (sh.x1 - sh.x0) * k, sh.y0 * (1 - k) + Math.sin(k * Math.PI) * 4, sh.z0 + (sh.z1 - sh.z0) * k);
    sh.ring.scale.setScalar(1.15 - k * 0.15);
    sh.ring.material.opacity = 0.5 + 0.5 * Math.abs(Math.sin(sh.t * 14));
    if (k >= 1) { blast(sh.x1, sh.z1, 1.1, RED); dyn.remove(sh.ball, sh.ring); shellPool.push(sh); sh.done = true; }
  }
  compact(G.shells, notDone);
  for (const sw of G.saws) { sw.ang += sw.speed * dt * (playing ? 1 : 0.3); sw.arm.rotation.y = sw.ang; }
  for (const mn of G.mines) if (mn.alive) mn.cap.material.color.setRGB(3, 2.4 * (0.5 + 0.5 * Math.sin(G.t * 8)), 0.2);
  for (const w of G.walls) { w.flash = Math.max(0, w.flash - dt); if (w.alive && Math.ceil(w.hp) !== w.shown) { w.shown = Math.ceil(w.hp); labelDraw(fmt(w.shown), '#ffd400')(w.label.userData.canvas); w.label.userData.tex.needsUpdate = true; } }

  // bots move
  const targets = TGT; TGT.length = 0; for (const t of G.towers) if (t.alive) TGT.push(t);
  for (const b of G.bots) {
    if (!b.alive) continue;
    const pz = b.z;
    b.born += dt;
    const spd = BOT_SPEED * (b.mega ? 0.7 : 1);
    // past the gates, seek a tower (or the boss) in 2D so stragglers turn back instead of running past
    let tgt = null;
    if (B && B.z > b.z - 8) tgt = B;
    else if (b.z < -13 && targets.length) {
      let best = 1e9;
      for (const t of targets) { const d = Math.hypot(t.x - b.x, (t.z - b.z) * 0.6); if (d < best) { best = d; tgt = t; } }
    }
    if (tgt) {
      const dx = tgt.x - b.x, dz = tgt.z - b.z, d = Math.hypot(dx, dz) || 1;
      b.vx += (dx / d * spd * 0.9 - b.vx) * Math.min(1, dt * 4);
      b.z += dz / d * spd * dt;
    } else {
      b.z -= spd * dt;
      b.vx *= 1 - dt * 1.5;
    }
    b.x += b.vx * dt;
    const lim = FIELD_W - 0.3;
    if (b.x < -lim) { b.x = -lim; b.vx = Math.abs(b.vx); }
    if (b.x > lim) { b.x = lim; b.vx = -Math.abs(b.vx); }
    for (const o of G.obstacles) {
      const dx = b.x - o.x, dz = b.z - o.z, d2 = dx * dx + dz * dz, rr = o.r + 0.2;
      if (d2 < rr * rr) { const d = Math.sqrt(d2) || 0.01; b.x = o.x + dx / d * rr; b.vx += (dx >= 0 ? 1 : -1) * 1.5; }
    }
    const D = lv.divider;
    if (D && b.z < D.z0 && b.z > D.z1 && Math.abs(b.x - D.x) < D.hw + 0.25) { const sgn = b.x >= D.x ? 1 : -1; b.x = D.x + sgn * (D.hw + 0.25); b.vx = sgn * Math.abs(b.vx); }
    for (const w of G.walls) {
      if (w.alive && Math.abs(b.x - w.x) < w.hw + 0.2 && Math.abs(b.z - w.z) < w.hd + 0.2) { hitWall(w, b.mega ? 20 * botPower() : botPower()); burst(b.x, 0.6, b.z, BLUE, 2, 2); if (b.mega) b.hp -= 4; else b.alive = false; break; }
    }
    if (!b.alive) continue;
    for (const sw of G.saws) {
      // distance from bot to the spinning arm segment
      const dx = b.x - sw.x, dz = b.z - sw.z;
      if (dx * dx + dz * dz > (sw.len + 0.5) ** 2) continue;
      const ux = Math.cos(sw.ang), uz = -Math.sin(sw.ang);
      const proj = THREE.MathUtils.clamp(dx * ux + dz * uz, -sw.len, sw.len);
      const ex = dx - ux * proj, ez = dz - uz * proj;
      if (ex * ex + ez * ez < 0.4 * 0.4) { if (b.mega) { b.hp -= 0.5; } else { b.alive = false; burst(b.x, 0.5, b.z, BLUE, 4, 4); sfx.robotDown(); } break; }
    }
    if (!b.alive) continue;
    for (const mn of G.mines) {
      if (mn.alive && (b.x - mn.x) ** 2 + (b.z - mn.z) ** 2 < 0.55 * 0.55) { mn.alive = false; mn.g.visible = false; blast(mn.x, mn.z, 1.9, ORANGE); }
    }
    if (!b.alive) continue;
    for (const row of G.rows) {
      if (pz > row.z && b.z <= row.z) {
        for (const p of row.panels) if (Math.abs(b.x - (row.off + p.x)) < p.w / 2) { passGate(b, p, row); break; }
      }
    }
    if (!b.alive) continue;
    for (const t of targets) {
      const dx = b.x - t.x, dz = b.z - t.z;
      if (dx * dx + dz * dz < (1.25 * t.sc) ** 2) {
        hitTower(t, b.mega ? 30 * botPower() : botPower());
        burst(b.x, 1, b.z, BLUE, 3, 3);
        b.alive = false; break;
      }
    }
    if (!b.alive) continue;
    if (B && B.alive) {
      const dx = b.x - B.x, dz = b.z - B.z;
      if (dx * dx + dz * dz < (B.r + 0.3) ** 2) {
        B.hp -= b.mega ? 25 * botPower() : botPower(); B.flash = 0.08;
        burst(b.x, 1, b.z, BLUE, 3, 3);
        b.alive = false;
        if (B.hp <= 0) {
          B.alive = false; B.mesh.visible = false;
          burst(B.x, 2, B.z, RED, 60, 10); burst(B.x, 2, B.z, YEL, 30, 8); puddle(B.x, B.z, RED, 3);
          G.shake = 1; sfx.roar(); G.kills++; G.coins += 40; banner('GIANT DOWN!');
        }
        continue;
      }
    }
    if (b.z < FORT_Z - 1) b.alive = false;
  }

  // reds: move, build grid, fight bots
  gHead.fill(-1);
  for (let i = 0; i < G.reds.length; i++) {
    const r = G.reds[i];
    if (!r.alive) continue;
    if (playing) {
      r.z += r.speed * dt;
      r.x += ((G.cx - r.x) * 0.12 + Math.sin(G.t * 1.7 + r.ph) * 0.5) * dt;
    }
    r.flash = Math.max(0, r.flash - dt);
    const lim = FIELD_W - 0.3 * r.sc;
    r.x = Math.max(-lim, Math.min(lim, r.x));
    for (const o of G.obstacles) {
      const dx = r.x - o.x, dz = r.z - o.z, d2 = dx * dx + dz * dz, rr = o.r + 0.25 * r.sc;
      if (d2 < rr * rr) { const d = Math.sqrt(d2) || 0.01; r.x = o.x + dx / d * rr; }
    }
    const D = lv.divider;
    if (D && r.z < D.z0 && r.z > D.z1 && Math.abs(r.x - D.x) < D.hw + 0.3 * r.sc) r.x = D.x + (r.x >= D.x ? 1 : -1) * (D.hw + 0.3 * r.sc);
    for (const w of G.walls) if (w.alive && Math.abs(r.x - w.x) < w.hw + 0.3 * r.sc && Math.abs(r.z - w.z) < w.hd + 0.3) r.x = w.x + (r.x >= w.x ? 1 : -1) * (w.hw + 0.3 * r.sc);
    if (r.z > CANNON_Z - 0.6) {
      r.alive = false;
      G.baseHp -= r.bite;
      G.shake = Math.max(G.shake, 0.4);
      burst(r.x, 0.6, r.z, RED, 10, 5);
      sfx.bad();
      continue;
    }
    const [ix, iz] = cellOf(r.x, r.z);
    const c = iz * GW + ix;
    gNext[i] = gHead[c]; gHead[c] = i;
  }
  for (const b of G.bots) {
    if (!b.alive) continue;
    const [ix, iz] = cellOf(b.x, b.z);
    const reach = b.mega ? 2 : 1;
    outer:
    for (let jz = Math.max(0, iz - reach); jz <= Math.min(GH - 1, iz + reach); jz++) {
      for (let jx = Math.max(0, ix - reach); jx <= Math.min(GW - 1, ix + reach); jx++) {
        for (let k = gHead[jz * GW + jx]; k !== -1; k = gNext[k]) {
          const r = G.reds[k];
          if (!r.alive) continue;
          const dx = b.x - r.x, dz = b.z - r.z, rr = 0.3 * b.sc + 0.32 * r.sc;
          if (dx * dx + dz * dz < rr * rr) {
            if (r.type === 'bomber') { r.alive = false; G.kills++; blast(r.x, r.z, 1.15, ORANGE); break outer; }
            r.hp -= b.mega ? 10 : 1; r.flash = 0.08;
            b.hp -= r.giant ? 2 : 1;
            if (r.hp <= 0) redDie(r);
            if (b.hp <= 0) { b.alive = false; burst(b.x, 0.5, b.z, BLUE, 4, 3); sfx.robotDown(); break outer; }
          }
        }
      }
    }
  }
  compact(G.bots, isAlive);
  compact(G.reds, isAlive);

  // particles + tower labels
  for (const p of G.parts) { p.life -= dt; p.vy -= 18 * dt; p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt; }
  compact(G.parts, hasLife);
  for (const t of G.towers) {
    t.flash = Math.max(0, t.flash - dt);
    if (!t.alive) { t.mesh.scale.y = Math.max(0.12, t.mesh.scale.y - dt * 3); continue; }
    const v = Math.ceil(t.hp);
    if (v !== t.shown) { t.shown = v; labelDraw(fmt(v), '#ffffff')(t.label.userData.canvas); t.label.userData.tex.needsUpdate = true; }
  }

  // end states
  if (playing) {
    if (G.baseHp <= 0) end(false);
    else if (!targets.length && !B) end(true);
  } else if (G.state === 'won' || G.state === 'lost') {
    G.endT += dt;
    if (G.state === 'won') for (const r of G.reds) if (Math.random() < dt * 4) redDie(r);
    if (G.endT > 1.4 && !G.shown) { G.shown = true; showResult(G.state === 'won'); }
  }
}

function end(won) {
  G.state = won ? 'won' : 'lost';
  G.firing = false;
  G.endT = 0;
  if (won) { banner('VICTORY!'); sfx.win(); } else { banner(G.timeUp ? 'TIME UP!' : 'BASE LOST'); sfx.lose(); G.shake = 1; }
}

/* ============================== Rendering ============================== */
const TGT = [];
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
function render(dt) {
  const t = G.t;
  let n = 0;
  for (const b of G.bots) {
    const run = Math.sin(t * 16 + b.ph);
    const s = b.sc * Math.min(1, 0.4 + b.born * 6);
    const ry = -b.vx * 0.25;
    const y = Math.abs(run) * 0.08 * b.sc;
    setInst(botMesh, n, b.x, y, b.z, ry, s, run * 0.08);
    setInst(botGlow, n, b.x, y, b.z, ry, s, run * 0.08);
    n++;
  }
  botMesh.count = botGlow.count = botShadow.count = n;
  botMesh.instanceMatrix.needsUpdate = botGlow.instanceMatrix.needsUpdate = true;

  n = 0;
  for (const r of G.reds) {
    const ph = t * (r.type === 'runner' ? 14 : r.giant ? 5 : 9) + r.ph;
    const sc = r.sc * (r.flash > 0.02 ? 1.08 : 1);
    const y = Math.abs(Math.cos(ph)) * 0.07 * r.sc;
    setInst(redBody, n, r.x, y, r.z, Math.sin(ph * 0.5) * 0.12, sc, Math.sin(ph) * 0.12);
    setInst(redAcc, n, r.x, y, r.z, Math.sin(ph * 0.5) * 0.12, sc, Math.sin(ph) * 0.12);
    const f = r.flash > 0.02 ? 1.6 : 1;
    redBody.setColorAt(n, tmpC.setRGB(f, f, f));
    redAcc.setColorAt(n, tmpC.copy(r.giant ? YEL : RED_TYPES[r.type].acc));
    n++;
  }
  redBody.count = redAcc.count = redShadow.count = n;
  redBody.instanceMatrix.needsUpdate = redAcc.instanceMatrix.needsUpdate = true;
  redBody.instanceColor.needsUpdate = redAcc.instanceColor.needsUpdate = true;

  n = 0;
  for (const p of G.parts) {
    const s = p.s * Math.min(1, p.life * 2.5);
    setInst(partMesh, n, p.x, p.y, p.z, 0, s);
    partMesh.setColorAt(n, p.c);
    n++;
  }
  partMesh.count = n;
  partMesh.instanceMatrix.needsUpdate = true;
  partMesh.instanceColor.needsUpdate = true;

  n = 0;
  for (let i = 0; i < G.puddles.length; i++) {
    const p = G.puddles[i];
    if (!p) continue;
    p.t += dt;
    const s = p.s * Math.min(1, p.t * 6) * (p.t > 6 ? Math.max(0, 1 - (p.t - 6) / 2) : 1);
    if (s <= 0.01) continue;
    tmpQ.setFromEuler(tmpE.set(0, p.rot, 0));
    tmpM.compose(tmpP.set(p.x, 0.012 + (i % 10) * 0.0012, p.z), tmpQ, tmpS.set(s * p.sx, 1, s));
    puddleMesh.setMatrixAt(n, tmpM);
    puddleMesh.setColorAt(n, p.c);
    n++;
  }
  puddleMesh.count = n;
  puddleMesh.instanceMatrix.needsUpdate = true;
  puddleMesh.instanceColor.needsUpdate = true;

  for (const tw of G.towers) { const e = tw.flash > 0 ? 0.25 : 0; tw.mat.emissive.setRGB(e, e * 0.4, e * 0.4); }
  for (const w of G.walls) w.g.scale.setScalar(w.flash > 0 ? 1.05 : 1);
  const B = G.boss;
  if (B && B.alive) {
    const ph = t * 4;
    B.mesh.position.set(B.x, Math.abs(Math.sin(ph)) * 0.15, B.z);
    B.mesh.rotation.z = Math.sin(ph) * 0.06;
    const e = B.flash > 0 ? 0.5 : 0;
    B.mesh.userData.bodyMat.emissive.setRGB(e, e, e);
  }

  const o = window.__camOverride;
  if (o) { camPos.set(o[0], o[1], o[2]); camLook.set(o[3], o[4], o[5]); }
  else { camPos.set(G.cx * 0.1, 14.2, 8.6); camLook.set(G.cx * 0.06, 0, -10.4); }
  camera.position.copy(camPos);
  if (G.shake > 0) camera.position.add(tmpP.set(Math.random() - 0.5, Math.random() - 0.5, 0).multiplyScalar(G.shake * 0.5));
  camera.lookAt(camLook);
  arena.update(t);
  if (!$menu.classList.contains('hidden') && $pop.classList.contains('hidden')) return;
  if (++shadowTick >= TIERS.shadowEvery) { shadowTick = 0; renderer.shadowMap.needsUpdate = true; }
  if (Q.bloom && composer) composer.render(); else renderer.render(scene, camera);
}
let shadowTick = 0;

/* Dynamic resolution: keep frame time inside the 60 fps budget.
   Frame times above ~18 ms for half a second step the resolution down; a long calm stretch steps it
   back up, but never above a level that already caused a drop (no see-sawing). */
const perf = { ema: 16.7, slow: 0, calm: 0, ceil: TIERS.dprMax, frames: 0, t: 0 };
function setDpr(v) {
  v = Math.round(THREE.MathUtils.clamp(v, TIERS.dprMin, Math.min(perf.ceil, window.devicePixelRatio || 1)) * 20) / 20;
  if (Math.abs(v - Q.dpr) < 0.01) return;
  Q.dpr = v; renderer.setPixelRatio(v); resize();
}
function watchPerf(ms) {
  perf.frames++; perf.t += ms;
  if (perf.t >= 1000) { Q.fps = Math.round(perf.frames * 1000 / perf.t); perf.frames = perf.t = 0; if (fpsEl) fpsEl.textContent = Q.fps + ' fps · ' + Q.dpr.toFixed(2) + 'x · ' + TIER; }
  if (G.state !== 'play' || document.hidden || ms > 250) { perf.slow = perf.calm = 0; return; }
  perf.ema += (ms - perf.ema) * 0.1;
  if (perf.ema > 18.2) { perf.calm = 0; if (++perf.slow > 30) { perf.slow = 0; perf.ceil = Math.min(perf.ceil, Q.dpr); setDpr(Q.dpr - 0.1); if (Q.bloom && Q.dpr <= TIERS.dprMin) Q.bloom = false; } }
  else if (perf.ema < 16.2) { perf.slow = 0; if (++perf.calm > 600) { perf.calm = 0; if (Q.dpr + 0.05 < perf.ceil) setDpr(Q.dpr + 0.05); } }
  else { perf.slow = Math.max(0, perf.slow - 1); }
}
// small fps readout for testing on phones: tap the sound button 5 times quickly (or open with ?fps)
let fpsEl = null;
function toggleFps() {
  if (fpsEl) { fpsEl.remove(); fpsEl = null; return; }
  fpsEl = document.createElement('div');
  fpsEl.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99;padding:3px 7px;border-radius:6px;background:rgba(20,33,61,.8);color:#fff;font:700 11px system-ui;pointer-events:none';
  document.body.appendChild(fpsEl);
}
if (URLQ.has('fps')) toggleFps();
const $menu = document.getElementById('menu'), $pop = document.getElementById('levelPop');

/* ============================== HUD / UI ============================== */
const $ = id => document.getElementById(id);
const hud = $('hud');
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function setW(id, pct) { const v = Math.round(pct * 2) / 2; if (hudCache[id] !== v) { hudCache[id] = v; $(id).style.width = v + '%'; } }
function setCls(el, key, cls, on) { if (hudCache[key] !== on) { hudCache[key] = on; el.classList.toggle(cls, on); } }
function updateHud() {
  setText('hudLevel', 'LEVEL ' + G.lv.n);
  setText('hudWorld', G.od > 0 ? 'OVERDRIVE' : world(G.lv.n).name);
  setText('hudBots', G.bots.length);
  setText('hudReds', G.reds.length + (G.boss && G.boss.alive ? 1 : 0));
  setW('baseFill', Math.max(0, G.baseHp / G.baseMax * 100));
  let hp = 0, mx = 0;
  for (const t of G.towers) { hp += Math.max(0, t.hp); mx += t.max; }
  if (G.boss) { hp += Math.max(0, G.boss.alive ? G.boss.hp : 0); mx += G.boss.max; }
  setW('fortFill', mx ? hp / mx * 100 : 0);
  setCls(hud, 'od', 'od', G.od > 0);

  const mb = $('megaBtn');
  const ch = Math.round(G.charge * 100) / 100;
  if (hudCache.charge !== ch) { hudCache.charge = ch; mb.style.setProperty('--charge', ch); }
  setCls(mb, 'ready', 'ready', G.charge >= 1);
  const B = G.boss;
  const showBoss = !!(B && B.alive && G.state === 'play');
  setCls($('bossbar'), 'boss', 'hidden', !showBoss);
  if (showBoss) setW('bossFill', B.hp / B.max * 100);
}

const muteIcon = m => `<svg class="ic"><use href="#i-${m ? 'mute' : 'sound'}"/></svg>`;
function refreshUpgrades() {
  $('menuCoins').textContent = save.coins;
  for (const b of document.querySelectorAll('.up')) {
    const k = b.dataset.k, c = upCost(k);
    b.querySelector('[data-d]').textContent = UP_DESC[k]();
    b.querySelector('[data-c]').textContent = c;
    b.classList.toggle('poor', save.coins < c);
  }
}

/* ---------------- level select: island chain over the sea ----------------
   bottom = level 1, climbing up. Every 5 levels = one world with its own sea tint. */
const NODE_GAP = 124, WORLD_GAP = 80, MAP_TOP = 150, MAP_BOT = 170; // room for the floating header / play bar
const WORLDS = [
  { name: 'SANDY SHORE', sea: '#2f9bff', deep: '#0a6bff', grass: '#16c44a', grass2: '#0d9a3a' },
  { name: 'PALM BAY', sea: '#1cc0ff', deep: '#0090f0', grass: '#21d35a', grass2: '#0fa043' },
  { name: 'RED ROCKS', sea: '#3b8bff', deep: '#1550f0', grass: '#ff8a3d', grass2: '#e0601a' },
  { name: 'IRON COAST', sea: '#2a86f5', deep: '#0b55d0', grass: '#8a9bb8', grass2: '#64748f' },
  { name: 'GIANT ISLE', sea: '#1aa8ff', deep: '#0a72e8', grass: '#b35cff', grass2: '#8a35d6' },
];
const world = n => WORLDS[Math.floor((n - 1) / 5) % WORLDS.length];
const nodeX = i => 50 + Math.sin(i * 1.15) * 26; // percent of width
const nameCache = {};
const levelName = n => nameCache[n] || (nameCache[n] = makeLevel(n).name);
const starRow = k => '<span class="stars">' + [1, 2, 3].map(j => '<svg class="ic' + (j <= k ? ' on' : '') + '"><use href="#i-star"/></svg>').join('') + '</span>';
const rnd = seed => { let s = seed * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); };

function palm(x, y, s, flip, g1 = '#16c44a', g2 = '#0d9a3a') {
  const f = flip ? -1 : 1;
  return '<g transform="translate(' + x + ' ' + y + ') scale(' + (s * f) + ' ' + s + ')">' +
    '<ellipse cx="4" cy="2" rx="12" ry="4" fill="rgba(120,70,10,0.25)"/>' +
    '<path d="M0 0 C 2 -14, 8 -26, 14 -36" stroke="#8a5418" stroke-width="8" fill="none" stroke-linecap="round"/>' +
    '<path d="M0 0 C 2 -14, 8 -26, 14 -36" stroke="#c98a3c" stroke-width="5" fill="none" stroke-linecap="round" stroke-dasharray="4 4"/>' +
    '<g transform="translate(14 -37)">' +
    ['-160', '-115', '-65', '-20', '25'].map(r => '<ellipse cx="14" cy="0" rx="16" ry="6" fill="' + g1 + '" transform="rotate(' + r + ')"/>').join('') +
    ['-135', '-40'].map(r => '<ellipse cx="11" cy="0" rx="11" ry="3.6" fill="' + g2 + '" transform="rotate(' + r + ')"/>').join('') +
    '<circle cx="-2" cy="4" r="3.4" fill="#6b3d12"/><circle cx="3.5" cy="5" r="3.4" fill="#6b3d12"/></g></g>';
}
// organic island: cliff band + sand top + grass cap + foam ring
function blob(x, y, rx, ry, seed, k = 10) {
  const r = rnd(seed); let d = '';
  const pts = [];
  for (let i = 0; i < k; i++) { const a = i / k * Math.PI * 2, m = 0.86 + r() * 0.22; pts.push([x + Math.cos(a) * rx * m, y + Math.sin(a) * ry * m]); }
  for (let i = 0; i < k; i++) {
    const p = pts[i], q = pts[(i + 1) % k], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    d += (i ? '' : 'M' + ((pts[k - 1][0] + p[0]) / 2) + ' ' + ((pts[k - 1][1] + p[1]) / 2)) + ' Q' + p[0] + ' ' + p[1] + ' ' + mx + ' ' + my;
  }
  return d + 'Z';
}
function islandSvg(x, y, rx, ry, seed, W) {
  const top = blob(x, y, rx, ry, seed);
  return '<path d="' + blob(x, y + 6, rx + 13, ry + 10, seed) + '" fill="rgba(255,255,255,0.28)"/>' +
    '<path d="' + blob(x, y + 4, rx + 6, ry + 5, seed) + '" fill="rgba(255,255,255,0.75)"/>' +
    '<path d="' + blob(x, y + 12, rx, ry, seed) + '" fill="#d0892c"/>' +
    '<path d="' + top + '" fill="#ffd77a"/>' +
    '<path d="' + blob(x - rx * 0.12, y - ry * 0.18, rx * 0.62, ry * 0.5, seed + 3) + '" fill="#ffe6a3"/>' +
    '<path d="' + blob(x + rx * 0.42 * (seed % 2 ? 1 : -1), y + ry * 0.12, rx * 0.36, ry * 0.36, seed + 7, 7) + '" fill="' + W.grass + '"/>';
}
function hut(x, y) {
  return '<g transform="translate(' + x + ' ' + y + ')"><ellipse cx="0" cy="2" rx="15" ry="4" fill="rgba(120,70,10,0.25)"/>' +
    '<rect x="-10" y="-14" width="20" height="16" rx="2" fill="#c98a3c"/><rect x="-3" y="-7" width="6" height="9" rx="1" fill="#6b3d12"/>' +
    '<path d="M-15 -12 L0 -27 L15 -12 Z" fill="#ff2b4a"/><path d="M-15 -12 L0 -27 L15 -12" fill="none" stroke="#c8102e" stroke-width="2"/></g>';
}
function flag(x, y, done) {
  return '<g transform="translate(' + x + ' ' + y + ')"><rect x="-1.5" y="-30" width="3" height="30" rx="1" fill="#14213d"/>' +
    '<path d="M1.5 -30 L20 -24 L1.5 -18 Z" fill="' + (done ? '#ffd400' : '#ffffff') + '"/></g>';
}
function rocks(x, y) { return '<ellipse cx="' + x + '" cy="' + y + '" rx="9" ry="7" fill="#9aa7c4"/><ellipse cx="' + (x - 2) + '" cy="' + (y - 2) + '" rx="5" ry="3.5" fill="#c3cde2"/><ellipse cx="' + (x + 10) + '" cy="' + (y + 3) + '" rx="5" ry="4" fill="#b2bdd6"/>'; }
function fortSvg(x, y) {
  return '<g transform="translate(' + x + ' ' + y + ')"><ellipse cx="0" cy="3" rx="22" ry="6" fill="rgba(120,30,10,0.3)"/>' +
    '<rect x="-20" y="-20" width="40" height="22" rx="3" fill="#ff2b4a"/>' +
    [-20, -10, 0, 10].map(cx => '<rect x="' + cx + '" y="-26" width="7" height="8" fill="#ff2b4a"/>').join('') +
    '<rect x="-20" y="-12" width="40" height="3" fill="#c8102e"/><rect x="-5" y="-9" width="10" height="11" rx="5" fill="#14213d"/>' +
    '<rect x="-1" y="-44" width="2.5" height="20" fill="#14213d"/><path d="M1.5 -44 L16 -39 L1.5 -34 Z" fill="#14213d"/></g>';
}
function cloud(x, y, s) {
  return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')" opacity="0.9"><ellipse cx="0" cy="8" rx="44" ry="9" fill="rgba(0,40,140,0.18)"/>' +
    '<ellipse cx="-18" cy="0" rx="20" ry="13" fill="#fff"/><ellipse cx="4" cy="-6" rx="22" ry="17" fill="#fff"/><ellipse cx="26" cy="0" rx="17" ry="12" fill="#fff"/><rect x="-36" y="0" width="78" height="12" rx="6" fill="#fff"/></g>';
}

let mapGeo = null;
function buildMap() {
  const inner = $('mapInner');
  const top = Math.max(15, save.level + 9);
  const off = i => (i - 1) * NODE_GAP + Math.floor((i - 1) / 5) * WORLD_GAP;
  const H = MAP_BOT + MAP_TOP + off(top);
  inner.style.height = H + 'px';
  const W = inner.clientWidth || Math.min(innerWidth, 440);
  const y = i => H - MAP_BOT - off(i);
  const X = i => nodeX(i) / 100 * W;
  const worldTop = w => (w + 1) * 5 >= top ? 0 : (y(w * 5 + 5) + y(w * 5 + 6)) / 2;
  const worldBot = w => w === 0 ? H : (y(w * 5) + y(w * 5 + 1)) / 2;
  mapGeo = { y, top, worldTop, worldBot };
  let svg = '<svg class="path" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><defs>' +
    '<pattern id="waves" width="120" height="70" patternUnits="userSpaceOnUse">' +
    '<path d="M10 18 q 10 -8 20 0 t 20 0" stroke="rgba(255,255,255,0.28)" stroke-width="3.5" fill="none" stroke-linecap="round"/>' +
    '<path d="M70 52 q 8 -6 16 0 t 16 0" stroke="rgba(255,255,255,0.2)" stroke-width="3" fill="none" stroke-linecap="round"/>' +
    '<circle cx="100" cy="20" r="2" fill="rgba(255,255,255,0.35)"/><circle cx="30" cy="58" r="1.6" fill="rgba(255,255,255,0.3)"/></pattern>';
  for (let w = 0; w * 5 < top; w++) {
    const Wd = world(w * 5 + 1);
    svg += '<linearGradient id="sea' + w + '" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="' + Wd.sea + '"/><stop offset="1" stop-color="' + Wd.deep + '"/></linearGradient>';
  }
  svg += '<radialGradient id="light" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff" stop-opacity="0.22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>';
  // sea bands per world
  for (let w = 0; w * 5 < top; w++) {
    const a = worldTop(w), b = worldBot(w);
    svg += '<rect x="0" y="' + a + '" width="' + W + '" height="' + (b - a) + '" fill="url(#sea' + w + ')"/>';
  }
  svg += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="url(#waves)"/>';
  // light pools under the islands
  for (let i = 1; i <= top; i++) svg += '<ellipse cx="' + X(i) + '" cy="' + (y(i) + 10) + '" rx="' + W * 0.34 + '" ry="70" fill="url(#light)"/>';
  // bridges first so islands overlap their ends
  for (let i = 1; i < top; i++) {
    const x0 = X(i), y0 = y(i), x1 = X(i + 1), y1 = y(i + 1);
    const g = (y0 - y1) / 2;
    const d = 'M' + x0 + ' ' + y0 + ' C' + x0 + ' ' + (y0 - g) + ', ' + x1 + ' ' + (y1 + g) + ', ' + x1 + ' ' + y1;
    const done = i < save.level;
    svg += '<path d="' + d + '" stroke="rgba(0,30,120,0.3)" stroke-width="22" fill="none" transform="translate(0 7)"/>' +
      '<path d="' + d + '" stroke="#6b3d12" stroke-width="22" fill="none"/>' +
      '<path d="' + d + '" stroke="' + (done ? '#ffd400' : '#e0a458') + '" stroke-width="16" fill="none" stroke-dasharray="9 3.5"/>' +
      '<path d="' + d + '" stroke="' + (done ? '#fff3a0' : '#f3c98a') + '" stroke-width="3" fill="none" stroke-dasharray="9 3.5" transform="translate(0 -4)"/>';
  }
  // islands + decor
  for (let i = 1; i <= top; i++) {
    const Wd = world(i), x = X(i), yy = y(i) + 12, boss = i % 5 === 0;
    const side = nodeX(i) > 50 ? -1 : 1;
    svg += islandSvg(x, yy, boss ? 64 : 52, boss ? 32 : 26, i, Wd);
    if (boss) svg += fortSvg(x + side * 50, yy + 2) + palm(x - side * 46, yy + 8, 0.8, side > 0, Wd.grass, Wd.grass2);
    else if (i % 4 === 1) svg += palm(x + side * 40, yy + 6, 0.95, side < 0, Wd.grass, Wd.grass2);
    else if (i % 4 === 2) svg += hut(x + side * 40, yy + 6);
    else if (i % 4 === 3) svg += rocks(x + side * 38, yy + 8) + flag(x - side * 40, yy + 6, i < save.level);
    else svg += palm(x + side * 42, yy + 6, 0.85, side < 0, Wd.grass, Wd.grass2) + rocks(x - side * 40, yy + 10);
    // little side islets for depth
    if (i % 3 === 0) {
      const sx = nodeX(i) > 50 ? W * 0.13 : W * 0.87, sy = y(i) - NODE_GAP * 0.42;
      svg += islandSvg(sx, sy, 26, 13, i + 50, Wd) + palm(sx - 4, sy + 4, 0.7, sx > W / 2, Wd.grass, Wd.grass2);
    }
  }
  // clouds drift over everything (static in the svg; cheap)
  for (let i = 2; i <= top; i += 3) svg += cloud(i % 2 ? W * 0.16 : W * 0.84, y(i) + NODE_GAP * 0.5, 0.8 + (i % 3) * 0.12);
  // world gates
  for (let w = 0; w * 5 < top; w++) {
    if (w === 0) continue;
    const yy = worldBot(w);
    const name = 'WORLD ' + (w + 1) + ' · ' + world(w * 5 + 1).name;
    svg += '<g transform="translate(' + W / 2 + ' ' + yy + ')">' +
      '<path d="M-122 -2 l-20 0 l9 13 l-9 13 l26 0 z" fill="#a8001c"/><path d="M122 -2 l20 0 l-9 13 l9 13 l-26 0 z" fill="#a8001c"/>' +
      '<rect x="-116" y="-13" width="232" height="34" rx="10" fill="#ff2b4a" stroke="#fff" stroke-width="3.5"/>' +
      '<rect x="-110" y="-8" width="220" height="8" rx="4" fill="rgba(255,255,255,0.25)"/>' +
      '<text x="0" y="10" text-anchor="middle" font-family="Lilita One, sans-serif" font-size="17" letter-spacing="1" fill="#fff" stroke="#a8001c" stroke-width="3" paint-order="stroke">' + name + '</text></g>';
  }
  svg += '</svg>';

  let html = svg;
  for (let i = 1; i <= top; i++) {
    const boss = i % 5 === 0, cur = i === save.level, done = i < save.level, locked = i > save.level;
    const cls = ['lvl', boss ? 'boss' : '', cur ? 'cur' : '', done ? 'done' : '', locked ? 'locked' : ''].join(' ');
    html += '<button class="' + cls + '" data-n="' + i + '" style="left:' + nodeX(i) + '%;top:' + y(i) + 'px" aria-label="Level ' + i + (locked ? ', locked' : '') + '">' +
      '<span class="face">' + (locked ? '<svg class="ic lk"><use href="#i-lock"/></svg>' : '<span class="num">' + i + '</span>') + '</span>' +
      (boss ? '<span class="crown"><svg class="ic"><use href="#i-skull"/></svg></span>' : '') +
      (done ? starRow(save.stars[i] || 1) : '') +
      (cur ? '<span class="pin"><svg viewBox="0 0 400 420"><use href="#i-robot"/></svg></span><span class="nname">' + levelName(i) + '</span>' : '') +
      '</button>';
  }
  inner.innerHTML = html;
  for (const el of inner.querySelectorAll('.lvl')) {
    el.addEventListener('click', () => {
      const n = +el.dataset.n;
      if (n > save.level) { el.animate([{ marginLeft: '-6px' }, { marginLeft: '6px' }, { marginLeft: '0' }], 200); sfx.bad(); return; }
      openPop(n);
    });
  }
  const map = $('map');
  map.scrollTop = Math.max(0, y(save.level) - map.clientHeight * 0.6);
  $('menuStars').textContent = Object.values(save.stars).reduce((a, b) => a + b, 0);
  updateWorldCard();
}

// world card under the header follows the scroll
let wcW = -1;
function updateWorldCard() {
  if (!mapGeo) return;
  const map = $('map'), mid = map.scrollTop + map.clientHeight * 0.55;
  let w = 0;
  while ((w + 1) * 5 < mapGeo.top && mid < mapGeo.worldBot(w + 1)) w++;
  if (w === wcW) return;
  wcW = w;
  const first = w * 5 + 1, last = w * 5 + 5;
  let st = 0; for (let n = first; n <= last; n++) st += save.stars[n] || 0;
  const doneN = Math.max(0, Math.min(5, save.level - first));
  $('wcName').textContent = 'WORLD ' + (w + 1) + ' · ' + world(first).name;
  $('wcStars').textContent = st + '/15';
  $('wcFill').style.width = (doneN / 5 * 100) + '%';
  $('wcount').textContent = doneN + '/5';
}
let wcRaf = 0;
$('map').addEventListener('scroll', () => { if (!wcRaf) wcRaf = requestAnimationFrame(() => { wcRaf = 0; updateWorldCard(); }); }, { passive: true });

function showMenu() {
  wcW = -1;
  $('menu').classList.remove('hidden');
  $('levelPop').classList.add('hidden');
  hud.classList.add('hidden');
  $('megaBtn').classList.add('hidden');
  $('muteBtn').innerHTML = muteIcon(isMuted());
  $('playLvl').textContent = 'LEVEL ' + save.level;
  refreshUpgrades();
  buildMap();
}

let popLevel = 1;
function openPop(n) {
  unlockAudio();
  sfx.click();
  popLevel = n;
  if (G.lv.n !== n) newGame(n); // the 3D field behind shows this level
  const lv = G.lv;
  $('popTitle').textContent = 'LEVEL ' + n;
  $('popTitle').classList.toggle('boss', !!lv.boss);
  $('popName').textContent = lv.name;
  const hot = ['Giant boss', 'Saws', 'Mines', 'Bombers', 'Cannon towers'];
  $('popTags').innerHTML = (lv.tags.length ? lv.tags : ['Twin towers']).map(t => '<span class="' + (hot.includes(t) ? 'hot' : '') + '">' + t + '</span>').join('');
  refreshUpgrades();
  $('levelPop').classList.remove('hidden');
}
function closePop() { sfx.click(); $('levelPop').classList.add('hidden'); }

function startPlay() {
  // build every shader this level needs now, so nothing compiles (and stalls a frame) mid-fight
  renderer.compile(scene, camera);
  unlockAudio();
  sfx.click();
  $('menu').classList.add('hidden');
  $('levelPop').classList.add('hidden');
  hud.classList.remove('hidden');
  $('megaBtn').classList.remove('hidden');
  G.state = 'play';
  banner(G.lv.name);
  if (G.boss) { setTimeout(() => { if (G.state === 'play') banner('RED GIANT!'); }, 1500); sfx.roar(); }
}
function showResult(won) {
  const card = document.querySelector('.rcard');
  card.classList.toggle('lose', !won);
  let earned = G.coins;
  if (won) {
    earned += 25 + G.lv.n * 10;
    $('rTitle').textContent = 'LEVEL CLEAR!';
    $('rSub').textContent = 'Both towers are down!';
    $('rBtn').textContent = 'NEXT LEVEL';
    $('rMedalUse').setAttribute('href', '#i-trophy');
    if (G.lv.n >= save.level) save.level = G.lv.n + 1;
    const st = G.baseHp >= G.baseMax ? 3 : G.baseHp >= G.baseMax * 0.5 ? 2 : 1;
    save.stars[G.lv.n] = Math.max(save.stars[G.lv.n] || 0, st);
    $('rStars').innerHTML = starRow(st);
  } else {
    $('rTitle').textContent = 'BASE LOST';
    $('rStars').innerHTML = starRow(0);
    $('rMedalUse').setAttribute('href', '#i-skull');
    $('rSub').textContent = G.timeUp ? 'Break the towers faster: aim for ×3 and ×4!' : 'Aim for the ×3 and ×4 gates!';
    $('rBtn').textContent = 'TRY AGAIN';
  }
  save.coins += earned;
  persist();
  $('rCoins').textContent = '+' + earned;
  $('rBots').textContent = G.launched;
  $('rKills').textContent = G.kills;
  $('result').classList.remove('hidden');
  hud.classList.add('hidden');
  $('megaBtn').classList.add('hidden');
}

$('playBtn').addEventListener('click', () => openPop(save.level));
$('popPlay').addEventListener('click', () => { if (G.lv.n !== popLevel) newGame(popLevel); startPlay(); });
$('popClose').addEventListener('click', closePop);
$('levelPop').addEventListener('click', e => { if (e.target.id === 'levelPop') closePop(); });
$('rBtn').addEventListener('click', () => {
  sfx.click();
  $('result').classList.add('hidden');
  const next = G.state === 'won' ? Math.min(G.lv.n + 1, save.level) : G.lv.n;
  newGame(next);
  showMenu();
  openPop(next);
});
let muteTaps = [];
$('muteBtn').addEventListener('click', () => {
  unlockAudio(); $('muteBtn').innerHTML = muteIcon(toggleMute());
  const now = performance.now(); muteTaps = muteTaps.filter(t => now - t < 2000); muteTaps.push(now);
  if (muteTaps.length >= 5) { muteTaps = []; toggleFps(); } // hidden fps readout for phone testing
});
for (const b of document.querySelectorAll('.up')) {
  b.addEventListener('click', () => {
    unlockAudio();
    const k = b.dataset.k, c = upCost(k);
    if (save.coins < c) { b.animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], 200); return; }
    save.coins -= c; save[k]++;
    persist(); sfx.good(); refreshUpgrades();
  });
}
function fireMega() {
  if (G.state !== 'play' || G.charge < 1) return;
  G.charge = 0;
  addBot(G.cx, CANNON_Z - 1.4, true);
  sfx.pod();
  G.shake = 0.3;
}
$('megaBtn').addEventListener('pointerdown', e => { e.stopPropagation(); fireMega(); });

// hold to fire, drag to aim (relative)
let drag = null;
canvas.addEventListener('pointerdown', e => {
  drag = { x: e.clientX };
  canvas.setPointerCapture(e.pointerId);
  if (G.state === 'play') G.firing = true;
});
canvas.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  drag.x = e.clientX;
  if (G.state !== 'play') return;
  G.tx = THREE.MathUtils.clamp(G.tx + dx / Math.min(innerWidth, 600) * 11, -FIELD_W + 0.9, FIELD_W - 0.9);
});
const endDrag = () => { drag = null; if (G) G.firing = false; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
const keys = {};
window.addEventListener('keydown', e => {
  if (e.key === ' ') { if (G.state === 'play') G.firing = true; else if (G.state === 'ready' && !$('levelPop').classList.contains('hidden')) startPlay(); }
  if (e.key === 'ArrowLeft') keys.l = true;
  if (e.key === 'ArrowRight') keys.r = true;
  if (e.key === 'm') fireMega();
});
window.addEventListener('keyup', e => {
  if (e.key === ' ') G.firing = false;
  if (e.key === 'ArrowLeft') keys.l = false;
  if (e.key === 'ArrowRight') keys.r = false;
});

/* ============================== Loop ============================== */
/* The game targets 60 fps. On 120 Hz phones requestAnimationFrame fires 120 times a second, which
   would double the GPU work for no visible gain, so every second callback is skipped there. */
let lastT = 0, skipEvery = 1, rafN = 0, rafProbe = [];
function frame(now = performance.now()) {
  requestAnimationFrame(frame);
  if (rafProbe.length < 40) { rafProbe.push(now); if (rafProbe.length === 40) { const d = (rafProbe[39] - rafProbe[0]) / 39; skipEvery = d < 9.5 ? 2 : 1; } }
  if (skipEvery > 1 && (++rafN % skipEvery)) return;
  const ms = lastT ? now - lastT : 16.7; lastT = now;
  const dt = Math.min(ms / 1000, 0.1);
  if (G.state === 'play') G.tx = THREE.MathUtils.clamp(G.tx + ((keys.r ? 1 : 0) - (keys.l ? 1 : 0)) * dt * 8, -FIELD_W + 0.9, FIELD_W - 0.9);
  let left = dt;
  while (left > 1e-4) { const s = Math.min(left, 1 / 30); update(s); left -= s; }
  render(dt);
  updateHud();
  watchPerf(ms);
}
async function boot() {
  const fill = document.getElementById('splashFill'), pct = document.getElementById('splashPct'), t0 = performance.now();
  const MIN = 2600; // long enough to see the intro play
  let shown = 0, target = 30;
  const tick = setInterval(() => {
    const timeCap = Math.min(100, ((performance.now() - t0) / MIN) * 100);
    shown = Math.min(target, timeCap, shown + 3);
    fill.style.width = shown + '%'; pct.textContent = 'LOADING ' + Math.round(shown) + '%';
  }, 50);
  try { await Promise.race([document.fonts.load('80px "Lilita One"'), new Promise(r => setTimeout(r, 1500))]); } catch { /* fallback font */ }
  target = 70;
  newGame();
  showMenu();
  frame();
  target = 100;
  await new Promise(r => { const w = setInterval(() => { if (shown >= 100) { clearInterval(w); r(); } }, 50); });
  clearInterval(tick);
  pct.textContent = 'READY!';
  await new Promise(r => setTimeout(r, 300));
  const sp = document.getElementById('splash');
  sp.classList.add('out');
  setTimeout(() => sp.remove(), 550);
}
boot().then(() => {
  // ?bench → run the benchmark and print the numbers into the page (used by headless profiling)
  if (!URLQ.has('bench')) return;
  const out = [3, 9, 16].map(n => bench(n, 40, 200));
  const pre = document.createElement('pre'); pre.id = 'bench'; pre.textContent = JSON.stringify(out); document.body.appendChild(pre);
});

// dev benchmark: a busy mid-level moment, timed frame by frame (gl readPixels forces the GPU to finish)
function bench(level = 9, frames = 120, warm = 240) {
  const gl = renderer.getContext(), px = new Uint8Array(4);
  newGame(level); startPlay();
  for (let i = 0; i < warm; i++) { G.firing = true; G.tx = Math.sin(i * 0.03) * 3; update(1 / 60); }
  const sim = [], draw = [];
  let calls = 0, tris = 0;
  for (let i = 0; i < frames; i++) {
    G.firing = true; G.tx = Math.sin(i * 0.03) * 3;
    const t0 = performance.now(); update(1 / 60); const t1 = performance.now();
    render(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t2 = performance.now();
    sim.push(t1 - t0); draw.push(t2 - t1);
    calls += renderer.info.render.calls; tris += renderer.info.render.triangles;
  }
  const st = a => { const b = [...a].sort((x, y) => x - y); return { avg: +(a.reduce((p, c) => p + c, 0) / a.length).toFixed(2), p95: +b[Math.floor(b.length * 0.95)].toFixed(2) }; };
  return { level, bots: G.bots.length, reds: G.reds.length, parts: G.parts.length, sim: st(sim), draw: st(draw),
    calls: Math.round(calls / frames), tris: Math.round(tris / frames), px: renderer.domElement.width + 'x' + renderer.domElement.height, Q };
}
window.__rs = { Q, bench, renderer, scene, ambient, envTex, get G() { return G; }, save, update, render, newGame, startPlay, fireMega, camera, setLevel(n) { save.level = n; persist(); newGame(); showMenu(); } };
