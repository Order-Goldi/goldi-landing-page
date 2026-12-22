/* Shared behaviour for the Goldi landing concepts. No dependencies. */
(() => {
  const ASSET = (document.currentScript && document.currentScript.dataset.assets) || '../assets';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Real recordings of the guest flow (dev explorer, Circa 55), see README.
  const CLIPS = {
    diet: `${ASSET}/app/clip-1-diet.webm`,
    avoid: `${ASSET}/app/clip-2-avoid.webm`,
    menu: `${ASSET}/app/clip-3-menu.webm`,
    // same recordings, cut before the guest leaves that page (tools/trim-webm.py)
    'diet-page': `${ASSET}/app/clip-1-diet-page.webm`,
    'avoid-page': `${ASSET}/app/clip-2-avoid-page.webm`,
  };
  const POSTERS = {
    diet: `${ASSET}/app/01-diets.png`,
    avoid: `${ASSET}/app/03-avoid.png`,
    menu: `${ASSET}/app/05-menu.png`,
    'diet-page': `${ASSET}/app/02-diets-vegetarian.png`,
    'avoid-page': `${ASSET}/app/03-avoid.png`,
  };

  const statusBar = `<div class="status"><span>9:41</span><span class="icons"><i class="sig"></i><i class="bat"></i></span></div>`;

  /** Build the inner chrome of every .phone[data-clips] / .phone[data-shot] */
  function buildPhone(el) {
    if (el.dataset.built) return; el.dataset.built = '1';
    const clips = (el.dataset.clips || '').split(',').map((s) => s.trim()).filter(Boolean);
    const shot = el.dataset.shot;
    const screen = document.createElement('div');
    screen.className = 'screen';
    if (clips.length) {
      clips.forEach((key, i) => {
        const v = document.createElement('video');
        v.muted = true; v.playsInline = true; v.preload = i === 0 ? 'auto' : 'metadata';
        v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
        v.src = CLIPS[key] || key;
        v.poster = POSTERS[key] || '';
        v.style.opacity = i === 0 ? 1 : 0;
        v.dataset.key = key;
        if ((clips.length === 1 && el.dataset.loop !== 'false' && !el.dataset.hold) || el.dataset.manual === '1') v.loop = true;
        screen.appendChild(v);
      });
    } else if (shot) {
      const img = document.createElement('img');
      img.className = 'shot'; img.alt = el.dataset.alt || 'Goldi app screen';
      img.src = shot.includes('/') ? shot : `${ASSET}/app/${shot}`;
      screen.appendChild(img);
    }
    screen.insertAdjacentHTML('beforeend', statusBar + '<div class="island"></div><div class="home-bar"></div><div class="glare"></div>');
    el.appendChild(screen);
    if (clips.length) setupPlaylist(el, screen);
  }

  /** Plays the phone's clips one after another, forever; pauses off-screen. */
  function setupPlaylist(phone, screen) {
    const vids = [...screen.querySelectorAll('video')];
    let idx = 0, visible = false;
    const show = (n) => {
      vids.forEach((v, i) => { v.style.opacity = i === n ? 1 : 0; if (i !== n) v.pause(); });
      const v = vids[n]; v.currentTime = 0;
      if (visible && !reduce) v.play().catch(() => {});
      phone.dispatchEvent(new CustomEvent('clipchange', { detail: { index: n, key: v.dataset.key } }));
    };
    if (vids.length > 1) vids.forEach((v, i) => v.addEventListener('ended', () => { if (i === idx && phone.dataset.manual !== '1') { idx = (idx + 1) % vids.length; show(idx); } }));
    // data-hold="900": rest on the last frame that long, then start over
    else if (phone.dataset.hold) vids[0].addEventListener('ended', () => setTimeout(() => { if (visible && !reduce) vids[0].play().catch(() => {}); }, +phone.dataset.hold));
    phone.goto = (keyOrIndex) => {
      const n = typeof keyOrIndex === 'number' ? keyOrIndex : vids.findIndex((v) => v.dataset.key === keyOrIndex);
      if (n < 0 || n === idx) return; idx = n; show(idx);
    };
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      const v = vids[idx];
      if (visible && !reduce) v.play().catch(() => {}); else v.pause();
    }, { threshold: 0.15 }).observe(phone);
  }

  function initReveal() {
    const io = new IntersectionObserver((ents) => ents.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    document.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el));
  }

  function initCounters() {
    const io = new IntersectionObserver((ents) => ents.forEach((e) => {
      if (!e.isIntersecting) return; io.unobserve(e.target);
      const el = e.target, end = +el.dataset.count, dur = 1400, t0 = performance.now();
      const tick = (t) => { const k = Math.min(1, (t - t0) / dur); el.textContent = Math.round(end * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(tick); };
      reduce ? (el.textContent = end) : requestAnimationFrame(tick);
    }), { threshold: 0.6 });
    document.querySelectorAll('[data-count]').forEach((el) => io.observe(el));
  }

  /** Repeat each marquee's row until it covers the screen, and move all the copies as one piece.
   *  (Copies that each ran their own animation started at slightly different times, so the cards at the join drifted together.) */
  function initMarquees() {
    const all = [...document.querySelectorAll('.marquee')].filter((m) => m.querySelector('.marquee__track')).map((m) => {
      const [t, ...old] = m.querySelectorAll('.marquee__track'), run = document.createElement('div'); old.forEach((c) => c.remove()); // some pages make their own copy
      run.className = 'marquee__run'; t.before(run); run.append(t); m.dataset.cloned = '1'; return { m, t, run };
    });
    const fill = () => all.forEach(({ m, t, run }) => {
      const n = Math.max(2, Math.min(8, Math.ceil(m.clientWidth / (t.offsetWidth || Infinity)) + 1));
      while (run.children.length < n) { const c = t.cloneNode(true); c.setAttribute('aria-hidden', 'true'); run.append(c); }
      run.style.setProperty('--n', run.children.length);
    });
    fill(); addEventListener('load', fill); addEventListener('resize', fill); document.fonts?.ready.then(fill);
  }

  /** Critique helper: label every [data-section] so feedback can say "A1 + C3". */
  function initTags() {
    document.querySelectorAll('[data-section]').forEach((sec) => {
      if (getComputedStyle(sec).position === 'static') sec.style.position = 'relative';
      const t = document.createElement('span'); t.className = 'sec-tag'; t.textContent = sec.dataset.section;
      sec.prepend(t);
    });
    const apply = (on) => { document.body.classList.toggle('show-tags', on); try { localStorage.setItem('goldi-tags', on ? '1' : '0'); } catch {} };
    let on = false; try { on = localStorage.getItem('goldi-tags') === '1'; } catch {}
    apply(on);
    document.querySelectorAll('.tags-toggle').forEach((b) => b.addEventListener('click', () => { on = !on; apply(on); }));
    addEventListener('keydown', (e) => { if (e.key === 't' && !/input|textarea/i.test(e.target.tagName)) { on = !on; apply(on); } });
  }

  window.Goldi = { buildPhone, CLIPS, POSTERS, ASSET, reduce };
  const boot = () => { document.querySelectorAll('.phone').forEach(buildPhone); initReveal(); initCounters(); initMarquees(); initTags(); };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
})();
