// Renders brand/keyart.html variants (3D, from the game's models) to PNG via headless Edge.
// Needs the dev server running on :8991.  Run: node brand/render3d.cjs
const { execFileSync } = require('child_process');
const path = require('path'), fs = require('fs'), os = require('os');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const out = path.join(__dirname, 'out3d');
fs.mkdirSync(out, { recursive: true });
const jobs = [['icon', 1024, 1024], ['fg', 1024, 1024], ['bg', 1024, 1024], ['squad', 1080, 1300], ['horde', 1080, 700], ['feature', 1024, 500]];
const only = process.argv.slice(2);
for (const [v, w, h] of jobs) {
  if (only.length && !only.includes(v)) continue;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-edge3d-'));
  execFileSync(EDGE, ['--headless=new', '--hide-scrollbars', '--no-first-run', '--user-data-dir=' + profile,
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--force-device-scale-factor=1', '--default-background-color=00000000',
    '--virtual-time-budget=8000', `--window-size=${w},${h}`, '--screenshot=' + path.join(out, v + '.png'),
    `http://localhost:8991/brand/keyart.html?v=${v}`], { stdio: 'ignore', timeout: 120000 });
  fs.rmSync(profile, { recursive: true, force: true });
  console.log('rendered', v);
}
