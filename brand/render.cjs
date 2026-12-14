// Renders brand.html variants to PNG with headless Edge. Run: node brand/render.cjs
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const dir = __dirname;
const out = path.join(dir, 'out');
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-edge-'));
const url = 'file:///' + path.join(dir, 'brand.html').replace(/\\/g, '/');

const jobs = [['icon', 1024, 1024], ['fg', 1024, 1024], ['bg', 1024, 1024], ['splash', 2732, 2732], ['feature', 1024, 500]];
for (const [v, w, h] of jobs) {
  execFileSync(EDGE, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + profile, '--force-device-scale-factor=1', '--default-background-color=00000000',
    '--allow-file-access-from-files', '--virtual-time-budget=4000',
    `--window-size=${w},${h}`, '--screenshot=' + path.join(out, v + '.png'), `${url}?v=${v}`,
  ], { stdio: 'ignore', timeout: 60000 });
  console.log('rendered', v);
}
