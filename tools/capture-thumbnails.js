const { chromium } = require('/Users/susannamathew/Desktop/goldi/goldi-recipe-manager/node_modules/playwright');
const OUT = '/Users/susannamathew/Desktop/goldi/landing-concepts/assets/hub';
const REV = '/private/tmp/claude-501/s/037069002281/scratchpad/review';
const pages = ['concept-a-story', 'concept-b-golden-hour', 'concept-c-playground'];
(async () => {
  const b = await chromium.launch();
  for (const [name, vp, dsf, mobile] of [['desk', { width: 1440, height: 900 }, 1, false], ['mob', { width: 390, height: 844 }, 2, true]]) {
    const c = await b.newContext({ viewport: vp, deviceScaleFactor: dsf, isMobile: mobile, hasTouch: mobile, reducedMotion: 'no-preference' });
    for (const pg of pages) {
      const p = await c.newPage();
      const errs = [];
      p.on('pageerror', (e) => errs.push(e.message));
      p.on('requestfailed', (r) => errs.push('FAILED ' + r.url().slice(0, 90)));
      await p.goto(`http://127.0.0.1:8790/${pg}/`, { waitUntil: 'load' });
      await p.addStyleTag({ content: '.concept-switch{display:none!important}' });
      await p.waitForTimeout(3500);
      const path = name === 'desk' ? `${OUT}/${pg}.jpg` : `${REV}/${pg}-mob.png`;
      await p.screenshot({ path, type: name === 'desk' ? 'jpeg' : 'png', quality: name === 'desk' ? 82 : undefined });
      if (name === 'mob') {
        // full-page mobile capture for layout review
        await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } scrollTo(0, 0); });
        await p.waitForTimeout(800);
        await p.screenshot({ path: `${REV}/${pg}-mob-full.png`, fullPage: true });
        const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
        console.log(pg, 'mobile scrollWidth/innerWidth', w);
      }
      console.log(name, pg, errs.length ? errs : 'no errors');
      await p.close();
    }
    await c.close();
  }
  await b.close();
})();
