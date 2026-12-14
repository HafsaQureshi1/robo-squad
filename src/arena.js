import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/* Field: x in [-FIELD_W, FIELD_W], cannon near z = 1.5, enemy fort at z = FORT_Z */
export const FIELD_W = 4.6;
export const FORT_Z = -27;

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function colorize(geo, hex, matrix) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}
const M = (x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
// 2 bevel segments: same rounded look at game distance, about half the triangles of 3
const rbox = (w, h, d, r = 0.08) => new RoundedBoxGeometry(w, h, d, 2, r);
const mat = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0, envMapIntensity: 0.3, ...o });

function sandTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffd77a'; ctx.fillRect(0, 0, 512, 512);
  const r = mulberry32(7);
  // soft dunes: big low-alpha blobs, then grains
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = r() < 0.5 ? 'rgba(255,236,160,0.35)' : 'rgba(240,186,90,0.22)';
    ctx.beginPath(); ctx.ellipse(r() * 512, r() * 512, 30 + r() * 60, 12 + r() * 20, r() * 3, 0, 6.3); ctx.fill();
  }
  for (let i = 0; i < 5000; i++) {
    ctx.fillStyle = r() < 0.5 ? 'rgba(214,150,60,0.35)' : 'rgba(255,246,210,0.5)';
    ctx.fillRect(r() * 512, r() * 512, 2, 2);
  }
  // tiny pebbles / shells in pure colours
  const pc = ['#ff2b4a', '#00cfff', '#ffffff', '#ff7a00'];
  for (let i = 0; i < 26; i++) { ctx.fillStyle = pc[i % 4]; ctx.beginPath(); ctx.arc(r() * 512, r() * 512, 2.5 + r() * 2, 0, 6.3); ctx.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function skyMesh() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x1f8fff) }, bot: { value: new THREE.Color(0xbdeaff) } },
    vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vp; void main(){ gl_FragColor = vec4(mix(bot, top, smoothstep(-0.05, 0.5, vp.y)), 1.0); }',
  }));
  m.renderOrder = -10;
  return m;
}

function seaMesh() {
  const geo = new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, ca: { value: new THREE.Color(0.0, 0.6, 0.95) }, cb: { value: new THREE.Color(0.15, 0.86, 1.0) } },
    vertexShader: 'varying vec3 wp; void main(){ vec4 w = modelMatrix*vec4(position,1.0); wp = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform float t; uniform vec3 ca; uniform vec3 cb; varying vec3 wp;
      void main(){
        vec2 p = wp.xz*0.22;
        float w = sin(p.x + t*0.7)*sin(p.y*1.3 + t*0.5) + 0.5*sin(p.x*2.1 - t)*sin(p.y*1.7 + t*0.8);
        vec3 c = mix(ca, cb, 0.5 + 0.3*w);
        c = mix(c, vec3(1.0), smoothstep(0.85, 1.05, w)*0.7);
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  m.position.y = -0.6;
  return m;
}

/* palm: curved trunk of segments + drooping fronds */
function palmGeo(r) {
  const parts = [];
  const trunk = 0xc98a3c, ring = 0xa86a28, leaf = 0x16c44a, leafD = 0x0d9a3a;
  const h = 2.6 + r() * 1.4, lean = (r() - 0.5) * 0.5;
  let x = 0, y = 0;
  const seg = 7;
  for (let i = 0; i < seg; i++) {
    const s = 1 - i * 0.06;
    parts.push(colorize(new THREE.CylinderGeometry(0.14 * s, 0.17 * s, h / seg, 7), i % 2 ? trunk : ring,
      M(x, y + h / seg / 2, 0, 1, 1, 1, 0, 0, -lean * (i / seg))));
    y += h / seg; x += lean * (i / seg) * (h / seg);
  }
  const fronds = 7;
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + r();
    const g = new THREE.ConeGeometry(0.32, 1.9, 4, 1).rotateX(Math.PI / 2).translate(0, 0, 0.95).scale(1, 0.25, 1);
    parts.push(colorize(g, i % 2 ? leaf : leafD, M(x, y, 0, 1, 1, 1, a, 0.45 + r() * 0.2, 0)));
  }
  parts.push(colorize(new THREE.SphereGeometry(0.13, 8, 6), 0x7a4a1a, M(x + 0.1, y - 0.12, 0.08)));
  parts.push(colorize(new THREE.SphereGeometry(0.13, 8, 6), 0x7a4a1a, M(x - 0.08, y - 0.14, -0.06)));
  return mergeGeometries(parts);
}

function bushGeo(r, cols) {
  const parts = [];
  const n = 3 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const s = 0.35 + r() * 0.35;
    parts.push(colorize(new THREE.IcosahedronGeometry(s, 1), cols[i % cols.length], M((r() - 0.5) * 0.9, s * 0.6, (r() - 0.5) * 0.9)));
  }
  return mergeGeometries(parts);
}

export function createArena(scene, opt = {}) {
  // lite: the big flat surfaces (sand, island) use Lambert shading. They are matte (roughness 0.95) so
  // they look the same, but cost far less per pixel, and they cover most of the screen.
  const flat = (o) => opt.lite ? new THREE.MeshLambertMaterial(o) : new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.2, ...o });
  const sky = skyMesh();
  scene.add(sky);
  const sea = seaMesh();
  scene.add(sea);
  const r = mulberry32(42);

  // beach island the field sits on
  const island = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48), flat({ color: 0xffe39a }));
  island.scale.set(15, 1, 34); island.position.set(0, -0.52, -16);
  island.receiveShadow = true;
  scene.add(island);

  // sand play field
  const sandTex = sandTexture();
  sandTex.repeat.set(2, 9);
  const field = new THREE.Mesh(new THREE.PlaneGeometry(FIELD_W * 2 + 0.4, 48).rotateX(-Math.PI / 2),
    flat({ map: sandTex }));
  field.position.set(0, 0, -16);
  field.receiveShadow = true;
  scene.add(field);

  // blue walls: chunky segments with white caps
  const wall = [];
  const BLUE = 0x0a4dff, CAP = 0x3d8bff, WHITE = 0xffffff;
  for (const s of [-1, 1]) {
    for (let z = 4; z > FORT_Z - 2; z -= 3) {
      const x = s * (FIELD_W + 0.45);
      wall.push(colorize(rbox(0.7, 0.9, 2.9, 0.12), BLUE, M(x, 0.45, z - 1.5)));
      wall.push(colorize(rbox(0.78, 0.16, 2.95, 0.07), CAP, M(x, 0.95, z - 1.5)));
      wall.push(colorize(rbox(0.72, 0.1, 0.4, 0.04), WHITE, M(x, 0.62, z - 1.5)));
    }
  }
  const walls = new THREE.Mesh(mergeGeometries(wall), mat({ roughness: 0.45 }));
  walls.castShadow = walls.receiveShadow = true;
  scene.add(walls);

  // greenery outside the walls
  const greens = [];
  const bushCols = [[0x16c44a, 0x0d9a3a, 0x3bd94a], [0x0d9a3a, 0x16c44a], [0xff2b8a, 0x16c44a, 0x0d9a3a]];
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1;
    const z = 6 - (i / 26) * 46 + r() * 1.5;
    const x = s * (FIELD_W + 1.6 + r() * 3.5);
    const m = M(x, 0, z, 1, 1, 1, r() * 6.3);
    if (r() < 0.45) greens.push(palmGeo(r).applyMatrix4(m));
    greens.push(bushGeo(r, bushCols[i % 3]).applyMatrix4(M(x + (r() - 0.5), 0, z + 1.2)));
    if (r() < 0.4) greens.push(colorize(new THREE.DodecahedronGeometry(0.5 + r() * 0.4, 0), 0xb8c4e0, M(x - s * 0.8, 0.2, z - 1, 1, 0.7, 1, r() * 3)));
  }
  const green = new THREE.Mesh(mergeGeometries(greens), mat({ roughness: 0.6, flatShading: true }));
  green.castShadow = true;
  scene.add(green);

  // fort behind the towers: red/ink walls with a gate
  const fort = [];
  const RED = 0xff2b4a, RED_D = 0xc8102e, INK = 0x14213d, STEEL = 0x3a4a72, YEL = 0xffd400;
  fort.push(colorize(rbox(FIELD_W * 2 + 1.6, 2.2, 1.4, 0.15), RED, M(0, 1.1, FORT_Z - 2.6)));
  fort.push(colorize(rbox(FIELD_W * 2 + 1.8, 0.35, 1.6, 0.1), RED_D, M(0, 2.3, FORT_Z - 2.6)));
  for (let i = -4; i <= 4; i++) fort.push(colorize(rbox(0.6, 0.5, 0.5, 0.08), RED, M(i * 1.15, 2.7, FORT_Z - 2.1)));
  fort.push(colorize(rbox(2.6, 2.4, 0.4, 0.12), INK, M(0, 1.2, FORT_Z - 1.85)));
  fort.push(colorize(rbox(2.0, 1.8, 0.2, 0.1), STEEL, M(0, 1.0, FORT_Z - 1.6)));
  for (let i = -2; i <= 2; i++) fort.push(colorize(rbox(0.12, 1.7, 0.12, 0.04), YEL, M(i * 0.36, 1.0, FORT_Z - 1.45)));
  fort.push(colorize(new THREE.OctahedronGeometry(0.42, 0), YEL, M(0, 2.85, FORT_Z - 1.75, 1, 1, 0.5)));
  const fortMesh = new THREE.Mesh(mergeGeometries(fort), mat({ roughness: 0.5 }));
  fortMesh.castShadow = fortMesh.receiveShadow = true;
  scene.add(fortMesh);

  // one look per world: sand, sea, walls, island rim, sky, plants
  const THEMES = [
    { sand: 0xffffff, island: 0xffe39a, seaA: [0.0, 0.6, 0.95], seaB: [0.15, 0.86, 1.0], walls: 0xffffff, sky: 0x1f8fff, green: 0xffffff },  // Sandy Shore
    { sand: 0xfff4dc, island: 0xfff1c4, seaA: [0.0, 0.72, 0.8], seaB: [0.3, 1.0, 0.92], walls: 0x9fe8ff, sky: 0x00b4f0, green: 0xc8ffd0 },   // Palm Bay
    { sand: 0xffb47a, island: 0xff9a52, seaA: [0.05, 0.35, 0.9], seaB: [0.2, 0.6, 1.0], walls: 0xd0b8ff, sky: 0x2a6bff, green: 0xffd08a },   // Red Rocks
    { sand: 0xc9d4ea, island: 0xaab8d4, seaA: [0.02, 0.25, 0.6], seaB: [0.1, 0.45, 0.85], walls: 0xb8c8e8, sky: 0x1b4fc0, green: 0xb0c8c0 }, // Iron Coast
    { sand: 0xead2ff, island: 0xd9b8ff, seaA: [0.2, 0.25, 0.9], seaB: [0.45, 0.5, 1.0], walls: 0xe0b0ff, sky: 0x5a3df0, green: 0xf0c0ff },   // Giant Isle
  ];
  function setTheme(i) {
    const T = THEMES[i % THEMES.length];
    field.material.color.setHex(T.sand);
    island.material.color.setHex(T.island);
    walls.material.color.setHex(T.walls);
    green.material.color.setHex(T.green);
    sea.material.uniforms.ca.value.setRGB(...T.seaA);
    sea.material.uniforms.cb.value.setRGB(...T.seaB);
    sky.material.uniforms.top.value.setHex(T.sky);
  }
  return {
    setTheme,
    update(t) { sea.material.uniforms.t.value = t; },
  };
}

/* Gate row: blue posts + a beam, panels placed by the caller */
export function gatePostsGeo() {
  const BLUE = 0x0a4dff, NAVY = 0x0b2a9a, WHITE = 0xffffff;
  return mergeGeometries([
    colorize(rbox(0.5, 1.5, 0.6, 0.1), BLUE, M(0, 0.75, 0)),
    colorize(rbox(0.6, 0.18, 0.7, 0.06), WHITE, M(0, 1.55, 0)),
    colorize(rbox(0.56, 0.2, 0.66, 0.06), NAVY, M(0, 0.1, 0)),
  ]);
}

/* Enemy tower: drum + cannon top. body vertex-coloured. */
export function towerGeo() {
  const RED = 0xff2b4a, RED_D = 0xc8102e, INK = 0x14213d, STEEL = 0x5a6a92, WHITE = 0xffffff;
  return mergeGeometries([
    colorize(new THREE.CylinderGeometry(1.05, 1.15, 0.5, 28), INK, M(0, 0.25, 0)),
    colorize(new THREE.CylinderGeometry(0.9, 0.95, 2.0, 28), RED, M(0, 1.5, 0)),
    colorize(new THREE.CylinderGeometry(0.93, 0.93, 0.16, 28), WHITE, M(0, 1.1, 0)),
    colorize(new THREE.CylinderGeometry(0.93, 0.93, 0.16, 28), WHITE, M(0, 1.9, 0)),
    colorize(new THREE.CylinderGeometry(1.05, 0.95, 0.35, 28), RED_D, M(0, 2.65, 0)),
    colorize(new THREE.CylinderGeometry(0.75, 0.85, 0.55, 28), STEEL, M(0, 3.05, 0)),
    colorize(new THREE.SphereGeometry(0.55, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), RED, M(0, 3.3, 0)),
    colorize(new THREE.CylinderGeometry(0.16, 0.2, 0.9, 12), INK, M(0, 3.45, 0.55, 1, 1, 1, 0, Math.PI / 2 - 0.25)),
    colorize(new RoundedBoxGeometry(0.7, 0.6, 0.2, 2, 0.08), INK, M(0, 1.5, 0.88)),
  ]);
}
