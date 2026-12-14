// Run a JS expression in a phone-sized page on a software GPU (stand-in for a weak phone GPU) and print its result.
//   node brand/cdp-bench.cjs <url> <file with an async expression>
const { spawn, execSync } = require('child_process');
const killTree = (p) => { try { execSync('taskkill /PID ' + p.pid + ' /T /F', { stdio: 'ignore' }); } catch { } };
const fs = require('fs'), os = require('os'), path = require('path');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const [url, file] = process.argv.slice(2);
const expr = fs.readFileSync(file, 'utf8');
const port = 9300 + Math.floor(Math.random() * 500);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-'));
const edge = spawn(EDGE, ['--headless=new', '--no-first-run', '--user-data-dir=' + profile, '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--window-size=412,915', `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let ws;
  for (let i = 0; i < 40 && !ws; i++) {
    await sleep(500);
    try { const l = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); const p = l.find(t => t.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch { }
  }
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {};
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (pend[m.id]) { pend[m.id](m.result); delete pend[m.id]; } });
  const cmd = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  // Oppo F19-like screen: 412×915 CSS px at 2.625 device pixels, touch
  await cmd('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 2.625, mobile: true });
  await cmd('Emulation.setTouchEmulationEnabled', { enabled: true });
  await cmd('Page.navigate', { url });
  await sleep(9000);
  const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 600000 });
  console.log(r.exceptionDetails ? 'ERROR ' + JSON.stringify(r.exceptionDetails).slice(0, 600) : r.result.value);
  killTree(edge); await sleep(1500); try { fs.rmSync(profile, { recursive: true, force: true }); } catch { } process.exit(0);
})();
