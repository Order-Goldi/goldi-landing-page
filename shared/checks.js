/* Same table, same night: what happens to the two checks as you scroll away.
   Both sit still when you arrive, with nothing else on screen. Scroll on and the page holds while one check is stamped VOID, a wire recycling can
   slides in from the left, and the crumpled check drops to the bottom of it, in plain sight. A spike with a pile of orders slides in from the right, and the good check is slammed onto it. Then the page lets go.
   Both are the real HTML checks, painted once onto a sheet and bent in WebGL (needs shared/paper.js for the painting).
   Every pose is a plain function of time, so scrolling back up plays it in reverse and puts the checks back.
   Phones do the same, one check at a time. No WebGL2, or reduced motion: the HTML checks simply stay where they are. */
(() => {
  const VS = `#version 300 es
  in vec3 p; in vec3 n; in vec2 uv; in float ao; uniform vec2 res, vp; uniform float far, bias; out vec2 v; out vec3 N; out float A;
  void main() { vec2 s = vp + (p.xy - vp) / (1. - p.z / far); gl_Position = vec4(s.x / res.x * 2. - 1., 1. - s.y / res.y * 2., -(p.z + bias) / 3000., 1.); v = uv; N = n; A = ao; }`;
  const FS = `#version 300 es
  precision highp float; in vec2 v; in vec3 N; in float A; uniform sampler2D t; uniform vec3 back; uniform float hard; out vec4 o;
  vec2 h2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
  vec3 facet(vec2 u) { // crumpled paper is flat little facets with sharp edges: xy = which way this one leans, z = 1 on an edge
    vec2 i = floor(u), f = u - i, w = vec2(0.); float a = 9., b = 9.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = h2(i + g), r = g + o - f; float d = dot(r, r); if (d < a) { b = a; a = d; w = h2(i + g + 37.) - .5; } else if (d < b) b = d; }
    return vec3(w, 1. - smoothstep(0., .09, sqrt(b) - sqrt(a)));
  }
  void main() {
    vec4 c = texture(t, v, -.7); if (c.a < .5) discard; c.rgb /= c.a; vec3 n = normalize(N), L = normalize(vec3(-.5, -.62, .85));
    if (hard > 0.) { vec2 u = v * vec2(1., 1.2) + .012 * sin(v.yx * 40.); vec3 a = facet(u * 6.5), b = facet(u * 15. + 7.); n = normalize(n + hard * vec3(a.xy * 1.05 + b.xy * .75, 0.) * sign(n.z)); c.rgb *= 1. + hard * (b.z * .03 + a.z * .05 - .07); } // hard: how crumpled it is
    if (n.z < 0.) { n = -n; c.rgb = back; } // the blank side
    float d = dot(n, L) - L.z; o = vec4(c.rgb * clamp((1. + d * (d < 0. ? .95 : 1.1)) * A, mix(.62, .22, hard), 1.12), 1.);
  }`;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), sm = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, mix = (a, b, k) => a + (b - a) * k;
  const rnd = (n) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
  const noise = (x, y, s) => { const X = Math.floor(x), Y = Math.floor(y), f = x - X, g = y - Y, h = (a, b) => rnd(a * 1.31 + b * 57.7 + s), u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (h(X, Y) * (1 - u) + h(X + 1, Y) * u) * (1 - v) + (h(X, Y + 1) * (1 - u) + h(X + 1, Y + 1) * u) * v; };
  // creases: random heights on a coarse, skewed grid, joined by flat facets
  const fold = (u, v, a, b, seed) => { u += .05 * Math.sin(v * 9 + seed); v += .05 * Math.sin(u * 8 - seed); const x = u * a, y = v * b, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, h = (p, q) => rnd(p * 12.7 + q * 41.3 + seed * 9.1) * 2 - 1; return f + g < 1 ? h(i, j) + (h(i + 1, j) - h(i, j)) * f + (h(i, j + 1) - h(i, j)) * g : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - f) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - g); };
  const keys = (K, t) => { if (t <= K[0][0]) return K[0][1]; for (let i = 1; i < K.length; i++) if (t < K[i][0]) return mix(K[i - 1][1], K[i][1], sm((t - K[i - 1][0]) / (K[i][0] - K[i - 1][0]))); return K[K.length - 1][1]; };
  const cssGrad = (c, w, h, deg, stops) => { const a = deg * Math.PI / 180, sx = Math.sin(a), cy = -Math.cos(a), l = (Math.abs(w * sx) + Math.abs(h * cy)) / 2, g = c.createLinearGradient(w / 2 - sx * l, h / 2 - cy * l, w / 2 + sx * l, h / 2 + cy * l); stops.forEach(([p, col]) => g.addColorStop(p, col)); c.fillStyle = g; c.fillRect(0, 0, w, h); };

  /* ---- the VOID stamp: the same box and letters, pressed on with a tired ink pad ---- */
  const inkStamp = (el) => {
    const cs = getComputedStyle(el), w = el.offsetWidth, h = el.offsetHeight, f = parseFloat(cs.fontSize), b = parseFloat(cs.borderTopWidth), K = 3, pad = 5, cv = document.createElement('canvas'), W = cv.width = (w + pad * 2) * K, H = cv.height = (h + pad * 2) * K, c = cv.getContext('2d', { willReadFrequently: true });
    c.scale(K, K); c.translate(pad + w / 2, pad + h / 2); c.strokeStyle = c.fillStyle = '#D8381F'; c.lineWidth = b; c.beginPath(); c.roundRect(-w / 2 + b / 2, -h / 2 + b / 2, w - b, h - b, parseFloat(cs.borderTopLeftRadius) - b / 2); c.stroke();
    c.font = `700 ${f}px 'Visuelt Pro', sans-serif`; c.letterSpacing = f * -.02 + 'px'; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; const m = c.measureText('VOID'); c.fillText(el.dataset.t || (el.dataset.t = el.textContent), 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    const im = c.getImageData(0, 0, W, H), d = im.data, A = new Uint8ClampedArray(W * H); for (let i = 0; i < A.length; i++) A[i] = d[i * 4 + 3]; const at = (x, y) => x < 0 || y < 0 || x >= W || y >= H ? 0 : A[y * W + x];
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const X = Math.round(x + (noise(x / 7, y / 7, 5) - .5) * 5 + (noise(x / 2.6, y / 2.6, 8) - .5) * 3), Y = Math.round(y + (noise(x / 7, y / 7, 31) - .5) * 5 + (noise(x / 2.6, y / 2.6, 44) - .5) * 3), a = at(X, Y); // edges never print clean
      if (!a) { d[i * 4 + 3] = 0; continue; }
      const rim = Math.min(at(X - 6, Y), at(X + 6, Y), at(X, Y - 6), at(X, Y + 6)) < 90 ? 1 : 0, dry = noise(x / 74, y / 60, 3), lean = clamp(x / W * .9 + (1 - y / H) * .45 - .55), grain = noise(x / 5, y / 5, 12) * .55 + noise(x / 2, y / 2, 21) * .45; // pressed harder on the left, ink pools at the rims
      const gone = clamp((grain + dry * .5 + lean * .3 - (rim ? 1.12 : .9)) / .14), fibre = noise(x / 26, y / 1.7, 17) > .8 - lean * .16 ? .4 : 0;
      d[i * 4] = 216 - rim * 16; d[i * 4 + 1] = 56 - rim * 14; d[i * 4 + 2] = 31 - rim * 6; d[i * 4 + 3] = a * clamp((1 - gone * .94) * (1 - fibre) * (.84 + rim * .16 - dry * .16));
    }
    c.putImageData(im, 0, 0); el.querySelector('canvas')?.remove(); cv.style.cssText = `position:absolute;left:${-b - pad}px;top:${-b - pad}px;width:${w + pad * 2}px;height:${h + pad * 2}px`; el.append(cv); el.style.color = el.style.borderColor = 'transparent'; return { cv, w: w + pad * 2, h: h + pad * 2 };
  };

  /* ---- orders already on the spike: small tickets, drawn straight onto a canvas ---- */
  const ORDERS = [
    ['Table 4', '6:52', '#FFFDF8', ['1 Tomato salad', 'Omit: burrata'], ['1 Grilled salmon', 'Substitute: olive oil', 'for lemon butter'], ['2 Fruit sorbet']],
    ['Bar 2', '6:58', '#FFDF8C', ['1 Edamame'], ['1 Chicken pad thai', 'Omit: peanuts'], ['1 Chocolate torte']],
    ['Table 9', '7:03', '#FFFDF8', ['2 Hummus', 'Substitute: cucumber', 'for pita'], ['1 Steak frites', 'Omit: herb butter']],
    ['Room 508', '7:09', '#FFC7A8', ['1 Mushroom risotto', 'Omit: parmesan'], ['1 Lobster roll'], ['1 Fruit sorbet']],
    ['Pool 3', '7:11', '#FFFDF8', ['3 Tuna crudo', 'Omit: cilantro'], ['1 Margherita pizza', 'Substitute: cashew cheese', 'for mozzarella']],
    ['Table 1', '7:16', '#FFDF8C', ['1 Crispy calamari'], ['1 Plant-based burger', 'Omit: cheddar'], ['1 Pistachio gelato']],
    ['Table 7', '7:20', '#FFFDF8', ['1 Chicken pad thai', 'Omit: egg, cilantro'], ['1 Chocolate torte', 'Substitute: coconut cream', 'for whipped cream']],
  ];
  const orderTicket = ([a, b, col, ...items], w = 220, h = 286, k = 2) => {
    const cv = document.createElement('canvas'), c = cv.getContext('2d'), F = "'Visuelt Pro', sans-serif", z = 11; cv.width = w * k; cv.height = h * k; c.scale(k, k);
    c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); c.lineTo(w, h - z / 2); for (let x = w; x > 0; x -= z) { c.lineTo(x - z / 2, h); c.lineTo(x - z, h - z / 2); } c.closePath(); c.fillStyle = col; c.fill();
    c.fillStyle = c.strokeStyle = '#57513f'; c.font = `400 12px ${F}`; c.fillText(a, 18, 28); c.textAlign = 'right'; c.fillText(b, w - 18, 28); c.textAlign = 'left'; const dash = (y) => { c.setLineDash([4, 4]); c.lineWidth = 1.2; c.beginPath(); c.moveTo(18, y); c.lineTo(w - 18, y); c.stroke(); }; dash(42);
    let y = 66; items.forEach(([t, ...n]) => { c.fillStyle = '#131313'; c.font = `700 16px ${F}`; c.fillText(t, 18, y); y += 18; n.forEach((q) => { c.fillStyle = '#57513f'; c.font = `400 13px ${F}`; c.fillText(q, 32, y); y += 16; }); y += 10; }); dash(h - 34); return cv;
  };

  /* ---- one WebGL canvas inside one half ---- */
  const stage = (host) => {
    const cv = document.createElement('canvas'); cv.className = 'checks-cv'; cv.setAttribute('aria-hidden', 'true'); const gl = cv.getContext('webgl2', { alpha: true, antialias: true }); if (!gl) throw new Error('no WebGL2');
    const prog = gl.createProgram(); for (const [k, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
    ['p', 'n', 'uv', 'ao'].forEach((a, i) => gl.bindAttribLocation(prog, i, a)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog); const U = Object.fromEntries(['res', 'vp', 'far', 'back', 'hard', 'bias'].map((u) => [u, gl.getUniformLocation(prog, u)])); gl.enable(gl.DEPTH_TEST); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); let trash = [];
    const st = { cv, gl, W: 0, H: 0, dpr: 1,
      size() { trash.forEach((f) => f()); trash = []; st.W = host.clientWidth; st.H = host.offsetHeight; st.dpr = Math.min(2, Math.max(1.5, devicePixelRatio || 1)); cv.width = Math.round(st.W * st.dpr); cv.height = Math.round(st.H * st.dpr); cv.style.width = st.W + 'px'; cv.style.height = st.H + 'px'; gl.viewport(0, 0, cv.width, cv.height); },
      tex(img) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D); [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([a, b]) => gl.texParameteri(gl.TEXTURE_2D, a, b)); trash.push(() => gl.deleteTexture(t)); return t; },
      mesh(NX, NY, tex, back = [.93, .915, .87]) {
        const n = (NX + 1) * (NY + 1), s = { NX, NY, n, tex, back, P: new Float32Array(n * 3), N: new Float32Array(n * 3), ao: new Float32Array(n).fill(1), hard: 0, bias: 0, far: 2600, vp: [0, 0] }, uv = new Float32Array(n * 2); for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) uv.set([i / NX, j / NY], (j * (NX + 1) + i) * 2);
        const vao = gl.createVertexArray(); gl.bindVertexArray(vao); s.buf = [[s.P, 3], [s.N, 3], [uv, 2], [s.ao, 1]].map(([d, z], k) => { const q = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, z, gl.FLOAT, false, 0, 0); return q; });
        const ix = []; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i; ix.push(a, a + 1, a + NX + 1, a + 1, a + NX + 2, a + NX + 1); } const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW); gl.bindVertexArray(null); s.vao = vao; s.count = ix.length; trash.push(() => { gl.deleteVertexArray(vao); s.buf.concat(ib).forEach((b) => gl.deleteBuffer(b)); }); return s;
      },
      clear() { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniform2f(U.res, st.W, st.H); },
      draw(s) {
        const { P, N, NX, NY } = s; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const id = (a, b) => (b * (NX + 1) + a) * 3, l = id(Math.max(0, i - 1), j), r = id(Math.min(NX, i + 1), j), u = id(i, Math.max(0, j - 1)), d = id(i, Math.min(NY, j + 1)), o = id(i, j), ax = P[r] - P[l], ay = P[r + 1] - P[l + 1], az = P[r + 2] - P[l + 2], bx = P[d] - P[u], by = P[d + 1] - P[u + 1], bz = P[d + 2] - P[u + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, m = Math.hypot(x, y, z) || 1; N[o] = x / m; N[o + 1] = y / m; N[o + 2] = z / m; }
        gl.uniform2f(U.vp, ...s.vp); gl.uniform1f(U.far, s.far); gl.uniform1f(U.hard, s.hard); gl.uniform1f(U.bias, s.bias); gl.uniform3f(U.back, ...s.back); gl.bindTexture(gl.TEXTURE_2D, s.tex); gl.bindVertexArray(s.vao);
        [P, N, , s.ao].forEach((d, k) => { gl.bindBuffer(gl.ARRAY_BUFFER, s.buf[k]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); }); gl.drawElements(gl.TRIANGLES, s.count, gl.UNSIGNED_SHORT, 0);
      } };
    host.append(cv); return st;
  };
  const NX = 46, NY = 62, n = (NX + 1) * (NY + 1), [F1, F2, F3, F4, F5] = [[5.3, 7.4, 1], [11, 15, 4], [4.1, 5.2, 7], [4.4, 5.6, 11], [17, 23, 15]].map(([a, b, s]) => { const f = new Float32Array(n); for (let j = 0, o = 0; j <= NY; j++) for (let i = 0; i <= NX; i++, o++) f[o] = fold(i / NX, j / NY, a, b, s); return f; });
  const paintCheck = (st, host, el, opt) => { const pg = el.querySelector('.pg'), was = el.style.transform; el.style.transform = 'none'; const R = host.getBoundingClientRect(), b = pg.getBoundingClientRect(), img = GoldiPaper.paint(pg, st.dpr * 1.6, opt); el.style.transform = was; return { tex: st.tex(img), w: b.width, h: b.height, x: b.left - R.left + b.width / 2, y: b.top - R.top + b.height / 2 }; };

  /* ---- the recycling can: a see-through basket of crossed wire, in two layers, so the ball drops between its back and its front ---- */
  const CAN = (() => {
    const at = (t, a) => [150 + mix(136, 104, t) * Math.cos(a), mix(48, 262, t) + mix(35, 26, t) * Math.sin(a)], pt = (q) => q.map((v) => v.toFixed(1)).join(' '), W = 26, TURN = .92, side = ['', '']; // side: 0 back, 1 front
    for (const dir of [1, -1]) for (let k = 0; k < W; k++) { let was = -1; for (let n = 0; n <= 28; n++) { const t = n / 28, a = k / W * Math.PI * 2 + dir * TURN * t, f = Math.sin(a) >= 0 ? 1 : 0; side[f] += (f === was ? 'L' : 'M') + pt(at(t, a)); was = f; } }
    const floor = [-.72, -.36, 0, .36, .72].map((x) => { const y = Math.sqrt(1 - x * x); return `M${pt([150 + 104 * x, 262 - 26 * y])}L${pt([150 + 104 * x, 262 + 26 * y])}M${pt([150 - 104 * y, 262 + 26 * x])}L${pt([150 + 104 * y, 262 + 26 * x])}`; }).join('');
    const metal = (id, a, b, c) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="14" x2="286"><stop stop-color="${a}"/><stop offset=".3" stop-color="${b}"/><stop offset=".62" stop-color="${c}"/><stop offset="1" stop-color="${a}"/></linearGradient>`;
    const rod = (d, w, g, edge) => `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="${edge}" stroke-width="${w + 1.7}"/><path d="${d}" stroke="url(#${g})" stroke-width="${w}"/></g>`; // a dark edge keeps the wire readable over white paper
    return [
      `<defs>${metal('wB', '#4b5257', '#8b9399', '#6b7379')}</defs>` + rod(floor, 1.6, 'wB', '#26292b') + rod(side[0], 1.7, 'wB', '#26292b') + rod('M46 262A104 26 0 0 1 254 262', 4, 'wB', '#26292b') + rod('M14 48A136 35 0 0 1 286 48', 6.5, 'wB', '#26292b'),
      `<defs>${metal('wF', '#8d969c', '#ffffff', '#c3cacf')}</defs>` + rod(side[1], 2.1, 'wF', '#3b4146') + rod('M46 262A104 26 0 0 0 254 262', 5.5, 'wF', '#3b4146') + rod('M14 48A136 35 0 0 0 286 48', 8.5, 'wF', '#3b4146')
        + `<g transform="rotate(-3 150 104)"><path d="M130 80v10M170 80v10" stroke="#dfe4e7" stroke-width="3" stroke-linecap="round"/><rect x="117" y="87" width="66" height="50" rx="9" fill="#2F74B5" stroke="#1B4A78" stroke-width="1.5"/><g transform="translate(130.500 91.500) scale(1.65)" fill="#F8F5EB"><path d="M5.77 7.15L7.2 4.78l1.03-1.71c.39-.65 1.33-.65 1.72 0l1.48 2.46-1.23 2.06-1 1.62zM21.72 12.97l-1.6-2.66-3.46 2L18.87 16H20c.76 0 1.45-.43 1.79-1.11.14-.28.21-.58.21-.89 0-.36-.1-.71-.28-1.03zM16 21h1.500c.76 0 1.450-.43 1.790-1.110L20.740 17H16v-2l-4 4 4 4zM10 17H5.700l-.84 1.410c-.3.5-.32 1.120-.06 1.650.28.57.87.94 1.520.94H10zM6.120 14.350l1.730 1.040L6.480 9.900 1 11.270l1.700 1.020-.41.69c-.35.59-.38 1.310-.07 1.920l1.630 3.260zM17.020 5.140l-1.300-2.170C15.350 2.370 14.700 2 14 2h-3.530l3.120 5.200-1.720 1.030 5.490 1.370 1.370-5.490z"/></g></g>`, // the tag that says what it is
    ];
  })();
  const glide = (x) => 1 - (1 - clamp(x)) ** 3; // pushed in hard, coasts to a stop

  /* ---- left: VOID is stamped on, a can slides in, the check is crumpled in three squeezes and dropped into it ---- */
  const STAMP = .62, INK = .16, ROLL = .34; // seconds: when the crumple starts, when the stamp lands, and when the can sets off
  const crumpler = (host) => {
    const st = stage(host), el = host.querySelector('.ck'), stamp = el.querySelector('.void'), shade = host.querySelector('.floor-shade'), DROP = .98, loom = document.createElement('i'); loom.className = 'void-shade'; stamp.before(loom); let m, B, floor, R, toss, away;
    const can = CAN.map((g, i) => { const d = document.createElement('div'); d.className = 'checks-cv'; d.innerHTML = `<svg viewBox="0 0 300 300" width="100%" height="100%" style="display:block;overflow:visible" aria-hidden="true">${g}</svg>`; d.style.cssText = `z-index:${i ? 4 : 2};transform-origin:50% 90%;visibility:hidden;will-change:transform`; host.append(d); return d; });
    const hop = (t, fall) => { const g = 3600; let h = fall, a = Math.sqrt(2 * h / g); if (t < a) return h - g * t * t / 2; t -= a; for (const k of [.13, .025]) { h = fall * k; a = Math.sqrt(8 * h / g); if (t < a) return 4 * h * (t / a) * (1 - t / a); t -= a; } return 0; }; // height above the floor after letting go: fall, then two small bounces
    return { t: 0, want: 0, warm: 1.3, T: 2.1 + STAMP, rest: 1.62 + STAMP, host,
      build() {
        st.size(); const ink = inkStamp(stamp), sx = stamp.offsetLeft, sy = stamp.offsetTop;
        const bg = (c, w, h) => [[95, [[.72, 'rgba(255,255,255,0)'], [.724, 'rgba(255,255,255,.6)'], [.79, 'rgba(255,255,255,0)']]], [20, [[.7, 'rgba(0,0,0,0)'], [.706, 'rgba(0,0,0,.12)'], [.8, 'rgba(0,0,0,0)']]], [158, [[.22, 'rgba(0,0,0,0)'], [.225, 'rgba(0,0,0,.1)'], [.33, 'rgba(0,0,0,0)']]], [64, [[.55, 'rgba(255,255,255,0)'], [.555, 'rgba(255,255,255,.75)'], [.63, 'rgba(255,255,255,0)']]], [112, [[.38, 'rgba(0,0,0,0)'], [.386, 'rgba(0,0,0,.13)'], [.47, 'rgba(0,0,0,0)']]]].forEach(([a, s]) => cssGrad(c, w, h, a, s));
        const over = (c) => { c.save(); c.globalCompositeOperation = 'multiply'; c.translate(sx, sy); c.rotate(-14 * Math.PI / 180); c.drawImage(ink.cv, -ink.w / 2, -ink.h / 2, ink.w, ink.h); c.restore(); };
        B = paintCheck(st, host, el, { zig: false, bg, over }); m = st.mesh(NX, NY, B.tex, [.8, .775, .71]); m.far = 1500; R = B.w * .2; const w = R * 3.3, top = st.H - 20 - w * .96; can.forEach((d) => { d.style.left = B.x - w / 2 + 'px'; d.style.top = top + 'px'; d.style.width = d.style.height = w + 'px'; });
        away = B.x + w * .62; toss = Math.min(B.y, top + w * .16 - R * 1.9); floor = top + w * .625; // floor: where the ball comes to rest, on the bottom of the basket
      },
      draw() {
        const at = this.t, t = Math.max(0, at - STAMP), hit = at - INK; // the page's own check takes the stamp, then the paper one takes over
        stamp.style.opacity = at ? (.94 * clamp((at - INK + .07) / .05)).toFixed(3) : 0; stamp.style.scale = hit < 0 ? mix(1, 1.75, clamp(-hit / .1)).toFixed(3) : (1 - .03 * Math.exp(-hit * 22)).toFixed(3);
        loom.style.opacity = hit < 0 ? (.5 * sm(at / INK)).toFixed(3) : (.5 * Math.exp(-hit * 26)).toFixed(3); loom.style.transform = `translate(-50%, -50%) translate(${(46 * clamp(-hit / INK)).toFixed(1)}px, ${(52 * clamp(-hit / INK)).toFixed(1)}px) rotate(-14deg) scale(${(1 + .5 * clamp(-hit / INK)).toFixed(3)})`;
        const jolt = hit > 0 && !t ? Math.exp(-hit * 13) : 0; el.style.translate = jolt > .01 ? `0 ${(9 * jolt * Math.cos(hit * 30)).toFixed(2)}px` : ''; el.style.rotate = jolt > .01 ? (.7 * jolt * Math.cos(hit * 26)).toFixed(3) + 'deg' : '';
        const fall = Math.max(40, floor - toss), u = clamp((at - ROLL) / .8), bump = at - STAMP - DROP - Math.sqrt(2 * fall / 3600), rock = bump > 0 ? Math.exp(-bump * 7) : 0, tip = -7 * (1 - u) ** 2 + (u === 1 ? 1.1 * Math.exp(-(at - ROLL - .8) * 8) * Math.sin((at - ROLL - .8) * 24) : 0) + 1.9 * rock * Math.sin(bump * 27);
        can.forEach((d) => { d.style.visibility = u ? 'visible' : 'hidden'; d.style.transform = `translate(${(-away * (1 - glide(u))).toFixed(1)}px, ${(rock * 5 * Math.cos(bump * 30)).toFixed(1)}px) rotate(${tip.toFixed(2)}deg)`; });
        el.style.opacity = t > 0 ? 0 : ''; st.cv.style.zIndex = 3; shade.style.opacity = 0; st.clear(); if (!t) return;
        const c = keys([[0, 0], [.27, .4], [.35, .37], [.58, .79], [.66, .76], [.92, 1]], t), d = Math.max(0, t - DROP), roll = 1 - Math.exp(-d * 2.6);
        const cx = B.x + 1, cy = (d ? floor - hop(d, fall) : mix(B.y + 10 * (1 - c), toss, sm((t - .3) / .6))) - Math.sin(clamp(t / .92) * Math.PI * 3) * 5 * (1 - roll), rz = -.105 - c * .32 - roll * .7, ry = Math.sin(t * 7) * .3 * c * (1 - roll) + roll * .5, cz = Math.cos(rz), sz = Math.sin(rz), cY = Math.cos(ry), sY = Math.sin(ry);
        for (let j = 0, o = 0; j <= NY; j++) for (let i = 0; i <= NX; i++, o++) {
          const x = (i / NX - .5) * B.w, y = (j / NY - .5) * B.h, q = Math.max(Math.abs(i / NX * 2 - 1), Math.abs(j / NY * 2 - 1)), e = sm(c * 1.4 - .4 * (1 - q)), mid = Math.sin(Math.PI * e), az = Math.atan2(y, x), pol = Math.min(1, q ** .9) * 3.08, r = R * (1 + F1[o] * .2 + F2[o] * .15 + F5[o] * .03);
          const X = mix(x + F3[o] * 26 * mid, r * Math.sin(pol) * Math.cos(az), e), Y = mix(y + F4[o] * 26 * mid, r * Math.sin(pol) * Math.sin(az), e), Z = mix((F1[o] * 46 + F2[o] * 20 + F5[o] * 3) * sm(c * 3), r * Math.cos(pol), e), X2 = X * cY + Z * sY;
          m.P[o * 3] = cx + X2 * cz - Y * sz; m.P[o * 3 + 1] = cy + X2 * sz + Y * cz; m.P[o * 3 + 2] = -X * sY + Z * cY; m.ao[o] = 1 - sm(c * 2) * (.24 * clamp(-F1[o]) + .3 * clamp(-F2[o]) + .1 * clamp(-F5[o])) + e * .04;
        }
        m.vp = [cx, cy]; m.hard = sm(c * 2.5); st.draw(m);
      } };
  };

  /* ---- right: the spike slides in with its pile of orders, then the check goes up over the needle and down hard onto the pile ---- */
  const TILT = 1.2, SLAM = .56, HIT = .68, PILE = 13, STEP = 8, LEAD = .42, COAST = .7; // the orders on the spike are cut from the same roll as our check, so they're nearly its size
  const spiker = (host, small) => {
    const st = stage(host), el = host.querySelector('.ck'), base = host.querySelector('.spike'), title = host.querySelector('.t h2'), px = 20, py = 26; let m, B, S, pile, pin;
    const inTicket = (s, x, y) => { const c = Math.cos(-s.yaw), k = Math.sin(-s.yaw), a = x * c - y * k + s.ox, b = x * k + y * c + s.oy; return Math.hypot(Math.max(0, Math.abs(a) - s.w / 2), Math.max(0, Math.abs(b) - s.h / 2)); }; // how far outside a ticket a point on the pile is
    return { t: 0, want: 0, warm: .9, T: 1.9 + LEAD, rest: 1.35 + LEAD, host,
      build() {
        st.size(); B = paintCheck(st, host, el, {}); m = st.mesh(NX, NY, B.tex); const z = small.matches ? .84 : clamp(B.h / 440, .84, 1); S = { x: B.x, floor: st.H - 96 * z, tall: Math.min(372, B.h * .8), z };
        const T = ORDERS.map((o) => st.tex(orderTicket(o)));
        pile = Array.from({ length: PILE }, (_, i) => { const w = Math.min(1, 330 / B.w) * (small.matches ? .78 : .88) * B.w * (.88 + rnd(i * 3.1) * .14), s = st.mesh(px, py, T[(i * 3 + 1) % T.length]); return Object.assign(s, { w, h: w * (1.12 + rnd(i * 5.7) * .2), yaw: ((rnd(i * 7.3 + 1) - .5) * 1.5 + (i % 2 ? .22 : -.22)) * (small.matches ? .5 : .8), ox: (rnd(i * 2.9 + 4) - .5) * 34 * z, oy: (rnd(i * 4.3 + 9) - .5) * 40 * z, y0: S.floor - (12 + i * STEP) * z, D: mix(17, 9, i / PILE) }); });
        const nd = document.createElement('canvas'); nd.width = 16; nd.height = 4; const c = nd.getContext('2d'), g = c.createLinearGradient(0, 0, 16, 0); [[0, '#7e8585'], [.32, '#ffffff'], [.6, '#b4baba'], [1, '#5f6666']].forEach(([p, k]) => g.addColorStop(p, k)); c.fillStyle = g; c.fillRect(0, 0, 16, 4); pin = st.mesh(1, 24, st.tex(nd));
        base.style.cssText = `left:${S.x - 160}px;top:${S.floor - 65 + 22 * z}px;transform:scale(${(B.w * Math.min(1, 330 / B.w) * (small.matches ? .78 : .88) / 218).toFixed(3)})`; // wide enough to show under the pile
      },
      draw() {
        const at = this.t, t = Math.max(0, at - LEAD), hit = t - HIT, on = hit > 0, z = S.z, u = clamp(at / COAST), px0 = S.x + (st.W - S.x + B.w * .75) * (1 - glide(u)), stopd = at - COAST; // px0: where the spike is on its way in
        base.style.visibility = at ? 'visible' : 'hidden'; base.style.translate = (px0 - S.x).toFixed(1) + 'px 0'; if (!at) { el.style.opacity = title.style.transform = ''; st.clear(); return; }
        const wob = .07 * (1 - u) ** 2 - (stopd > 0 ? .018 * Math.exp(-stopd * 6) * Math.sin(stopd * 22) : 0) + (on ? .045 * Math.exp(-hit * 5) * Math.sin(hit * 34) : 0), bend = (y) => wob * (S.floor - y), ct = Math.cos(TILT), sn = Math.sin(TILT);
        el.style.opacity = t > 0 ? 0 : ''; st.cv.style.zIndex = t > 0 ? 3 : 1; st.clear(); // the pile sits behind the check until it lifts off
        // our check
        const k = Math.min(1, 330 / B.w) * (small.matches ? .78 : .88), sc = mix(1, k, sm(t / .5)), top = S.floor - S.tall, over = top - 46 * z, rest = pile[PILE - 1].y0 - 10 * z, lift = sm(t / .42);
        const y0 = t < SLAM ? mix(B.y, over, lift) - Math.sin(clamp((t - .4) / .16) * Math.PI) * 6 : !on ? mix(over, rest, ((t - SLAM) / (HIT - SLAM)) ** 1.6) : rest + Math.exp(-hit * 9) * Math.sin(hit * 40) * -7, tilt = TILT * sm((t - .04) / .4), yaw = -.13 * sm(t / .5) - (on ? .05 * (1 - Math.exp(-hit * 7)) : 0), cx = mix(B.x, px0, lift) + bend(y0) * lift, land = on ? 1 : clamp(1 - (rest - y0) / 90) * (t > SLAM ? 1 : 0);
        // the pile: every ticket droops the same way, so none cuts through the next. It jumps when ours lands
        pile.forEach((s, i) => {
          const up = i / PILE, jolt = on ? Math.exp(-hit * 9) * Math.sin(hit * 42) * 5 * up : 0, flap = on ? 15 * up * Math.exp(-hit * 5.5) * Math.abs(Math.sin(hit * 19)) : 0, a0 = s.yaw + (on ? (rnd(i) - .5) * .05 * (1 - Math.exp(-hit * 8)) : 0), cy = Math.cos(a0), sy = Math.sin(a0), Y = s.y0 + jolt, X = px0 + bend(s.y0), next = pile[i + 1];
          for (let j = 0, o = 0; j <= py; j++) for (let q = 0; q <= px; q++, o++) {
            const a = (q / px - .5) * s.w - s.ox, b = (j / py - .5) * s.h - s.oy, x = a * cy - b * sy, y = a * sy + b * cy, r = Math.hypot(x, y) / (228 * z), Z = -(s.D - flap) * z * r ** 1.7 + Math.max(0, 1 - r * 8) * -3; s.P[o * 3] = X + x; s.P[o * 3 + 1] = Y + y * ct - Z * sn; s.P[o * 3 + 2] = y * sn + Z * ct;
            const gap = next ? inTicket(next, x, y) : land ? mix(60, Math.hypot(Math.max(0, Math.abs(x) - B.w * k / 2), Math.max(0, Math.abs(y) - B.h * k / 2)), land) : 60; s.ao[o] = 1 - .44 * (1 - sm(gap / (24 * z))) - .05 * (1 - up); // shaded where the ticket above covers it
          }
          s.vp = [px0, S.floor - 60]; st.draw(s);
        });
        for (let j = 0, o = 0; j <= 24; j++) for (let i = 0; i <= 1; i++, o++) { const y = j < 5 ? j * 4 : mix(16, S.tall, (j - 4) / 20), w = Math.min(1, y / 18) * 2.8; pin.P.set([px0 + (i ? w : -w) + bend(top + y), top + y, 0], o * 3); } pin.vp = [px0, S.floor]; pin.far = 1e6; st.draw(pin);
        title.style.transform = on ? `translateY(${(Math.exp(-hit * 8) * Math.sin(hit * 30) * 12).toFixed(1)}px)` : ''; if (!t) return;
        const c1 = Math.cos(tilt), s1 = Math.sin(tilt), cy = Math.cos(yaw), sy = Math.sin(yaw), rising = 26 * Math.sin(clamp(t / .5) * Math.PI), flying = t > SLAM ? -78 * sm((t - SLAM) / (HIT - SLAM)) : 0;
        for (let j = 0, o = 0; j <= NY; j++) for (let i = 0; i <= NX; i++, o++) {
          const a = (i / NX - .5) * B.w * sc, b = (j / NY - .5) * B.h * sc, x = a * cy - b * sy, y = a * sy + b * cy, r = Math.hypot(a, b) / (B.w * .62 * sc); let D = rising + flying; if (on) { const h = Math.max(0, hit - r * .045); D = Math.min(11, 8 + (-78 - 8) * Math.exp(-h * 5.2) * Math.cos(h * 23)); } // the edges trail up, slap down on the pile, settle
          const Z = -D * z * r ** 1.7 + F1[o] * 4 * sm(t * 2) * (on ? sm(r * 2) : 1) + (on ? Math.max(0, 1 - r * 7) * -6 : 0); m.P[o * 3] = cx + x; m.P[o * 3 + 1] = y0 + y * c1 - Z * s1; m.P[o * 3 + 2] = y * s1 + Z * c1;
        }
        m.vp = [cx, y0]; m.bias = 700 * (1 - sm((t - .36) / .1)); st.draw(m);
      } };
  };

  window.GoldiChecks = async (sec, hold) => {
    await document.fonts.load("700 66px 'Visuelt Pro'"); await document.fonts.ready; const no = sec.querySelector('.hf.no'), yes = sec.querySelector('.hf.yes'), small = matchMedia('(max-width: 760px)'); const still = () => { sec.classList.remove('live'); sec.classList.add('plain'); sec.querySelectorAll('.checks-cv').forEach((c) => c.remove()); sec.querySelectorAll('.ck, .void').forEach((c) => { c.style.opacity = c.style.translate = c.style.rotate = c.style.scale = ''; }); return null; }; inkStamp(no.querySelector('.void')); // still: plain checks, VOID already on
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !window.GoldiPaper) return still();
    let L, R; try { L = crumpler(no); R = spiker(yes, small); } catch (err) { console.warn('checks: keeping the plain checks.', err.message); return still(); }
    const all = [L, R], group = (el, pin, scenes) => ({ el, pin, scenes, stick: 0, read: 0, want: 0, held: 0, since: 0 }), DESK = [group(hold, sec, all)], PHONE = [group(no.parentElement, no, [L]), group(yes.parentElement, yes, [R])], now = () => performance.now(), V = () => document.documentElement.clientHeight;
    let raf = 0, last = 0, lastY = scrollY, free = 0, size = '';
    const groups = () => small.matches ? PHONE : DESK;
    const fit = () => { const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav')); groups().forEach((g) => { g.stick = Math.min(Number.isFinite(bar) ? bar : 76, V() - g.pin.offsetHeight); g.read = V() * (small.matches ? .16 : .26); g.pin.style.setProperty('--stick', g.stick + 'px'); g.el.style.setProperty('--hold', Math.round(g.read + V() * .45) + 'px'); }); size = sec.clientWidth + 'x' + no.offsetHeight + 'x' + yes.offsetHeight; };
    const draw = () => all.forEach((s) => s.draw());

    /* the hold: the section is pinned for a while (position: sticky). `read` px in, the checks go, and until they've landed the page
       can't scroll further. The pin has room to spare past that point, so holding the scroll never makes anything on screen jump. */
    const stop = (e) => { if (e.deltaY > 0 && e.cancelable && !e.ctrlKey) e.preventDefault(); };
    const release = (g, seen) => {
      if (!g.held) return; clearTimeout(g.held); g.held = 0; removeEventListener('wheel', stop);
      if (seen) { scrollTo({ top: scrollY + V() * .27, behavior: 'instant' }); lastY = scrollY; } // use up most of the spare room (invisible while pinned), so the next scroll moves on
    };
    const grab = (g) => { release(g); g.held = setTimeout(() => release(g), 4500); addEventListener('wheel', stop, { passive: false }); };
    const track = () => {
      const y = scrollY, dy = y - lastY, v = V(); lastY = y;
      groups().forEach((g) => {
        const line = g.el.getBoundingClientRect().top + y - g.stick + g.read, r = g.pin.getBoundingClientRect();
        if (r.top < v * .45 && r.bottom > 0) g.since ||= now(); else g.since = 0;
        if (!g.want && y >= line) { g.want = 1; if (dy > 0 && dy < v * 1.2 && now() > free) grab(g); }
        else if (g.want && y < line - v * .1) { g.want = 0; release(g); }
        if (g.held && y > line + 1) { scrollTo({ top: line, behavior: 'instant' }); lastY = scrollY; }
        g.scenes.forEach((s) => { s.want = g.want; if (!g.held && (r.bottom < -40 || r.top > v + 40)) { if (s.t !== (s.want ? s.T : 0)) { s.t = s.want ? s.T : 0; s.draw(); } } });
      });
      if (!raf && all.some((s) => s.t !== (s.want ? s.T : 0))) { last = now(); raf = requestAnimationFrame(loop); }
    };
    const loop = (at) => {
      const dt = clamp((at - last) / 1000, 0, .04); last = at; let busy = false;
      groups().forEach((g) => { g.scenes.forEach((s, i) => {
        if (s.want && !s.t && (now() - g.since < 650 || (i && g.scenes[0].t < .5))) { busy = true; return; } // let people arrive first; then the crumple leads and the slam answers
        const t = clamp(s.t + (s.want ? dt : -dt * 2), 0, s.T); if (t !== s.t) { s.t = t; s.draw(); } if (s.t !== (s.want ? s.T : 0)) busy = true; // even if this frame took no time at all
      }); if (g.held && g.scenes.every((s) => s.t >= s.rest)) release(g, true); });
      raf = busy ? requestAnimationFrame(loop) : 0;
    };
    const letGo = (ms) => { free = now() + ms; [...DESK, ...PHONE].forEach(release); }; // links, the End key and keyboard focus go straight past
    document.addEventListener('click', (e) => { if (e.target.closest?.('a[href*="#"], [data-demo]')) letGo(2500); }, true); addEventListener('keydown', (e) => { if (e.key === 'End') letGo(1500); }); document.addEventListener('focusin', (e) => { if (!sec.contains(e.target)) letGo(600); });

    const build = () => all.forEach((s) => { s.build(); const t = s.t; s.t = s.warm; s.draw(); s.t = t; }); // draw one busy moment ahead of time, so nothing is uploaded for the first time mid-scene
    sec.classList.add('live'); fit(); try { build(); draw(); } catch (err) { console.warn('checks: keeping the plain checks.', err.message); return still(); }
    let dead = false; sec.querySelectorAll('.checks-cv').forEach((c) => c.addEventListener('webglcontextlost', () => { dead = true; letGo(1e9); still(); }));
    const tick = () => { if (!dead) track(); }; tick(); addEventListener('scroll', tick, { passive: true });
    let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (dead) return; const was = size; [...DESK, ...PHONE].forEach(release); fit(); if (size !== was) { build(); draw(); } lastY = scrollY; track(); }, 180); });
    return { sheets: all, groups, draw, show(a, b) { L.t = a; R.t = b; draw(); } }; // goldiChecks.show(1, .6) freezes any moment
  };
})();
