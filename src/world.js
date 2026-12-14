import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const HALF_W = 4.3;
export const ARENA_R = 8.5;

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
const M = (x, y, z, sx = 1, sy = 1, sz = 1, ry = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));

function roadTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3b4256'; ctx.fillRect(0, 0, 512, 512);
  // speckle
  for (let i = 0; i < 4000; i++) {
    const v = 80 + Math.random() * 40;
    ctx.fillStyle = `rgba(${v - 20},${v - 14},${v + 4},0.35)`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  // edge lines
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(20, 0, 10, 512); ctx.fillRect(482, 0, 10, 512);
  // dashed lanes
  for (const x of [170, 337]) for (let y = 0; y < 512; y += 128) ctx.fillRect(x, y + 20, 8, 70);
  // chevrons hint in the middle lane every tile
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function skyMesh() {
  const geo = new THREE.SphereGeometry(400, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x1f8fff) }, mid: { value: new THREE.Color(0x7fd0ff) }, bot: { value: new THREE.Color(0xdff5ff) } },
    vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vp;
      void main(){ float h = vp.y; vec3 c = h > 0.08 ? mix(mid, top, smoothstep(0.08, 0.6, h)) : mix(bot, mid, smoothstep(-0.1, 0.08, h));
      gl_FragColor = vec4(c,1.0); }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = -10;
  return m;
}

function seaMesh() {
  const geo = new THREE.PlaneGeometry(900, 1600, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, fogC: { value: new THREE.Color(0xcdefff) }, camZ: { value: 0 } },
    vertexShader: `varying vec3 wp; void main(){ vec4 w = modelMatrix*vec4(position,1.0); wp = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float t; uniform vec3 fogC; uniform float camZ; varying vec3 wp;
      float n(vec2 p){ return sin(p.x)*sin(p.y); }
      void main(){
        vec2 p = wp.xz*0.18;
        float w = n(p + vec2(t*0.6, t*0.3)) + 0.5*n(p*2.3 - vec2(t*0.8, -t*0.4));
        vec3 deep = vec3(0.0,0.62,0.94), shallow = vec3(0.18,0.85,1.0);
        vec3 c = mix(deep, shallow, 0.5 + 0.35*w);
        float foam = smoothstep(0.82, 1.0, w);
        c = mix(c, vec3(1.0), foam*0.8);
        float d = length(wp.xz - vec2(0.0, camZ));
        float f = smoothstep(60.0, 280.0, d);
        gl_FragColor = vec4(mix(c, fogC, f), 1.0);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = -6;
  return m;
}

function islandGeo(rng) {
  const parts = [];
  const r = 3 + rng() * 5;
  parts.push(colorize(new THREE.CylinderGeometry(r, r * 1.05, 1.2, 12), 0x3bd94a, M(0, 0, 0)));
  parts.push(colorize(new THREE.ConeGeometry(r * 1.02, r * 1.7, 12), 0xe8a75a, M(0, -0.6 - r * 0.85, 0, 1, 1, 1, Math.PI)));
  parts.push(colorize(new THREE.ConeGeometry(r * 0.6, r * 1.1, 9), 0xc98a45, M(r * 0.3, -1.2 - r * 0.9, r * 0.2, 1, 1, 1, Math.PI)));
  const trees = 2 + Math.floor(rng() * 4);
  const leafCols = [0x00d68f, 0xffd400, 0xff0a96, 0x3bd94a, 0xff7a00];
  for (let i = 0; i < trees; i++) {
    const a = rng() * Math.PI * 2, d = rng() * r * 0.7;
    const x = Math.cos(a) * d, z = Math.sin(a) * d, h = 1.2 + rng() * 1.6;
    parts.push(colorize(new THREE.CylinderGeometry(0.15, 0.22, h, 6), 0x8a5a3c, M(x, 0.6 + h / 2, z)));
    const lc = leafCols[Math.floor(rng() * leafCols.length)];
    const s = 0.9 + rng() * 0.8;
    parts.push(colorize(new THREE.IcosahedronGeometry(s, 1), lc, M(x, 0.6 + h + s * 0.6, z)));
    parts.push(colorize(new THREE.IcosahedronGeometry(s * 0.7, 1), lc, M(x + s * 0.5, 0.6 + h + s * 0.2, z)));
  }
  // slime crystals
  if (rng() < 0.6) for (let i = 0; i < 3; i++) {
    const a = rng() * 6.28, d = rng() * r * 0.6;
    parts.push(colorize(new THREE.OctahedronGeometry(0.4 + rng() * 0.4, 0), 0x00cfff, M(Math.cos(a) * d, 1.0, Math.sin(a) * d, 0.6, 1.6, 0.6, rng())));
  }
  return mergeGeometries(parts);
}

function cloudGeo(rng) {
  const parts = [];
  const n = 4 + Math.floor(rng() * 4);
  for (let i = 0; i < n; i++) {
    const s = 2 + rng() * 3;
    parts.push(colorize(new THREE.IcosahedronGeometry(s, 2), 0xffffff, M(i * 2.6 - n * 1.3, rng() * 1.5, rng() * 2, 1, 0.75, 1)));
  }
  return mergeGeometries(parts);
}

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Static scenery shared by every level. Level-specific parts (road length, arena) via build(level). */
export function createWorld(scene) {
  scene.add(skyMesh());
  const sea = seaMesh();
  scene.add(sea);

  const rng = mulberry32(42);
  const deco = new THREE.Group();
  scene.add(deco);
  const decoMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true, envMapIntensity: 0.2 });
  const cloudMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.25 });
  const islandGeos = Array.from({ length: 6 }, () => islandGeo(rng));
  const cloudGeos = Array.from({ length: 4 }, () => cloudGeo(rng));

  const roadTex = roadTexture();
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.75, metalness: 0.05 });
  const sideMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, envMapIntensity: 0.2 });
  const underMat = new THREE.MeshStandardMaterial({ color: 0x9aa8c8, roughness: 0.8 });
  const kc = document.createElement('canvas'); kc.width = 8; kc.height = 64;
  const kx = kc.getContext('2d');
  kx.fillStyle = '#ff2b4a'; kx.fillRect(0, 0, 8, 32); kx.fillStyle = '#ffffff'; kx.fillRect(0, 32, 8, 32);
  const kerbTex = new THREE.CanvasTexture(kc); kerbTex.colorSpace = THREE.SRGBColorSpace; kerbTex.wrapS = kerbTex.wrapT = THREE.RepeatWrapping; kerbTex.magFilter = THREE.NearestFilter;
  const neon = new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.6 });
  const neonPink = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.6, 0.9), toneMapped: false });

  let levelGroup = null;

  function build(L) {
    if (levelGroup) { scene.remove(levelGroup); levelGroup.traverse(o => o.geometry && o.geometry.dispose()); }
    const g = new THREE.Group();
    levelGroup = g;
    scene.add(g);
    const start = 30, end = -L + 4; // road ends where arena starts
    const len = start - end;
    const roadGeo = new THREE.BoxGeometry(HALF_W * 2, 0.6, len);
    // scale uvs on the top face so the texture repeats along z
    const uv = roadGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * len / 9);
    const road = new THREE.Mesh(roadGeo, [sideMat, sideMat, roadMat, underMat, sideMat, sideMat]);
    road.position.set(0, -0.3, (start + end) / 2);
    road.receiveShadow = true;
    g.add(road);
    // rails with neon strips
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.5, len), sideMat);
      rail.position.set(s * (HALF_W + 0.17), 0.15, (start + end) / 2);
      rail.castShadow = true; rail.receiveShadow = true;
      g.add(rail);
      const kerbGeo = new THREE.BoxGeometry(0.36, 0.14, len);
      const kuv = kerbGeo.attributes.uv; // top face: v runs along z
      for (let i = 0; i < kuv.count; i++) { kuv.setX(i, kuv.getX(i) * len / 3); kuv.setY(i, kuv.getY(i) * len / 3); }
      const strip = new THREE.Mesh(kerbGeo, neon);
      strip.position.set(s * (HALF_W + 0.17), 0.46, (start + end) / 2);
      g.add(strip);
    }
    // pillars into the sea
    for (let z = start - 10; z > end; z -= 22) {
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 6, 12), underMat);
        p.position.set(s * (HALF_W - 1), -3.4, z);
        g.add(p);
      }
    }
    // arena
    const az = -L - ARENA_R + 6;
    const arena = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_R, ARENA_R * 0.9, 0.6, 48), roadMat.clone());
    arena.material.map = null; arena.material.color.set(0x3b4256);
    arena.position.set(0, -0.3, az); arena.receiveShadow = true;
    g.add(arena);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R - 0.05, 0.08, 8, 64), neonPink);
    ring.rotation.x = Math.PI / 2; ring.position.set(0, 0.02, az); g.add(ring);
    const inner = new THREE.Mesh(new THREE.RingGeometry(ARENA_R * 0.45, ARENA_R * 0.5, 48),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 }));
    inner.rotation.x = -Math.PI / 2; inner.position.set(0, 0.01, az); g.add(inner);
    const apron = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_R + 0.3, ARENA_R + 0.3, 0.5, 48), sideMat);
    apron.position.set(0, -0.36, az); g.add(apron);
    // checkered finish strip before arena
    const cc = document.createElement('canvas'); cc.width = 256; cc.height = 32;
    const cx = cc.getContext('2d');
    for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { cx.fillStyle = (i + j) % 2 ? '#111' : '#fff'; cx.fillRect(i * 16, j * 16, 16, 16); }
    const ct = new THREE.CanvasTexture(cc); ct.colorSpace = THREE.SRGBColorSpace; ct.magFilter = THREE.NearestFilter;
    const fin = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, 1.1), new THREE.MeshBasicMaterial({ map: ct }));
    fin.rotation.x = -Math.PI / 2; fin.position.set(0, 0.012, -L + 12);
    g.add(fin);

    // scenery along the route
    deco.clear();
    const r2 = mulberry32(L);
    for (let z = 40; z > -L - 80; z -= 16 + r2() * 14) {
      const side = r2() < 0.5 ? -1 : 1;
      const isl = new THREE.Mesh(islandGeos[Math.floor(r2() * islandGeos.length)], decoMat);
      isl.position.set(side * (18 + r2() * 40), -4 + r2() * 6, z);
      isl.rotation.y = r2() * 6.28;
      deco.add(isl);
      if (r2() < 0.45) {
        const cl = new THREE.Mesh(cloudGeos[Math.floor(r2() * cloudGeos.length)], cloudMat);
        cl.position.set(-side * (25 + r2() * 50), 10 + r2() * 14, z - 20);
        deco.add(cl);
      }
    }
    return az;
  }

  return {
    build,
    update(t, camZ) { sea.material.uniforms.t.value = t; sea.material.uniforms.camZ.value = camZ; sea.position.z = camZ - 200; },
  };
}
