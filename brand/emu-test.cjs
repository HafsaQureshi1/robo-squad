// Play-test the debug APK on an Android emulator and measure real frame rate, memory and load time.
//   node brand/emu-test.cjs <avd> <label> [gpu=swiftshader_indirect|host] [cores=2] [ram=3072]
// Uses the WebView's DevTools socket (debug builds only) to drive the game and read numbers.
const { execFileSync, spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const SDK = 'C:/Users/Hafsa/AppData/Local/Android/Sdk';
const ADB = SDK + '/platform-tools/adb.exe', EMU = SDK + '/emulator/emulator.exe';
const APK = path.join(__dirname, '../android/app/build/outputs/apk/debug/app-debug.apk');
const PKG = 'com.hafsa.robosquad';
const [avd, label = avd] = process.argv.slice(2);
const opt = Object.fromEntries(process.argv.slice(4).map(a => a.split('=')));
const gpu = opt.gpu || 'swiftshader_indirect', cores = opt.cores || '2', ram = opt.ram || '3072';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const adb = (...a) => execFileSync(ADB, a, { timeout: 120000, stdio: ['ignore', 'pipe', 'ignore'] }).toString();

(async () => {
  const running = /emulator-\d+\s+device/.test(adb('devices'));
  if (!running || opt.fresh) {
    try { adb('emu', 'kill'); await sleep(6000); } catch { /* none running */ }
    const emu = spawn(EMU, ['-avd', avd, '-no-snapshot', '-no-boot-anim', '-no-audio', '-no-window', '-gpu', gpu,
      '-cores', cores, '-memory', ram], { stdio: 'ignore', detached: true });
    emu.unref();
  }
  let booted = false;
  for (let i = 0; i < 300 && !booted; i++) { try { booted = adb('shell', 'getprop', 'sys.boot_completed').trim() === '1'; } catch { } if (!booted) await sleep(2000); }
  if (!booted) throw new Error('emulator did not boot in 10 min');
  await sleep(8000);
  const ver = adb('shell', 'getprop', 'ro.build.version.release').trim();
  const webview = (adb('shell', 'dumpsys', 'webviewupdate').match(/Current WebView package.*?\(([^)]*)\)/) || [])[1] || '?';
  adb('install', '-r', APK);
  const start = adb('shell', 'am', 'start', '-W', '-n', PKG + '/.MainActivity');
  const launchMs = +(start.match(/TotalTime: (\d+)/) || [])[1];
  await sleep(3000);
  // find the WebView devtools socket of our app
  let sock = '';
  for (let i = 0; i < 20 && !sock; i++) {
    const unix = adb('shell', 'cat', '/proc/net/unix');
    sock = (unix.match(/@(webview_devtools_remote_\d+)/) || [])[1] || '';
    if (!sock) await sleep(1000);
  }
  const port = 9600 + Math.floor(Math.random() * 300);
  adb('forward', 'tcp:' + port, 'localabstract:' + sock);
  const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = {};
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (pend[m.id]) { pend[m.id](m.result); delete pend[m.id]; } });
  const ev = async expr => {
    const r = await new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } })); });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
    return r.result.value;
  };
  // time until the game is ready (splash gone)
  let readyMs = 0; const t0 = Date.now();
  while (Date.now() - t0 < 60000) { if (await ev("!!window.__rs && !document.getElementById('splash')")) { readyMs = Date.now() - t0 + launchMs + 3000; break; } await sleep(250); }
  const info = await ev('JSON.stringify(window.__rs.Q)');
  const rows = [];
  for (const level of [3, 9, 16, 25]) {
    // play the level for real: hold fire and sweep the cannon, record every frame's time
    const r = await ev(`new Promise(done => {
      const rs = window.__rs; rs.newGame(${level}); rs.startPlay();
      const ts = []; let t = 0; const t0 = performance.now(); let maxBots = 0;
      const keepFiring = setInterval(() => { rs.G.firing = true; rs.G.tx = Math.sin((performance.now() - t0) / 700) * 3; }, 50);
      (function tick(now) {
        ts.push(now); maxBots = Math.max(maxBots, rs.G.bots.length);
        if (now - t0 < 15000 && rs.G.state === 'play') requestAnimationFrame(tick);
        else {
          clearInterval(keepFiring); rs.G.firing = false;
          const d = []; for (let i = 21; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);  // skip warm-up
          const s = [...d].sort((a, b) => a - b), avg = d.reduce((a, b) => a + b, 0) / d.length;
          done(JSON.stringify({ level: ${level}, fps: +(1000 / avg).toFixed(1), p95ms: +s[Math.floor(s.length * 0.95)].toFixed(1),
            p99ms: +s[Math.floor(s.length * 0.99)].toFixed(1), worstMs: +s[s.length - 1].toFixed(1), hitches: d.filter(x => x > 50).length,
            frames: d.length, maxBots, dpr: rs.Q.dpr, state: rs.G.state }));
        }
      })(performance.now());
    })`);
    const pss = +(adb('shell', 'dumpsys', 'meminfo', PKG).match(/TOTAL PSS:\s+(\d+)/) || adb('shell', 'dumpsys', 'meminfo', PKG).match(/TOTAL\s+(\d+)/) || [])[1];
    const row = { ...JSON.parse(r), memMB: Math.round(pss / 1024) };
    rows.push(row);
    console.log(label, JSON.stringify(row));
  }
  execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 });
  fs.writeFileSync(path.join(__dirname, `emu-${label}.png`), execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));
  const summary = { label, android: ver, webview, gpu, cores, ram, launchMs, readyMs, Q: JSON.parse(info), rows };
  console.log('SUMMARY', JSON.stringify(summary));
  fs.appendFileSync(path.join(__dirname, 'emu-log.txt'), JSON.stringify(summary) + '\n');
  ws.close();
  if (!opt.keep) try { adb('emu', 'kill'); } catch { }
  process.exit(0);
})().catch(e => { console.error('FAILED', e.message); try { adb('emu', 'kill'); } catch { } process.exit(1); });
