/* Goldi paper: turns real HTML into sheets of paper (or cloth) that bend, ripple and tear.
   Each element is painted once onto a texture, then a small cloth-style simulation moves a mesh of it,
   lit from the top left. Sheets hang still and sleep until something disturbs them (hover, scroll, a tear).
   The HTML stays in place underneath for layout and screen readers. If WebGL2 is missing, a photo can't be
   read, or the visitor prefers reduced motion, the plain HTML shows instead.
   GoldiPaper(rail, scroller, '.ticket')  tickets on a rail, each ticket has one child: the paper
   GoldiPaper.stage(host)                 a bare canvas to add() sheets to; both resolve to null on fallback */
(() => {
  const VS = `#version 300 es
  in vec3 p; in vec3 n; in vec2 uv; uniform vec2 res, off, vp; uniform float sh; out vec2 v; out vec3 N;
  void main() {
    vec3 q = p;
    if (sh > .5) { q.xy += (uv - vec2(.5, 0.)) * vec2(30., 22.) + vec2(6. + q.z * .16, 10. + q.z * .34); q.z = 0.; }
    vec2 s = vp + (q.xy + off - vp) / (1. - q.z / 900.);
    gl_Position = vec4(s.x / res.x * 2. - 1., 1. - s.y / res.y * 2., 0., 1.); v = uv; N = n;
  }`;
  const FS = `#version 300 es
  precision highp float; in vec2 v; in vec3 N; uniform sampler2D t; uniform float sh; out vec4 o;
  void main() {
    if (sh > .5) { float a = smoothstep(0., .17, v.x) * smoothstep(0., .17, 1. - v.x) * smoothstep(0., .11, 1. - v.y); o = vec4(0., 0., 0., .4 * a); return; }
    vec4 c = texture(t, v, -.6); vec3 n = normalize(N), L = normalize(vec3(-.5, -.62, .85));
    float d = dot(n, L) - L.z, s = .975 + d * (d < 0. ? 1.05 : 1.5) + pow(max(dot(n, normalize(L + vec3(0., 0., 1.))), 0.), 60.) * .02;
    o = vec4(c.rgb * clamp(s, .5, 1.05), c.a);
  }`;

  /* ---- paint a ticket's HTML onto a canvas, glyph by glyph at the browser's own positions ---- */
  function paint(el, scale, opt = {}) {
    const gone = getComputedStyle(el).visibility === 'hidden' ? () => false : (cs) => cs.visibility === 'hidden'; // skip hidden parts, unless the page hides the whole sheet
    const R = el.getBoundingClientRect(), w = R.width, h = opt.h || R.height, cv = document.createElement('canvas'), Z = 18;
    cv.width = Math.round(w * scale); cv.height = Math.round(h * scale);
    const c = cv.getContext('2d'); c.scale(cv.width / w, cv.height / h);
    // paper with a torn zigzag foot, same as the .zig mask
    c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); if (opt.zig === false) { c.lineTo(w, h); c.lineTo(0, h); }
    const pts = []; if (opt.zig !== false) for (let x = w / 2 % Z - Z; x <= w + Z; x += Z) pts.push([x - Z / 2, h - Z / 2], [x, h]);
    pts.reverse().forEach(([x, y]) => c.lineTo(Math.max(0, Math.min(w, x)), x < 0 || x > w ? h - Z / 2 : y));
    c.closePath(); c.fillStyle = getComputedStyle(el).backgroundColor; c.fill(); c.save(); c.clip(); if (opt.bg) opt.bg(c, w, h);
    const alpha = (e) => { let a = 1; for (; e && e !== el; e = e.parentElement) a *= +getComputedStyle(e).opacity; return a; };
    el.querySelectorAll('*').forEach((e) => {
      const r = e.getBoundingClientRect(), x = r.left - R.left, y = r.top - R.top, s = getComputedStyle(e); if (gone(s)) return; c.globalAlpha = alpha(e);
      for (const [side, ly] of [['Top', y], ['Bottom', y + r.height]]) {
        const b = parseFloat(s[`border${side}Width`]); if (!b || s[`border${side}Style`] === 'none') continue;
        c.strokeStyle = s[`border${side}Color`]; c.lineWidth = b; { const k = s[`border${side}Style`]; c.lineCap = k === 'dotted' ? 'round' : 'butt'; c.setLineDash(k === 'dashed' ? [b * 3, b * 2] : k === 'dotted' ? [.01, b * 2] : []); } c.beginPath(); c.moveTo(x, ly + (side === 'Top' ? b / 2 : -b / 2)); c.lineTo(x + r.width, ly + (side === 'Top' ? b / 2 : -b / 2)); c.stroke();
      }
      if (opt.fills && (s.maskImage || 'none') === 'none' && !/rgba\(.*, 0\)|transparent/.test(s.backgroundColor)) { c.fillStyle = s.backgroundColor; c.beginPath(); c.roundRect(x, y, r.width, r.height, Math.min(parseFloat(s.borderTopLeftRadius) || 0, r.height / 2)); c.fill(); }
      if (e.tagName === 'INPUT' && e.value) { c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; c.fillStyle = s.color; c.textBaseline = 'middle'; c.fillText(e.value, x + parseFloat(s.paddingLeft), y + r.height / 2); c.textBaseline = 'alphabetic'; }
      if (e.tagName === 'IMG') {
        const cover = s.objectFit === 'cover', nw = e.naturalWidth || 100, nh = e.naturalHeight || 100, k = (cover ? Math.max : Math.min)(r.width / nw, r.height / nh), dw = nw * k, dh = nh * k;
        const t = document.createElement('canvas'); t.width = Math.round(r.width * scale); t.height = Math.round(r.height * scale); const q = t.getContext('2d'); q.scale(t.width / r.width, t.height / r.height);
        q.drawImage(e, (r.width - dw) / 2, (r.height - dh) / 2, dw, dh);
        if (e.classList.contains('thermal')) { // receipt print: grey, extra contrast, multiplied into the paper
          const im = q.getImageData(0, 0, t.width, t.height), d = im.data;
          for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = ((d[i] * .2126 + d[i + 1] * .7152 + d[i + 2] * .0722 - 127.5) * 1.45 + 127.5) * 1.12;
          q.putImageData(im, 0, 0); c.globalCompositeOperation = 'multiply';
        } else q.getImageData(0, 0, 1, 1); // throws if the image can't be read, so we fall back to HTML
        c.drawImage(t, x, y, r.width, r.height); c.globalCompositeOperation = 'source-over';
      }
      if (e.tagName === 'path' && s.fill !== 'none') { const vb = e.ownerSVGElement.viewBox.baseVal, o = e.ownerSVGElement.getBoundingClientRect(); c.save(); c.translate(o.left - R.left, o.top - R.top); c.scale(o.width / vb.width, o.height / vb.height); c.fillStyle = s.fill; c.fill(new Path2D(e.getAttribute('d'))); c.restore(); }
    });
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), g = document.createRange();
    while (tw.nextNode()) {
      const n = tw.currentNode, s = getComputedStyle(n.parentElement); if (!n.data.trim() || gone(s)) continue;
      c.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; c.fillStyle = s.color; c.globalAlpha = alpha(n.parentElement);
      const up = c.measureText('x').fontBoundingBoxAscent;
      for (let i = 0; i < n.data.length; i++) { if (/\s/.test(n.data[i])) continue; g.setStart(n, i); g.setEnd(n, i + 1); const r = g.getClientRects()[0]; if (r && r.width) c.fillText(n.data[i], r.left - R.left, r.top - R.top + up); }
    }
    if (opt.over) { c.globalAlpha = 1; c.setLineDash([]); c.lineCap = 'butt'; opt.over(c, w, h); }
    c.restore(); return cv;
  }

  /* ---- one sheet: points joined by near-unstretchable links, plus springs that resist bending ---- */
  function sheet(w, h, seed, opt = {}) {
    const { nx = 9, g: G = 1000, curl = 26, rest = 34, shear = .13, bend = .018, cross = .2, wall = -30, lift = -1, sway = 1, its = 5 } = opt, ny = Math.max(9, Math.round(h / (w / nx))), C = nx + 1, n = C * (ny + 1), id = (i, j) => j * C + i;
    const P = new Float32Array(n * 3), O = new Float32Array(n * 3), N = new Float32Array(n * 3), uv = new Float32Array(n * 2), ix = [], L = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const a = id(i, j); P.set([i / nx * w, j / ny * h, Math.sin(j * .5 + i * .8 + seed) * j * .25], a * 3); uv.set([i / nx, j / ny], a * 2); N[a * 3 + 2] = 1; }
    O.set(P); const V = Float32Array.from(P); // V: what gets drawn, eased between the last two steps
    const link = (i, j, a, b, k) => { if (a < 0 || a > nx || b < 0 || b > ny) return; L.push([id(i, j), id(a, b), Math.hypot((a - i) / nx * w, (b - j) / ny * h), k]); };
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { // top to bottom, so the pull of the rail reaches the foot in one pass
      link(i, j, i, j - 1, 1); link(i, j, i - 1, j, 1); link(i, j, i - 1, j - 1, shear); link(i, j, i + 1, j - 1, shear);
      link(i, j, i - 3, j, cross); link(i, j, i, j - 2, bend); link(i, j, i - 2, j - 2, bend * .7); link(i, j, i + 2, j - 2, bend * .7);
      if (i < nx && j < ny) ix.push(id(i, j), id(i + 1, j), id(i, j + 1), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
    }
    const A = Int32Array.from(L, (l) => l[0] * 3), B = Int32Array.from(L, (l) => l[1] * 3), D = Float32Array.from(L, (l) => l[2]), K = Float32Array.from(L, (l) => l[3]);
    return {
      w, h, nx, ny, C, n, P, O, V, N, uv, ix: new Uint16Array(ix), a: 0, va: 0, seed, opt, fix: new Uint8Array(C).fill(1), free: false, grab: null, top: null, pin: null, // pin[k] = 1 holds any point k where it is (a tear lets them go one by one)
      moving() { let m = 0; for (let o = 0; o < n * 3; o += 15) m = Math.max(m, Math.abs(P[o] - O[o]), Math.abs(P[o + 1] - O[o + 1]), Math.abs(P[o + 2] - O[o + 2])); return m; },
      shove(vx, vy, vz) { for (let o = 0; o < n * 3; o += 3) { const k = uv[o / 3 * 2 + 1]; O[o] -= vx * k / 120; O[o + 1] -= vy * k / 120; O[o + 2] -= vz * k / 120; } },
      nearest(x, y) { let b = 0, d = 1e9; for (let o = C * 3; o < n * 3; o += 3) { const q = (P[o] - x) ** 2 + (P[o + 1] - y) ** 2; if (q < d) { d = q; b = o; } } return b; },
      view(k) {
        for (let o = 0; o < n * 3; o++) V[o] = O[o] + (P[o] - O[o]) * k;
        for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
          const l = id(Math.max(0, i - 1), j) * 3, r = id(Math.min(nx, i + 1), j) * 3, u = id(i, Math.max(0, j - 1)) * 3, d = id(i, Math.min(ny, j + 1)) * 3, o = id(i, j) * 3;
          const ax = V[r] - V[l], ay = V[r + 1] - V[l + 1], az = V[r + 2] - V[l + 2], bx = V[d] - V[u], by = V[d + 1] - V[u + 1], bz = V[d + 2] - V[u + 2];
          const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, m = Math.hypot(x, y, z) || 1; N[o] = x / m; N[o + 1] = y / m; N[o + 2] = z / m;
        }
      },
      step(dt, t, X, e) {
        // the clip lets the top edge rock a touch; the rest of the sheet follows late. Points let go of (fix = 0) fly free
        this.va += (-30 * this.a - 2.2 * this.va) * dt; this.a = Math.max(-.022, Math.min(.022, this.a + this.va * dt));
        const ca = Math.cos(this.a), sa = Math.sin(this.a), g = G * dt * dt, fix = this.fix;
        for (let i = 0; i <= nx; i++) { if (!fix[i]) continue; const o = i * 3, d = (i / nx - .5) * w, q = this.top ? this.top(i / nx) : [w / 2 + d * ca, d * sa, 0]; P[o] = O[o] = q[0]; P[o + 1] = O[o + 1] = q[1]; P[o + 2] = O[o + 2] = q[2]; }
        const pin = this.pin, whip = this.whip; if (whip && (whip.t += dt) > .75) this.whip = null; // a flick: one wave runs from the clip to the foot, which kicks up at the end
        for (let o = 0; o < n * 3; o += 3) {
          if (o < C * 3 && fix[o / 3]) continue; if (pin && pin[o / 3]) { O[o] = P[o]; O[o + 1] = P[o + 1]; O[o + 2] = P[o + 2]; continue; }
          const x = P[o], y = P[o + 1], z = P[o + 2]; let vx = (x - O[o]) / dt, vy = (y - O[o + 1]) / dt, vz = (z - O[o + 2]) / dt;
          const wx = X + x, down = uv[o / 3 * 2 + 1];
          // no wind of its own: a fixed, gentle unevenness and the curl of the foot, plus gusts while someone scrolls
          const wz = (this.free ? 0 : rest * (Math.sin(y * .021 + seed * 2.1) + .7 * Math.sin(x * .024 + y * .008 + seed)) * (.3 + down) + curl * down * down * down)
            + (e.gust ? e.gust * (.2 + Math.sin(y * .03 - t * 7.5 + wx * .009)) * (.4 + down) + e.gust * .45 * Math.sin(wx * .034 - y * .012 - t * 5) : 0);
          if (e.gust) vx += e.gust * .5 * sway * Math.sin(y * .016 - t * 5 + seed) * down * 5 * dt;
          // air pushes on the face of the paper and barely drags along it: that is what makes it float
          const rel = (vx * N[o] + vy * N[o + 1] + (vz - wz) * N[o + 2]) * 5.6 * dt;
          vx -= rel * N[o] + vx * .9 * dt; vy -= rel * N[o + 1] + vy * .9 * dt; vz -= rel * N[o + 2] + vz * .5 * dt;
          if (e.on) { const dx = wx - e.x, dy = y - e.y, f = Math.exp(-(dx * dx + dy * dy) / 7200); if (f > .01) { vx += e.vx * f * 7 * dt; vy += e.vy * f * 2 * dt; vz += lift * e.sp * f * 11 * dt; } }
          if (whip && whip.t > 0) { const f = Math.exp(-(((down - whip.t / .42) / .17) ** 2)) * whip.a * (.35 + down); vz += f * 9500 * dt; vx += f * 1500 * whip.side * dt; }
          O[o] = x; O[o + 1] = y; O[o + 2] = z; P[o] = x + vx * dt; P[o + 1] = y + vy * dt + g; P[o + 2] = z + vz * dt;
        }
        const top = C * 3, held = this.grab;
        for (let it = 0; it < its; it++) {
          for (let q = 0; q < A.length; q++) {
            const a = A[q], b = B[q], x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1, wa = (a < top && fix[a / 3]) || (pin && pin[a / 3]) ? 0 : 1, wb = (b < top && fix[b / 3]) || (pin && pin[b / 3]) ? 0 : 1; if (!(wa + wb)) continue;
            const f = (l - D[q]) / l * K[q] / (wa + wb); if (wa) { P[a] += x * f; P[a + 1] += y * f; P[a + 2] += z * f; } if (wb) { P[b] -= x * f; P[b + 1] -= y * f; P[b + 2] -= z * f; }
          }
          if (held) { const o = held.o; P[o] += (held.x - P[o]) * .35; P[o + 1] += (held.y - P[o + 1]) * .35; P[o + 2] += (held.z - P[o + 2]) * .35; }
        }
        if (!this.free) for (let o = 2; o < n * 3; o += 3) if (P[o] < wall) { P[o] = wall; O[o] = wall; } // whatever hangs behind
      },
    };
  }

  async function stage(host, { scale = 2 } = {}) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    const cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true'); cv.className = 'paper-cv';
    const gl = cv.getContext('webgl2', { alpha: true, antialias: true }); if (!gl) return null;
    const prog = gl.createProgram();
    for (const [k, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
    ['p', 'n', 'uv'].forEach((a, i) => gl.bindAttribLocation(prog, i, a)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('paper:', gl.getProgramInfoLog(prog)); return null; }
    gl.useProgram(prog); const U = Object.fromEntries(['res', 'off', 'vp', 'sh', 't'].map((u) => [u, gl.getUniformLocation(prog, u)]));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    await Promise.all([document.fonts.ready, ...[...host.querySelectorAll('img')].map((i) => { i.loading = 'eager'; return i.decode().catch(() => 0); })]);

    const DT = 1 / 120, e = { gust: 0, x: 0, y: 0, vx: 0, vy: 0, sp: 0, on: false }, st = { cv, env: e, S: [], W: 0, H: 0, dpr: 1, seen: false, busy: null };
    let last = 0, acc = 0, T = 0, raf = 0, quiet = 0, dead = false;
    st.size = (w, h) => { st.dpr = Math.min(scale, Math.max(1.5, devicePixelRatio || 1)); st.W = w; st.H = h; cv.width = Math.round(w * st.dpr); cv.height = Math.round(h * st.dpr); cv.style.width = w + 'px'; cv.style.height = h + 'px'; gl.viewport(0, 0, cv.width, cv.height); };
    // texture(el): paint an element once; several sheets can share it
    st.texture = (el, opt = {}) => {
      const w = el.offsetWidth, h = opt.h || el.offsetHeight, img = paint(el, Math.min(st.dpr * (opt.sharp || 1.5), max / Math.max(w, h)), opt), tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); return { tex, w, h };
    };
    st.drop = (t) => gl.deleteTexture(t.tex);
    // add(texture, at, opt): at() gives the sheet's top-left corner on the canvas
    st.add = (t, at, opt = {}, i = st.S.length) => {
      const s = sheet(t.w, t.h, opt.seed ?? i * 1.7, opt); s.tex = t.tex; s.at = at; s.shadow = opt.shadow !== false;
      s.vao = gl.createVertexArray(); gl.bindVertexArray(s.vao); s.bufs = [0, 1, 2, 3].map(() => gl.createBuffer());
      [[s.P, 3, gl.DYNAMIC_DRAW], [s.N, 3, gl.DYNAMIC_DRAW], [s.uv, 2, gl.STATIC_DRAW]].forEach(([d, z, u], k) => { gl.bindBuffer(gl.ARRAY_BUFFER, s.bufs[k]); gl.bufferData(gl.ARRAY_BUFFER, d, u); gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, z, gl.FLOAT, false, 0, 0); });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.bufs[3]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, s.ix, gl.STATIC_DRAW); gl.bindVertexArray(null); st.S.splice(i, 0, s); return s;
    };
    st.remove = (s) => { gl.deleteVertexArray(s.vao); s.bufs.forEach((b) => gl.deleteBuffer(b)); st.S = st.S.filter((x) => x !== s); };
    const draw = () => {
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform2f(U.res, st.W, st.H);
      const one = (s, sh) => { const [x, y] = s.at(); if (x > st.W + 200 || x + s.w < -200) return; gl.uniform1f(U.sh, sh); gl.uniform2f(U.off, x, y); gl.uniform2f(U.vp, x + s.w / 2, y + Math.min(150, s.h / 2)); gl.bindTexture(gl.TEXTURE_2D, s.tex); gl.bindVertexArray(s.vao); gl.drawElements(gl.TRIANGLES, s.ix.length, gl.UNSIGNED_SHORT, 0); };
      if (st.stacked) st.S.forEach((s) => { if (s.shadow) one(s, 1); one(s, 0); }); // piled sheets shade each other
      else { st.S.forEach((s) => s.shadow && one(s, 1)); st.S.forEach((s) => one(s, 0)); }
    };
    const step = (n, only) => (only || st.S).forEach((s) => { const [x, y] = s.at(), v = { ...e, y: e.y - y }; for (let k = 0; k < n; k++) s.step(DT, T + k * DT, x, v); });
    const upload = (k = 1) => st.S.forEach((s) => { s.view(k); gl.bindBuffer(gl.ARRAY_BUFFER, s.bufs[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.V); gl.bindBuffer(gl.ARRAY_BUFFER, s.bufs[1]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.N); });
    st.settle = (n = 240, only) => { step(n, only); upload(); draw(); };
    st.draw = () => { upload(); draw(); };
    const loop = (t) => {
      raf = 1; if (!st.seen || dead) { raf = 0; return; } acc = Math.min(.05, acc + Math.min(.05, (t - last) / 1000 || 0)); last = t; const n = Math.floor(acc / DT); acc -= n * DT;
      if (n) {
        if (st.busy) st.busy(n * DT); step(n); T += n * DT; const f = Math.exp(-n * DT * 9); e.vx *= f; e.vy *= f; e.sp *= f; e.gust *= Math.exp(-n * DT * 2.1); if (Math.abs(e.gust) < .8) e.gust = 0;
        quiet = !e.gust && e.sp < 2 && !st.S.some((s) => s.free || s.grab || s.whip || s.moving() > .014) ? quiet + 1 : 0;
      }
      upload(acc / DT); draw(); raf = quiet < 30 ? requestAnimationFrame(loop) : 0; // still: go to sleep until the next nudge
    };
    st.wake = () => { quiet = 0; if (st.seen && !raf && !dead) { last = performance.now(); raf = requestAnimationFrame(loop); } };
    st.awake = () => !!raf;
    st.gust = (d, cap = 230, k = .9) => { if (!st.seen) return; e.gust = Math.max(-cap, Math.min(cap, e.gust + Math.max(-60, Math.min(60, d)) * k)); st.wake(); };
    st.on = (area) => { // go live: the canvas takes over from the HTML
      cv.addEventListener('webglcontextlost', () => { dead = true; area.classList.remove('live'); cv.remove(); });
      host.append(cv); area.classList.add('live'); st.settle();
      new IntersectionObserver(([i]) => { st.seen = i.isIntersecting; if (st.seen) st.wake(); }, { rootMargin: '80px' }).observe(cv);
      let px = null;
      area.addEventListener('pointermove', (ev) => {
        if (ev.pointerType === 'touch') return; const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, now = performance.now();
        if (px && now - px[2] < 120) { const q = Math.max(8, now - px[2]) / 1000, c = (v) => Math.max(-900, Math.min(900, v)); const m = st.stir ?? 1; e.vx = c((x - px[0]) / q) * m; e.vy = c((y - px[1]) / q) * m; e.sp = Math.min(900 * m, Math.hypot(e.vx, e.vy)); }
        px = [x, y, now]; e.x = x; e.y = y; e.on = true; st.wake();
      });
      area.addEventListener('pointerleave', () => { e.on = false; px = null; });
    };
    return st;
  }

  // opt.scroll: how much scrolling the page stirs the tickets (1 = a lot). opt.stir: the same for the mouse brushing past, opt.slide: for sliding the rail.
  // opt.flick: a ticket whips when the mouse arrives, and its neighbours feel it (true or 1 = all the way up, .1 = the foot gives a small kick)
  window.GoldiPaper = async (rail, box, sel, opt = {}) => {
    const st = await stage(rail); if (!st) return null;
    const els = [...rail.querySelectorAll(sel)]; let tex = [];
    const build = () => {
      [...st.S].forEach(st.remove); tex.forEach(st.drop); st.size(rail.clientWidth, box.offsetHeight + 60);
      tex = els.map((el) => st.texture(el.firstElementChild)); tex.forEach((t, i) => st.add(t, () => [els[i].offsetLeft - box.scrollLeft, els[0].offsetTop]));
    };
    try { build(); } catch (err) { console.warn('paper: showing the plain tickets instead.', err.message); return null; }
    st.stir = opt.stir ?? 1; st.on(rail);
    let sy = scrollY, sx = box.scrollLeft, rt = 0, moved = -1e4; const k = opt.scroll ?? 1, sl = opt.slide ?? 1, fl = +(opt.flick || 0);
    addEventListener('scroll', () => { const d = scrollY - sy; sy = scrollY; moved = performance.now(); st.gust(d, 230 * k, .9 * k); if (st.seen) st.S.forEach((s, i) => { s.va += Math.max(-60, Math.min(60, d)) * (i % 2 ? .0012 : -.001) * k; }); }, { passive: true });
    box.addEventListener('scroll', () => { // sliding the rail: the paper trails behind its clip
      const d = Math.max(-40, Math.min(40, box.scrollLeft - sx)); sx = box.scrollLeft; moved = performance.now(); st.gust(Math.abs(d), 120 * sl, .8 * sl);
      st.S.forEach((s) => { s.va -= d * .002 * sl; for (let j = 1; j <= s.ny; j++) for (let i = 0; i <= s.nx; i++) { const o = (j * s.C + i) * 3, m = d * .12 * sl * j / s.ny; s.P[o] += m; s.O[o] += m; } });
    }, { passive: true });
    if (fl) els.forEach((el, i) => el.addEventListener('pointerenter', (ev) => { if (performance.now() - (el.flicked || -1e4) < 1300 || performance.now() - moved < 260) return; el.flicked = performance.now(); // one flick at a time, so quick passes don't pile up; and a ticket that slides under a resting mouse is left alone
      if (ev.pointerType === 'touch') return; const r = el.getBoundingClientRect(), side = ev.clientX < r.left + r.width / 2 ? 1 : -1;
      st.S.forEach((s, j) => { const far = Math.abs(j - i); if (far < 3 && !(far && s.whip)) s.whip = { t: -far * .09, a: [1, .3, .12][far] * fl, side: far ? Math.sign(j - i) : side }; }); st.wake();
    }));
    new ResizeObserver(() => { if (Math.abs(rail.clientWidth - st.W) < 1 && Math.abs(box.offsetHeight + 60 - st.H) < 1) return; clearTimeout(rt); rt = setTimeout(() => { build(); st.settle(); st.wake(); }, 160); }).observe(box);
    return st;
  };
  window.GoldiPaper.stage = stage; window.GoldiPaper.paint = paint;
})();
