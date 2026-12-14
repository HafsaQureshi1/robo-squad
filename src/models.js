import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const FONT = '"Lilita One", sans-serif';

/* Pinned palette: pure, high-contrast (owner's Drop Rush / Bolt Pop + squad-shooter refs) */
export const PAL = {
  ink: 0x14213d, blue: 0x0a4dff, yellow: 0xffd400, red: 0xff2b4a, green: 0x3bd94a,
  cyan: 0x00cfff, pink: 0xff0a96, white: 0xffffff, orange: 0xff7a00,
};

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Bake a transform + flat vertex colour into a non-indexed copy of geo. */
function part(geo, hex, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = [], [sx = 1, sy = 1, sz = 1] = []) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
  g.applyMatrix4(_m);
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}

const rbox = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 3, r);
const sph = (r, w = 18, h = 12) => new THREE.SphereGeometry(r, w, h);
/* Level of detail for crowd units. They are ~20 px tall in game, so 'low' keeps the same silhouette
   and colours with ~8x fewer triangles. 'high' is for key art and close-ups. */
function lodKit(lod) {
  const k = lod === 'low' ? 0.4 : 1;
  const n = (v, min) => Math.max(min, Math.round(v * k));
  return {
    rb: (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, lod === 'low' ? 1 : 3, r),
    sp: (r, w = 18, h = 12) => new THREE.SphereGeometry(r, n(w, 8), n(h, 6)),
    sph2: (r, w, h, a, b, c, d) => new THREE.SphereGeometry(r, n(w, 8), n(h, 5), a, b, c, d),
    cyl: (a, b, h, seg) => new THREE.CylinderGeometry(a, b, h, n(seg, 6)),
    cone: (r, h, seg) => new THREE.ConeGeometry(r, h, n(seg, 5)),
  };
}

/* ---------------- Robot (faces -z, camera sees its back) ---------------- */
export function robotGeometries(lod = 'high') {
  const { rb, sp, sph2, cyl, cone } = lodKit(lod);
  const WHITE = 0xffffff, BLUE = PAL.blue, NAVY = 0x0b1f66, DARK = 0x1a2033, YEL = PAL.yellow, STEEL = 0x9aa7c7;
  const body = [
    part(rb(0.14, 0.22, 0.16, 0.05), DARK, [-0.12, 0.15, 0]),
    part(rb(0.14, 0.22, 0.16, 0.05), DARK, [0.12, 0.15, 0]),
    part(rb(0.19, 0.1, 0.26, 0.04), YEL, [-0.12, 0.05, -0.03]),
    part(rb(0.19, 0.1, 0.26, 0.04), YEL, [0.12, 0.05, -0.03]),
    part(rb(0.5, 0.4, 0.36, 0.12), BLUE, [0, 0.47, 0]),
    part(rb(0.52, 0.08, 0.38, 0.04), NAVY, [0, 0.31, 0]),
    part(sp(0.3, 24, 16), WHITE, [0, 0.93, 0], [], [1.05, 0.92, 1]),
    part(sph2(0.31, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), BLUE, [0, 0.95, 0], [], [1.06, 0.95, 1.02]),
    part(rb(0.08, 0.1, 0.5, 0.04), YEL, [0, 1.22, 0]),
    part(cyl(0.085, 0.085, 0.08, 16), YEL, [-0.32, 0.92, 0], [0, 0, Math.PI / 2]),
    part(cyl(0.085, 0.085, 0.08, 16), YEL, [0.32, 0.92, 0], [0, 0, Math.PI / 2]),
    part(rb(0.34, 0.3, 0.14, 0.06), DARK, [0, 0.5, 0.22]),
    part(rb(0.38, 0.06, 0.16, 0.03), YEL, [0, 0.64, 0.22]),
    part(rb(0.13, 0.28, 0.14, 0.06), BLUE, [-0.31, 0.5, -0.08], [-1.1, 0, 0]),
    part(rb(0.13, 0.28, 0.14, 0.06), BLUE, [0.31, 0.5, -0.08], [-1.1, 0, 0]),
    part(sp(0.08, 12, 8), WHITE, [-0.31, 0.56, -0.22]),
    part(sp(0.08, 12, 8), WHITE, [0.31, 0.56, -0.22]),
    part(rb(0.14, 0.15, 0.48, 0.04), DARK, [0.16, 0.55, -0.36]),
    part(cyl(0.055, 0.055, 0.12, 10), STEEL, [0.16, 0.55, -0.64], [Math.PI / 2, 0, 0]),
    part(cyl(0.018, 0.018, 0.2, 6), STEEL, [0.14, 1.3, 0.06]),
  ];
  const glow = [
    part(cyl(0.06, 0.06, 0.03, 14), PAL.cyan, [0, 0.47, 0.3], [Math.PI / 2, 0, 0]),
    part(sp(0.05, 10, 8), PAL.yellow, [0.14, 1.42, 0.06]),
    part(rb(0.38, 0.12, 0.05, 0.04), PAL.cyan, [0, 0.93, -0.28]),
  ];
  return { body: mergeGeometries(body), glow: mergeGeometries(glow) };
}

/* ---------------- Red grunt (faces +z, towards the squad) ----------------
   A chunky bean-shaped brute: one red body with the face on it, stubby fists.
   body = fixed colours; shirt = horns + belt, white, tinted per instance (kind accent) */
export function zombieGeometries(lod = 'high') {
  const { rb, sp, sph2, cyl, cone } = lodKit(lod);
  const RED = PAL.red, RED_D = 0xc8102e, BELLY = 0xff7a8c, INK = 0x14213d;
  const body = [
    // stubby legs
    part(rb(0.2, 0.2, 0.22, 0.07), RED_D, [-0.15, 0.1, 0]),
    part(rb(0.2, 0.2, 0.22, 0.07), RED_D, [0.15, 0.1, 0]),
    // bean body (head + torso in one)
    part(sp(0.4, 28, 20), RED, [0, 0.58, 0], [], [0.92, 1.02, 0.78]),
    part(sp(0.26, 20, 14), BELLY, [0, 0.42, 0.13], [], [1, 0.9, 0.6]),
    // angry face
    part(sp(0.095, 14, 10), 0xffffff, [-0.13, 0.72, 0.27], [], [1, 0.85, 0.5]),
    part(sp(0.095, 14, 10), 0xffffff, [0.13, 0.72, 0.27], [], [1, 0.85, 0.5]),
    part(sp(0.045, 10, 8), INK, [-0.12, 0.71, 0.315]),
    part(sp(0.045, 10, 8), INK, [0.12, 0.71, 0.315]),
    part(rb(0.16, 0.05, 0.05, 0.02), INK, [-0.13, 0.81, 0.27], [0, 0, -0.35]),
    part(rb(0.16, 0.05, 0.05, 0.02), INK, [0.13, 0.81, 0.27], [0, 0, 0.35]),
    part(rb(0.2, 0.07, 0.05, 0.03), INK, [0, 0.57, 0.3]),
    part(cone(0.025, 0.06, 6), 0xffffff, [-0.06, 0.59, 0.32], [Math.PI, 0, 0]),
    part(cone(0.025, 0.06, 6), 0xffffff, [0.06, 0.59, 0.32], [Math.PI, 0, 0]),
    // fists up, ready to punch
    part(rb(0.13, 0.26, 0.14, 0.06), RED, [-0.39, 0.55, 0.06], [0.5, 0, 0.25]),
    part(rb(0.13, 0.26, 0.14, 0.06), RED, [0.39, 0.55, 0.06], [0.5, 0, -0.25]),
    part(sp(0.1, 12, 10), RED_D, [-0.42, 0.65, 0.17]),
    part(sp(0.1, 12, 10), RED_D, [0.42, 0.65, 0.17]),
  ];
  const shirt = [
    // two horns
    part(cone(0.07, 0.2, 10), 0xffffff, [-0.17, 0.98, 0], [0, 0, 0.35]),
    part(cone(0.07, 0.2, 10), 0xffffff, [0.17, 0.98, 0], [0, 0, -0.35]),
    // belt + buckle
    part(cyl(0.335, 0.34, 0.08, 24), 0xffffff, [0, 0.29, 0], [], [1, 1, 0.82]),
    part(rb(0.1, 0.1, 0.04, 0.02), 0xffffff, [0, 0.29, 0.29]),
  ];
  return { body: mergeGeometries(body), shirt: mergeGeometries(shirt) };
}

export function toonishMaterial(opts = {}) {
  return new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, envMapIntensity: 0.35, ...opts });
}

/* ---------------- Boss: Red Giant ---------------- */
export function makeBoss(zGeo, accent = PAL.yellow) {
  const g = new THREE.Group();
  const bodyMat = toonishMaterial({ vertexColors: true, emissive: 0x000000 });
  const body = new THREE.Mesh(zGeo.body, bodyMat);
  body.castShadow = true;
  g.add(body);
  const shirtMat = toonishMaterial({ color: accent, emissive: 0x000000, metalness: 0.2, roughness: 0.4 });
  const shirt = new THREE.Mesh(zGeo.shirt, shirtMat);
  shirt.castShadow = true;
  g.add(shirt);
  // glowing eyes
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 4.6, 0.6), toneMapped: false });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(sph(0.04, 10, 8), glow);
    e.position.set(0.12 * s, 0.71, 0.33); g.add(e);
  }
  // spiked shoulder pads + crown of spikes
  const steel = toonishMaterial({ color: PAL.ink, metalness: 0.3, roughness: 0.4 });
  const gold = toonishMaterial({ color: PAL.yellow, metalness: 0.2, roughness: 0.35 });
  for (const s of [-1, 1]) {
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), steel);
    pad.position.set(0.33 * s, 0.82, 0); pad.scale.set(1.1, 0.85, 1.1); pad.rotation.z = -0.4 * s; g.add(pad);
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.11, 8), gold);
      sp.position.set(0.33 * s + (i - 1) * 0.06 * s, 0.93 - Math.abs(i - 1) * 0.02, (i - 1) * 0.05); g.add(sp);
    }
  }
  const crown = new THREE.Group();
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.07, 20), gold);
  crown.add(band);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const sp = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12, 8), gold);
    sp.position.set(Math.cos(a) * 0.16, 0.09, Math.sin(a) * 0.16); crown.add(sp);
  }
  crown.position.set(0, 0.99, 0);
  g.add(crown);
  g.userData = { bodyMat, shirtMat };
  return g;
}

/* ---------------- Toxic barrel (boss throw) ---------------- */
export function makeBarrel() {
  const g = new THREE.Group();
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.9, 18), toonishMaterial({ color: PAL.yellow }));
  g.add(drum);
  const band = toonishMaterial({ color: PAL.ink });
  for (const y of [-0.28, 0.28]) {
    const b = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.035, 6, 24), band);
    b.rotation.x = Math.PI / 2; b.position.y = y; g.add(b);
  }
  const goo = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 18), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 3, 0.6), toneMapped: false }));
  goo.position.y = 0.46; g.add(goo);
  return g;
}

/* ---------------- Canvas texture helpers ---------------- */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export function gateLabel(op, val) {
  if (op === '+') return (val >= 0 ? '+' : '−') + Math.abs(val);
  if (op === 'x') return '×' + val;
  return '÷' + val;
}
export const gateIsGood = (op, val) => op === 'x' || (op === '+' && val >= 0);

export function drawGate(canvas, op, val) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const kind = op === 'x' ? 'mul' : gateIsGood(op, val) ? 'good' : 'bad';
  const fill = { good: 'rgba(10,77,255,0.82)', bad: 'rgba(255,43,74,0.84)', mul: 'rgba(255,212,0,0.9)' }[kind];
  const ink = kind === 'mul' ? '#14213d' : '#ffffff';
  roundRect(ctx, 8, 8, W - 16, H - 16, 30);
  ctx.fillStyle = fill; ctx.fill();
  // light upper band (flat, no gradient)
  roundRect(ctx, 22, 20, W - 44, H * 0.3, 20);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
  roundRect(ctx, 8, 8, W - 16, H - 16, 30);
  ctx.lineWidth = 12; ctx.strokeStyle = '#ffffff'; ctx.stroke();
  const txt = gateLabel(op, val);
  ctx.font = `${txt.length > 4 ? 150 : 190}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  if (kind !== 'mul') { ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(20,33,61,0.55)'; ctx.strokeText(txt, W / 2, H / 2 + 12); }
  ctx.fillStyle = ink; ctx.fillText(txt, W / 2, H / 2 + 12);
}

export function makeGatePanel(op, val, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 340;
  drawGate(canvas, op, val);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  mesh.renderOrder = 2;
  mesh.userData = { canvas, tex };
  return mesh;
}

/* drawn icons for canvas labels (no emoji) */
function botIcon(ctx, x, y, s, col) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.fillStyle = col;
  roundRect(ctx, -14, -10, 28, 22, 8); ctx.fill();
  ctx.fillRect(-1.5, -18, 3, 8); ctx.beginPath(); ctx.arc(0, -19, 3.5, 0, 6.3); ctx.fill();
  ctx.fillStyle = '#0a4dff'; roundRect(ctx, -9, -4, 18, 8, 4); ctx.fill();
  ctx.restore();
}
function boltIcon(ctx, x, y, s, col) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.fillStyle = col;
  ctx.beginPath(); ctx.moveTo(4, -20); ctx.lineTo(-12, 3); ctx.lineTo(-1, 3); ctx.lineTo(-5, 20); ctx.lineTo(12, -4); ctx.lineTo(1, -4); ctx.closePath(); ctx.fill();
  ctx.restore();
}

export function drawPodLabel(canvas, hp, reward) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const bots = reward.type === 'robots';
  roundRect(ctx, W * 0.14, 10, W * 0.72, 88, 44);
  ctx.fillStyle = bots ? '#0a4dff' : '#ffd400'; ctx.fill();
  ctx.lineWidth = 6; ctx.strokeStyle = '#fff'; ctx.stroke();
  const txtCol = bots ? '#fff' : '#14213d';
  if (bots) botIcon(ctx, W * 0.33, 56, 1.35, '#fff'); else boltIcon(ctx, W * 0.33, 54, 1.4, '#14213d');
  ctx.font = `62px ${FONT}`; ctx.fillStyle = txtCol;
  ctx.fillText(bots ? `+${reward.n}` : 'FIRE', W * 0.58, 58);
  ctx.font = `118px ${FONT}`;
  ctx.lineWidth = 18; ctx.strokeStyle = '#14213d';
  ctx.strokeText(String(Math.ceil(hp)), W / 2, 180);
  ctx.fillStyle = '#ffffff'; ctx.fillText(String(Math.ceil(hp)), W / 2, 180);
}

export function makeSprite(drawFn, w, h, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  drawFn(canvas);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, depthTest: false, toneMapped: false }));
  sp.scale.set(scale, scale * h / w, 1);
  sp.renderOrder = 5;
  sp.userData = { canvas, tex };
  return sp;
}

/* ---------------- Supply crate ---------------- */
export function makePodMesh() {
  const g = new THREE.Group();
  const body = toonishMaterial({ color: 0xffffff, roughness: 0.45 });
  const yel = toonishMaterial({ color: PAL.yellow });
  const ink = toonishMaterial({ color: PAL.ink });
  const box = new THREE.Mesh(new RoundedBoxGeometry(1.7, 1.2, 1.3, 3, 0.14), body);
  box.position.y = 0.6; box.castShadow = true; g.add(box);
  for (const y of [0.22, 0.98]) {
    const s = new THREE.Mesh(new RoundedBoxGeometry(1.74, 0.16, 1.34, 2, 0.05), yel);
    s.position.y = y; g.add(s);
  }
  for (const x of [-0.6, 0.6]) {
    const s = new THREE.Mesh(new RoundedBoxGeometry(0.12, 1.24, 1.34, 2, 0.04), ink);
    s.position.set(x, 0.6, 0); g.add(s);
  }
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 0.02),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 3, 4.5), toneMapped: false }));
  core.position.set(0, 0.6, 0.66); g.add(core);
  return g;
}

/* ---------------- Laser fence ---------------- */
export function makeLaserMesh(len) {
  const g = new THREE.Group();
  const post = toonishMaterial({ color: PAL.ink });
  const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 0.5, 0.8), toneMapped: false });
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.9, 4, 10), post);
    p.position.set(s * len / 2, 0.6, 0); p.castShadow = true; g.add(p);
    const tip = new THREE.Mesh(sph(0.12, 12, 8), red);
    tip.position.set(s * len / 2, 1.2, 0); g.add(tip);
  }
  for (const y of [0.35, 0.7]) {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 8), red);
    beam.rotation.z = Math.PI / 2; beam.position.y = y; g.add(beam);
  }
  return g;
}
