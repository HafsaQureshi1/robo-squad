// Headless perf run on a software GPU (SwiftShader): a stand-in for a weak phone GPU.
// Drives Edge over the DevTools protocol so the page runs in real time.
// Needs the dev server on :8991.   node brand/perf.cjs <label> [extra query, e.g. "tier=low"]
const { spawn, execSync } = require('child_process');
const killTree = (p) => { try { execSync('taskkill /PID ' + p.pid + ' /T /F', { stdio: 'ignore' }); } catch { } };
const fs = require('fs'), os = require('os'), path = require('path');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const label = process.argv[2] || 'run', extra = process.argv[3] ? '&' + process.argv[3] : '';
const port = 9300 + Math.floor(Math.random() * 500);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-perf-'));
const edge = spawn(EDGE, ['--headless=new', '--no-first-run', '--user-data-dir=' + profile, '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--window-size=393,873', `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  let ws;
  for (let i = 0; i < 40 && !ws; i++) {
    await sleep(500);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = list.find(t => t.type === 'page');
      if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
    } catch { /* not up yet */ }
  }
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {};
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (pend[m.id]) { pend[m.id](m.result); delete pend[m.id]; } });
  const cmd = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  // phone-like viewport: 393×873 CSS px at 2.75 device pixels (Oppo F19 / Pixel-class screens)
  await cmd('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 2.75, mobile: true });
  await cmd('Page.navigate', { url: 'http://localhost:8991/?bench&mobile' + extra });
  let out = null;
  for (let i = 0; i < 400 && !out; i++) {
    await sleep(1000);
    const r = await cmd('Runtime.evaluate', { expression: "document.getElementById('bench')?.textContent || ''", returnByValue: true });
    if (r && r.result && r.result.value) out = JSON.parse(r.result.value);
  }
  killTree(edge);
  await sleep(500);
  fs.rmSync(profile, { recursive: true, force: true });
  if (!out) { console.log('no bench output'); process.exit(1); }
  for (const r of out) console.log(label, 'L' + r.level, 'bots', r.bots, 'reds', r.reds, '| sim', r.sim.avg, 'ms | frame', r.draw.avg, 'ms p95', r.draw.p95, '| calls', r.calls, 'tris', r.tris, '|', r.px, JSON.stringify(r.Q));
  fs.appendFileSync(path.join(__dirname, 'perf-log.txt'), out.map(r => label + ' ' + JSON.stringify(r)).join('\n') + '\n');
  process.exit(0);
})();
