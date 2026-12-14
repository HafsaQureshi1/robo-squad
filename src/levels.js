import { mulberry32, FIELD_W, FORT_Z } from './arena.js';

const ri = (r, a, b) => Math.floor(a + r() * (b - a + 1));

/* ---------------- gate rows ---------------- */
// −N pops the next N bots, ÷2 pops every second bot, +N hands out N extra bots; ×N clones every bot.
function panelValue(r, n, allowTrap) {
  const k = r();
  if (allowTrap && n >= 4 && k < 0.12 + Math.min(n, 20) * 0.007) {
    if (n >= 7 && r() < 0.35) return { op: '/', val: 2 };
    return { op: '-', val: [2, 3, 4, 5][ri(r, 0, Math.min(3, Math.floor(n / 4)))] };
  }
  if (k < 0.55) return { op: 'x', val: 2 };
  if (k < 0.78) return { op: 'x', val: 3 };
  if (k < 0.9) return { op: 'x', val: 4 };
  return { op: '+', val: ri(r, 4, Math.min(12, 6 + Math.floor(n / 3))) };
}
function gateRow(r, n, z, idx, opt = {}) {
  const count = opt.count || (n < 3 ? 3 : r() < 0.5 ? 2 : 3);
  const w = opt.w || (count === 3 ? 2.75 : count === 1 ? 3.2 : 2.6);
  const gap = opt.gap ?? 0.5;
  const span = count * w + (count - 1) * gap;
  const panels = [];
  for (let i = 0; i < count; i++) {
    const p = panelValue(r, n, !opt.noTrap);
    p.x = -span / 2 + w / 2 + i * (w + gap);
    p.w = w;
    panels.push(p);
  }
  if (idx === 0 && !panels.some(p => p.op === 'x')) Object.assign(panels[0], { op: 'x', val: 2 });
  const free = FIELD_W - span / 2;
  const moving = opt.moving ?? (n >= 2 && (count <= 2 || r() < 0.5));
  return {
    z, panels,
    amp: moving ? Math.max(0.6, free + (count <= 2 ? 1.3 : 0.4)) : 0,
    freq: 0.45 + r() * 0.3 + Math.min(n, 12) * 0.03,
    phase: r() * 6.28,
  };
}

/* gate formations: how the rows are laid out on the field */
function formation(kind, r, n) {
  const rows = [];
  const add = (z, idx, opt) => rows.push(gateRow(r, n, z, idx, opt));
  switch (kind) {
    case 'intro': [-5.5, -12].forEach((z, i) => add(z, i, { noTrap: true })); break;
    case 'classic': [-4.8, -9.8, -14.8].forEach((z, i) => add(z, i)); break;
    case 'short': [-4.8, -10].forEach((z, i) => add(z, i)); break;
    case 'split': [-5, -11].forEach((z, i) => add(z, i, { count: 2, w: 3.2, gap: 1.4, moving: false, noTrap: true })); break;
    case 'wide': // one huge sliding gate, then a normal row
      add(-5.2, 0, { count: 1, w: 4.6, moving: true, noTrap: true });
      add(-11.5, 1);
      break;
    case 'ladder': // four small staggered rows, left / right / left / right
      [-4.2, -7.4, -10.6, -13.8].forEach((z, i) => {
        const row = gateRow(r, n, z, i, { count: 1, w: 3.4, moving: false, noTrap: i === 0 });
        row.panels[0].x = (i % 2 ? 1 : -1) * 2.2;
        rows.push(row);
      });
      break;
    case 'quad': [-5.2, -11.8].forEach((z, i) => add(z, i, { count: 4, w: 1.95, gap: 0.3, moving: i === 1 })); break;
    case 'sides': // only the edges multiply, the middle is free
      [-5.2, -11.2].forEach((z, i) => {
        const row = gateRow(r, n, z, i, { count: 2, w: 2.6, moving: false, noTrap: true });
        row.panels[0].x = -FIELD_W + 1.5; row.panels[1].x = FIELD_W - 1.5;
        rows.push(row);
      });
      break;
    case 'trapmid': // ×N on the flanks, a trap in the middle
      [-5, -11].forEach((z, i) => {
        const row = gateRow(r, n, z, i, { count: 3, w: 2.7, moving: false, noTrap: true });
        row.panels[1] = { ...row.panels[1], ...(n >= 7 && i ? { op: '/', val: 2 } : { op: '-', val: Math.min(5, 2 + Math.floor(n / 6)) }) };
        rows.push(row);
      });
      break;
    case 'zigzag': // two moving rows sliding opposite ways
      [-5.5, -11].forEach((z, i) => { const row = gateRow(r, n, z, i, { count: 2, moving: true }); row.phase = i * Math.PI; row.freq = 0.7; rows.push(row); });
      break;
  }
  return rows;
}

/* ---------------- level catalogue ----------------
   Each entry builds a different way to play. Past the list, levels mix
   features at random with more of them as n grows. */
const T = (x, dz = 1.2, o = {}) => ({ x, z: FORT_Z + dz, scale: 1, hpMul: 1, ...o });

const CATALOGUE = [
  { name: 'FIRST STRIKE', gates: 'intro', towers: [T(-2.6), T(2.6)] },
  { name: 'THE BIG ONE', gates: 'wide', towers: [T(0, 1.4, { scale: 1.45, hpMul: 1.9 })], pyramids: 2 },
  { name: 'STAGGERED', gates: 'ladder', towers: [T(-2.8, 6.5), T(2.6, 1.2)], runners: true },
  { name: 'SAW ALLEY', gates: 'short', towers: [T(-2.6), T(2.6)], saws: 2 },
  { name: 'GIANT MARCH', gates: 'sides', towers: [T(-3.2, 1.2, { scale: 0.85 }), T(3.2, 1.2, { scale: 0.85 })], boss: true },
  { name: 'SPLIT LANES', gates: 'split', towers: [T(-2.4), T(2.4)], split: true },
  { name: 'BARRICADES', gates: 'quad', towers: [T(-2.6), T(2.6)], barricades: true, bombers: true },
  { name: 'MOVING FORT', gates: 'zigzag', towers: [T(0, 1.4, { move: 3.2, hpMul: 1.4 }), T(-3.3, 7, { scale: 0.8, hpMul: 0.5 })] },
  { name: 'CANNON KEEP', gates: 'trapmid', towers: [T(-2.6, 1.2, { turret: true }), T(2.6, 1.2, { turret: true })], pyramids: 2 },
  { name: 'SAW GIANT', gates: 'wide', towers: [T(-3.2, 1.2, { scale: 0.85 }), T(3.2, 1.2, { scale: 0.85 })], boss: true, saws: 1 },
  { name: 'MINEFIELD', gates: 'ladder', towers: [T(-3.0), T(0, 4.5, { scale: 0.85 }), T(3.0)], mines: 7 },
  { name: 'TRIPLE THREAT', gates: 'classic', towers: [T(-3.0, 1.2, { turret: true }), T(0, 1.2, { move: 2.2 }), T(3.0, 1.2, { turret: true })], bombers: true },
  { name: 'SPLIT SAWS', gates: 'split', towers: [T(-2.4, 1.2, { turret: true }), T(2.4)], split: true, saws: 2 },
  { name: 'SIEGE WALL', gates: 'quad', towers: [T(0, 1.4, { scale: 1.45, hpMul: 1.8, turret: true })], barricades: true, mines: 4 },
  { name: 'KING OF REDS', gates: 'sides', towers: [T(-3.2, 1.2, { scale: 0.85, turret: true }), T(3.2, 1.2, { scale: 0.85, turret: true })], boss: true, bombers: true },
];
const NAME_A = ['RED', 'IRON', 'CHAOS', 'LAST', 'HOT', 'BLAST', 'DEAD', 'WILD', 'MAD', 'STEEL', 'DOOM', 'CRAZY', 'FIRE', 'STORM'];
const NAME_B = ['STORM', 'SANDS', 'FIELD', 'STAND', 'ZONE', 'PIT', 'TIDE', 'END', 'RUSH', 'GATE', 'COVE', 'RIDGE', 'MAZE', 'KEEP'];
const FORMS = ['classic', 'wide', 'ladder', 'quad', 'sides', 'trapmid', 'zigzag', 'short'];
// tower layouts for random levels
const LAYOUTS = [
  () => [T(-2.6), T(2.6)],                                                    // pair
  () => [T(0, 1.4, { scale: 1.45, hpMul: 1.9 })],                             // one big
  () => [T(-3.0), T(0, 4.5, { scale: 0.85 }), T(3.0)],                        // arrow of three
  () => [T(-2.8, 6.5), T(2.6, 1.2)],                                           // staggered
  () => [T(-3.2, 7.5, { scale: 0.8, hpMul: 0.6 }), T(3.2, 7.5, { scale: 0.8, hpMul: 0.6 }), T(0, 1.4, { scale: 1.2, hpMul: 1.3 })], // guards + keep
  () => [T(-3.3, 1.2, { scale: 0.85 }), T(-1.1, 3.2, { scale: 0.85 }), T(1.1, 3.2, { scale: 0.85 }), T(3.3, 1.2, { scale: 0.85 })], // row of four
];

function randomSpec(r, n) {
  // layout and gate formation step through their lists with different strides,
  // so neighbouring levels never share both
  const layout = (n * 5 + 1) % LAYOUTS.length;
  const split = n % 7 === 3;
  const gates = split ? 'split' : FORMS[(n * 3) % FORMS.length];
  let towers = split ? [T(-2.4), T(2.4)] : LAYOUTS[layout]();
  const pool = ['saws', 'barricades', 'mines', 'turret', 'move', 'pyramids'];
  const picks = new Set();
  const want = Math.min(3, 1 + Math.floor((n - 15) / 7));
  while (picks.size < want) picks.add(pool[Math.floor(r() * pool.length)]);
  if (towers.length >= 4) picks.delete('barricades');
  if (picks.has('turret')) towers.forEach((t, i) => { if (towers.length < 3 || i % 2 === 0) t.turret = true; });
  if (picks.has('move')) { const t = towers[towers.length === 1 ? 0 : towers.length - 1]; t.move = towers.length === 1 ? 3 : 1.6; }
  return {
    name: NAME_A[(n * 3) % NAME_A.length] + ' ' + NAME_B[(n * 5 + 3 + Math.floor(n / 14) * 3) % NAME_B.length],
    gates, towers, boss: n % 5 === 0, bombers: true, runners: true,
    split, barricades: picks.has('barricades'),
    saws: picks.has('saws') ? 2 : 0, mines: picks.has('mines') ? 4 + (n % 2) : 0, pyramids: picks.has('pyramids') ? 3 : 0,
  };
}

export function makeLevel(n) {
  const r = mulberry32(n * 7919 + 13);
  const spec = n <= CATALOGUE.length ? CATALOGUE[n - 1] : randomSpec(r, n);

  // gate rows: split levels get one panel per lane, fixed; others vary
  // saws sit around z -15, so formations that reach that far get trimmed there
  let rows = formation(spec.split ? 'split' : spec.gates || 'classic', r, n);
  if (spec.saws) rows = rows.filter(row => row.z > -13);

  const obstacles = [];
  for (let i = 0; i < (spec.pyramids || 0); i++) obstacles.push({ x: (r() - 0.5) * (FIELD_W * 1.4), z: -16 - r() * 3.5, r: 0.75 + r() * 0.25 });

  const saws = [];
  for (let i = 0; i < (spec.saws || 0); i++) {
    const side = spec.saws === 1 ? 0 : i === 0 ? -1 : 1;
    saws.push({ x: side * 2.3, z: spec.split ? -15.5 - i * 1.5 : -15 - i * 2.2, len: spec.saws === 1 ? 3.2 : spec.split ? 1.15 : 1.75, speed: (1.0 + n * 0.025) * (i % 2 ? -1 : 1) });
  }
  const mines = [];
  for (let i = 0; i < (spec.mines || 0); i++) mines.push({ x: (r() - 0.5) * (FIELD_W * 1.7), z: -13.5 - r() * 7 });
  // barricades: blocks in front of each tower; bots must break them or go round
  const walls = [];
  if (spec.barricades) for (const t of spec.towers) walls.push({ x: t.x, z: t.z + 2.6 * t.scale, hw: 1.1 * t.scale, hd: 0.35, hp: 0 });
  const divider = spec.split ? { x: 0, z0: -1, z1: FORT_Z + 3, hw: 0.35 } : null;

  const baseHp = Math.round(100 * (1 + Math.min(n - 1, 10) * 0.18 + Math.max(0, n - 11) * 0.04) * (spec.boss ? 0.6 : 1));
  const towers = spec.towers.map(t => ({ ...t, hp: Math.round(baseHp * t.hpMul * (spec.towers.length >= 4 ? 0.55 : spec.towers.length === 3 ? 0.7 : 1)) }));
  for (const w of walls) w.hp = Math.round(baseHp * 0.35);

  return {
    tags: [
      towers.length === 1 ? 'Big tower' : towers.length >= 3 ? towers.length + ' towers' : null,
      towers.some(t => t.move) ? 'Moving tower' : null,
      towers.some(t => t.turret) ? 'Cannon towers' : null,
      spec.boss ? 'Giant boss' : null,
      spec.split ? 'Split lanes' : null,
      spec.saws ? 'Saws' : null,
      spec.mines ? 'Mines' : null,
      spec.barricades ? 'Barricades' : null,
      (spec.bombers || n >= 8) ? 'Bombers' : null,
    ].filter(Boolean),
    n, name: spec.name, rows, obstacles, saws, mines, walls, divider, towers,
    spawnEvery: Math.max(2.3, 3.6 - Math.min(n, 15) * 0.08) * (spec.boss ? 1.6 : 1) * (towers.length >= 4 ? 1.7 : towers.length === 3 ? 1.35 : towers.length === 1 ? 0.7 : 1),
    theme: Math.floor((n - 1) / 5) % 5,
    waveSize: [1, Math.min(3, 1 + Math.floor((n + 2) / 6))],
    runnerChance: (spec.runners || n >= 3) ? 0.1 + Math.min(n, 12) * 0.012 : 0,
    bruteChance: n >= 4 ? 0.06 + Math.min(n, 12) * 0.01 : 0,
    bomberChance: (spec.bombers || n >= 8) ? 0.06 + Math.min(n, 12) * 0.004 : 0,
    giantEvery: n >= 2 ? Math.max(9.5, 12 - n * 0.3) * (towers.length >= 2 ? 1.25 : 1) : 0,
    giantHp: Math.round(16 * (1 + (n - 1) * 0.15)),
    redSpeed: 1.7 + Math.min(n, 15) * 0.04,
    turretEvery: Math.max(3.8, 6.2 - n * 0.1),
    boss: spec.boss ? { hp: Math.round(170 * (1 + (n / 5 - 1) * 0.45) * (1 + n * 0.02)), speed: 0.4 + Math.min(n, 20) * 0.012 } : null,
    bossColor: [0xffd400, 0x00cfff, 0x14213d, 0xffffff, 0xff7a00][(n - 1) % 5],
  };
}
