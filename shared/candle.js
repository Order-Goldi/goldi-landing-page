/* Goldi candle: lights a photo of a table as if the room were dark and someone carried a candle over it.
   The photo is drawn by WebGL. Each light warms what is near it, and the food's own bumps catch the light as it moves.
   GoldiCandle(section, { mirror, ambient }) looks for .g-table > img (the photo, crossorigin="anonymous") and lays a canvas
   behind the section's content. Returns { light(), ambient(), at(), ready }. If WebGL2 is missing or the photo can't be
   read, the section gets .plain and shows the dimmed photo instead. It only draws while on screen. */
(() => {
  const MAX = 8;
  const VS = `#version 300 es
  void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
  const FS = `#version 300 es
  precision highp float; uniform sampler2D t; uniform vec2 res; uniform float dpr, mir, amb, n; uniform vec2 edge; uniform vec4 tab; uniform vec4 L[${MAX}]; out vec4 o;
  vec2 at(vec2 p) { vec2 u = (p - tab.xy) / tab.zw; return vec2(mir > .5 ? 1. - u.x : u.x, u.y); }
  float hgt(vec2 p) { return dot(textureLod(t, at(p), 2.4).rgb, vec3(.3, .6, .1)); }
  void main() {
    vec2 p = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y) / dpr, u = at(p); vec3 c = texture(t, u).rgb;
    vec2 q0 = (p - tab.xy) / tab.zw; c *= smoothstep(0., edge.x, q0.x) * smoothstep(0., edge.y, 1. - q0.x) * smoothstep(0., .035, q0.y) * smoothstep(0., .035, 1. - q0.y); // the photo's edges sink into the dark
    vec3 N = normalize(vec3((hgt(p - vec2(2.2, 0.)) - hgt(p + vec2(2.2, 0.))) * 2.6, (hgt(p - vec2(0., 2.2)) - hgt(p + vec2(0., 2.2))) * 2.6, 1.));
    vec3 s = vec3(1., .8, .62) * amb; float g = 0.;
    for (int i = 0; i < ${MAX}; i++) {
      if (float(i) >= n) break; vec4 l = L[i]; if (l.w < .002) continue;
      vec2 d = (l.xy - p) / l.z; float q = length(d), f = 1. - smoothstep(.12, 1., q), tail = .042 * exp(-q * 1.2);
      vec3 dir = normalize(vec3(d, .62)); float dif = max(dot(N, dir), 0.) / dir.z;
      s += l.w * (f * mix(1., dif, .62) * mix(vec3(1.16, .8, .5), vec3(1.2, 1., .8), f) + tail * vec3(1., .52, .24));
      g += l.w * f * pow(max(dot(N, normalize(dir + vec3(0., 0., 1.))), 0.), 46.) * .16;
    }
    c = c * s * 1.25 + g * dot(c, vec3(.33)); c = c * (1. + c / 3.2) / (1. + c) * 1.3;
    float z = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    o = vec4(pow(c, vec3(1. / 2.2)) + (z - .5) / 160. + vec3(.030, .017, .008), 1.);
  }`;

  window.GoldiCandle = (sec, { mirror = false, ambient = .02, flicker = .05, edge = [.035, .035] } = {}) => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, tbl = sec.querySelector('.g-table'), img = tbl.querySelector('img'), cv = document.createElement('canvas');
    const gl = cv.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }), S = [], A = { v: 0, to: ambient }, pan = { x: 0, y: 0, tx: 0, ty: 0 }, R = [0, 0, 1, 1];
    let seen = false, raf = 0, tm = 0, last = 0, T = Math.random() * 50, U = null, dpr = 1, slow = 0, cap = 2;
    cv.className = 'candle'; cv.setAttribute('aria-hidden', 'true');
    const api = {
      onframe: null, ready: null,
      // x and y are % of the photo as shown, r is a share of its width, k is brightness, w is how briskly it moves
      light(o = {}) { const l = { x: 50, y: 50, r: .16, k: 0, w: 6, f: 1, vx: 0, vy: 0, seed: S.length * 7.3, ...o }; Object.assign(l, { tx: l.x, ty: l.y, tr: l.r, tk: l.k }); if (o.k) l.k = 0;
        l.to = (p) => { for (const [a, b] of [['x', 'tx'], ['y', 'ty'], ['r', 'tr'], ['k', 'tk']]) if (p[a] !== undefined) { l[b] = p[a]; if (reduce) l[a] = p[a]; } if (p.w) l.w = p.w; wake(); return l; }; S.push(l); wake(); return l; },
      ambient(v) { A.to = v; if (reduce) A.v = v; wake(); },
      pan(x, y) { pan.tx = x; pan.ty = y; wake(); },
      at(cx, cy) { const b = sec.getBoundingClientRect(); return [(cx - b.left - R[0] - pan.x) / R[2] * 100, (cy - b.top - R[1] - pan.y) / R[3] * 100]; },
      wake: () => wake(),
    };
    const size = () => {
      const b = sec.getBoundingClientRect(), r = tbl.getBoundingClientRect(); R.splice(0, 4, r.left - b.left, r.top - b.top, r.width, r.height);
      dpr = Math.min(cap, Math.max(1, devicePixelRatio || 1)); cv.width = Math.round(b.width * dpr); cv.height = Math.round(b.height * dpr); if (gl) gl.viewport(0, 0, cv.width, cv.height); wake();
    };
    const draw = () => {
      const px = new Float32Array(MAX * 4), c = (s, a) => Math.sin(T * 6.1 + s) * .5 + Math.sin(T * 11.7 + s * 2.1) * .32 + Math.sin(T * 23.3 + s * 3.7) * .18 * a;
      S.slice(0, MAX).forEach((l, i) => { const f = reduce ? 0 : flicker * l.f; px.set([R[0] + pan.x + (l.x / 100 + c(l.seed + 9, 0) * f * .025) * R[2], R[1] + pan.y + (l.y / 100 + c(l.seed + 4, 0) * f * .025) * R[3], l.r * R[2] * (1 + c(l.seed + 2, 0) * f * .3), Math.max(0, l.k * (1 + c(l.seed, 1) * f))], i * 4); });
      gl.uniform2f(U.res, cv.width, cv.height); gl.uniform1f(U.dpr, dpr); gl.uniform1f(U.mir, mirror ? 1 : 0); gl.uniform1f(U.amb, A.v); gl.uniform1f(U.n, S.length); gl.uniform2f(U.edge, ...edge); gl.uniform4f(U.tab, R[0] + pan.x, R[1] + pan.y, R[2], R[3]); gl.uniform4fv(U.L, px); gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (t) => {
      raf = 0; if (!seen || !U || document.hidden) return; const gap = t - last, dt = Math.min(.05, Math.max(.001, gap / 1000 || .016)); last = t; T += dt; let busy = false;
      for (const l of S) {
        for (const [a, v, to] of [['x', 'vx', 'tx'], ['y', 'vy', 'ty']]) { const h = dt / 2; for (let i = 0; i < 2; i++) { l[v] += ((l[to] - l[a]) * l.w * l.w - 2 * l.w * l[v]) * h; l[a] += l[v] * h; } if (Math.abs(l[to] - l[a]) > .02) busy = true; }
        l.r += (l.tr - l.r) * (1 - Math.exp(-dt * 4)); l.k += (l.tk - l.k) * (1 - Math.exp(-dt * 3.4)); if (Math.abs(l.tr - l.r) > .0005 || Math.abs(l.tk - l.k) > .003) busy = true;
      }
      A.v += (A.to - A.v) * (1 - Math.exp(-dt * 2.6)); pan.x += (pan.tx - pan.x) * (1 - Math.exp(-dt * 5)); pan.y += (pan.ty - pan.y) * (1 - Math.exp(-dt * 5)); if (Math.abs(A.to - A.v) > .001 || Math.abs(pan.tx - pan.x) + Math.abs(pan.ty - pan.y) > .05) busy = true;
      sec.style.setProperty('--mx', pan.x.toFixed(2) + 'px'); sec.style.setProperty('--my', pan.y.toFixed(2) + 'px'); draw(); if (api.onframe) api.onframe(S);
      if (busy) { if (gap > 26 && gap < 200 && ++slow > 40 && cap > 1) { cap = Math.max(1, cap - .5); slow = 0; size(); } raf = requestAnimationFrame(loop); } // struggling machine: draw fewer pixels
      else if (!reduce && flicker) { clearTimeout(tm); tm = setTimeout(() => { if (!raf) raf = requestAnimationFrame(loop); }, 26); } // only the flame is moving: half speed is plenty
    };
    const wake = () => { if (!raf && seen && U) { clearTimeout(tm); last = performance.now(); raf = requestAnimationFrame(loop); } };
    const plain = (why) => { console.warn('candle: showing the plain photo.', why); U = null; cv.remove(); sec.classList.remove('lit'); sec.classList.add('plain'); };
    api.ready = (async () => {
      if (!gl) return plain('no WebGL2'); const pr = gl.createProgram();
      for (const [k, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return plain(gl.getShaderInfoLog(s)); gl.attachShader(pr, s); }
      gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return plain(gl.getProgramInfoLog(pr)); gl.useProgram(pr);
      try {
        await img.decode(); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      } catch (e) { return plain(e.message); }
      U = Object.fromEntries(['res', 'dpr', 'mir', 'amb', 'n', 'edge', 'tab', 'L'].map((k) => [k, gl.getUniformLocation(pr, k)]));
      cv.addEventListener('webglcontextlost', () => plain('context lost')); sec.prepend(cv); sec.classList.add('lit'); size(); new ResizeObserver(size).observe(sec);
    })();
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }, { rootMargin: '60px' }).observe(sec); document.addEventListener('visibilitychange', wake);
    return api;
  };
})();
