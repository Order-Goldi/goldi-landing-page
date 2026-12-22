// Records the real Goldi guest flow on the DEV explorer (goldi-dev-e1346.web.app)
// as crisp phone-sized WebM clips + PNG screenshots for the landing concepts.
// Read-only apart from what any guest visit does (localStorage + dev visit analytics).
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { chromium } = require('/Users/susannamathew/Desktop/goldi/goldi-recipe-manager/node_modules/playwright');

const OUT = process.env.OUT || '/Users/susannamathew/Desktop/goldi/landing-concepts/assets/app'; // set OUT to try a take somewhere else first
const FFMPEG = path.join(process.env.HOME, 'Library/Caches/ms-playwright/ffmpeg-1011/ffmpeg-mac');
const BASE = 'https://goldi-dev-e1346.web.app/explore/circa55';
const FPS = 30;
const MODE = process.argv[2] || 'video'; // 'video' | 'shots'
const LAST = Number(process.argv[3] || 3); // stop after this clip (1, 2 or 3)

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

// iOS "show touches"-style overlay, drawn inside the page only for the recording.
const overlay = `
(() => {
  const ensure = () => {
    let root = document.getElementById('__touch_root');
    if (!root) {
      root = document.createElement('div');
      root.id = '__touch_root';
      root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
      document.documentElement.appendChild(root);
      const st = document.createElement('style');
      st.textContent = '.__dot{position:absolute;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(40,40,40,.26);border:2px solid rgba(255,255,255,.95);box-shadow:0 2px 10px rgba(0,0,0,.18);transform:scale(.6);opacity:0;transition:transform .16s ease-out,opacity .16s ease-out}.__dot.on{transform:scale(1);opacity:1}.__dot.off{transform:scale(1.35);opacity:0;transition:transform .35s ease-out,opacity .35s ease-out}';
      document.documentElement.appendChild(st);
    }
    return root;
  };
  window.__fingerDown = (x, y) => {
    const d = document.createElement('div');
    d.className = '__dot';
    d.style.left = x + 'px'; d.style.top = y + 'px';
    ensure().appendChild(d);
    requestAnimationFrame(() => d.classList.add('on'));
    window.__cur = d;
  };
  window.__fingerMove = (x, y) => { if (window.__cur) { window.__cur.style.left = x + 'px'; window.__cur.style.top = y + 'px'; } };
  window.__fingerUp = () => {
    const d = window.__cur; if (!d) return; window.__cur = null;
    d.classList.add('off'); setTimeout(() => d.remove(), 400);
  };
})();
`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: UA,
  });
  const page = await context.newPage();
  await page.addInitScript(overlay);
  const cdp = await context.newCDPSession(page);

  // ---------- screencast plumbing ----------
  let frames = null;
  cdp.on('Page.screencastFrame', async (f) => {
    if (frames) frames.push({ ts: f.metadata.timestamp, data: f.data });
    try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch {}
  });
  let segStart = 0, pageEnd = 0;
  const markPageEnd = () => { pageEnd = Date.now() / 1000; }; // the "-page" version of a clip stops here, before the guest leaves that page
  async function startSeg() {
    frames = [];
    segStart = Date.now() / 1000; pageEnd = 0;
    if (MODE === 'video')
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 });
    await sleep(150);
  }
  async function endSeg(name) {
    const segEnd = Date.now() / 1000;
    if (MODE !== 'video') return [];
    await cdp.send('Page.stopScreencast');
    const got = frames; frames = null;
    console.log(name, 'frames', got.length, 'first ts', got[0] && got[0].ts, 'wall', segStart);
    // Resample to constant FPS. Frame timestamps are epoch seconds.
    const t0 = got.length ? Math.min(got[0].ts, segStart) : segStart;
    const out = [];
    let i = 0, nPage = 0;
    for (let t = t0; t <= segEnd; t += 1 / FPS) {
      if (t <= pageEnd) nPage++;
      while (i + 1 < got.length && got[i + 1].ts <= t) i++;
      if (got[i]) out.push(got[i].data);
    }
    await encode(out, path.join(OUT, name + '.webm'));
    if (nPage) await encode(out.slice(0, nPage), path.join(OUT, name + '-page.webm'));
    // poster = last frame
    fs.writeFileSync(path.join(OUT, name + '-poster.jpg'), Buffer.from(out[out.length - 1], 'base64'));
    return out;
  }
  function encode(list, file) {
    return new Promise((resolve, reject) => {
      const ff = spawn(FFMPEG, [
        '-loglevel', 'error', '-y',
        '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', 'pipe:0',
        '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2',
        '-c:v', 'libvpx', '-b:v', '3M', '-crf', '6', '-qmin', '2', '-qmax', '26',
        '-deadline', 'good', '-cpu-used', '1', '-auto-alt-ref', '0', '-an', file,
      ]);
      ff.stderr.on('data', (d) => process.stderr.write(d));
      ff.on('close', (c) => (c === 0 ? resolve() : reject(new Error('ffmpeg ' + c))));
      (async () => {
        for (const b64 of list) {
          if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
        }
        ff.stdin.end();
      })();
    });
  }

  // ---------- gestures ----------
  async function tap(locator, hold = 650) {
    await locator.waitFor({ state: 'visible' });
    await locator.scrollIntoViewIfNeeded();
    await sleep(120);
    const b = await locator.boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    // the button must be out in the open: never "tap" through the bottom bar (that once looked like pressing Prev)
    const open = await locator.evaluate((el, [x, y]) => { const t = document.elementFromPoint(x, y); return !!t && (el.contains(t) || t.contains(el)); }, [x, y]);
    if (!open) throw new Error('something covers ' + locator);
    await page.evaluate(([x, y]) => window.__fingerDown(x, y), [x, y]);
    await sleep(170);
    await locator.click({ delay: 40 });
    await page.evaluate(() => window.__fingerUp());
    await sleep(hold);
  }
  // finger drag that scrolls whatever is under it (wheel in small steps)
  async function swipeUp(x, yFrom, dist, ms = 1100) {
    await page.mouse.move(x, yFrom);
    await page.evaluate(([x, y]) => window.__fingerDown(x, y), [x, yFrom]);
    await sleep(140);
    const steps = Math.round(ms / 16);
    for (let s = 1; s <= steps; s++) {
      const k = s / steps;
      const ease = 1 - Math.pow(1 - k, 2);
      const y = yFrom - dist * 0.35 * ease;
      await page.evaluate(([x, y]) => window.__fingerMove(x, y), [x, y]);
      await page.mouse.wheel(0, dist / steps);
      await sleep(16);
    }
    await page.evaluate(() => window.__fingerUp());
    await sleep(500);
  }
  const shot = (name) => (MODE === 'shots' ? page.screenshot({ path: path.join(OUT, name + '.png') }) : null);

  // ---------- the flow ----------
  await page.goto(BASE, { waitUntil: 'load' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto(BASE, { waitUntil: 'load' });
  await page.getByRole('button', { name: 'Whole 30' }).waitFor();
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
  await sleep(600);
  await shot('01-diets');

  // Clip 1: pick a diet
  await startSeg();
  await sleep(500);
  await tap(page.getByRole('button', { name: 'Pescatarian' }), 1000); // both of these light up in colour; Keto stays grey
  await tap(page.getByRole('button', { name: 'Vegetarian' }), 900);
  await shot('02-diets-vegetarian');
  markPageEnd();
  await tap(page.getByRole('button', { name: /Next: Avoid any foods/ }), 400);
  await page.waitForURL(/#allergies/);
  await page.getByRole('button', { name: /See My Menu/ }).waitFor();
  await page.getByRole('button', { name: 'Peanuts' }).waitFor({ state: 'visible' });
  await sleep(1400);
  await shot('02b-avoid-empty');
  await endSeg('clip-1-diet');
  if (LAST < 2) return browser.close();

  // Clip 2: avoid foods -> loader -> menu
  await startSeg();
  await sleep(500);
  await tap(page.getByRole('button', { name: 'Peanuts' }), 600);
  await swipeUp(368, 590, 250, 800); // bring Tree Nuts up from behind the bottom bar (along the edge, so it doesn't look like a tap)
  await tap(page.getByRole('button', { name: 'Tree Nuts' }), 900);
  await shot('03-avoid');
  markPageEnd();
  await tap(page.getByRole('button', { name: /See My Menu/ }), 200);
  await page.getByRole('button', { name: 'I understand' }).waitFor({ timeout: 20000 });
  await sleep(900);
  await shot('04-notice');
  await tap(page.getByRole('button', { name: 'I understand' }), 900);
  await endSeg('clip-2-avoid');
  if (LAST < 3) { await shot('05-menu'); return browser.close(); }
  await shot('05-menu');

  // Clip 3: browse the personalised menu
  await startSeg();
  await sleep(700);
  await swipeUp(200, 640, 420, 1200);
  await sleep(700);
  await shot('06-menu-scrolled');
  await swipeUp(200, 640, 520, 1200);
  await sleep(600);
  const entrees = page.getByText('Entrees', { exact: true }).first();
  await tap(entrees, 1000);
  await shot('07-entrees');
  await swipeUp(200, 640, 520, 1300);
  await sleep(900);
  await shot('08-entrees-scrolled');
  await endSeg('clip-3-menu');

  await browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
