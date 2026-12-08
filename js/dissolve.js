// Particle layers for flat cutouts (2D adaptation of the "hover-particle-dissolve"
// recipe) used for Gojo and the title.
//
// Two effects share one set of grains:
// 1. Intro "materialize": the layer starts as a white dust sculpture. A glowing
//    ring grows from a screen point (Gojo's eyes) and turns dust into the solid
//    image as it passes, spraying a little dust off its front.
// 2. Hover dissolve: the pointer brushes the solid back into grains that
//    return exactly home when it leaves.
//
// - The intact source alpha is the picking surface (hits count on opaque pixels
//   even where the solid has crumbled away).
// - Grains: half uniform over the opaque area (2D version of area-weighted
//   sampling), half weighted by line/edge strength so the dust keeps the drawing.
// - Solid pass and grain pass evaluate the same functions at the REST position.
// - Every offset is multiplied by exposure/front strength -> exact return home.
//
// const prep = await prepareDissolve(source, count)   // optional: samples in a worker
// const d = await createDissolve(canvas, source, { count, brushPx, grainPx, prep })   // prep may be a promise
// d.frame(dt, { x, y, scale }, gate, { blocked, opacity, reveal: { x, y, r, band, dustIn } })
//   -> true if the pointer is over the intact source. reveal = null means fully solid.
// Returns null when WebGL2 is missing or reduced motion is requested.
// Picking alpha + grain samples from RGBA pixels. Pure function: it also runs
// inside a worker (see prepareDissolve), so it must not touch anything outside.
function sampleGrains(data, IW, IH, N) {
  const n = IW * IH;
  const alpha = new Uint8Array(n);
  const val = new Uint8Array(n);             // luminance * alpha, for edge strength
  let count = 0;
  for (let i = 0; i < n; i++) {
    const a = data[i * 4 + 3]; alpha[i] = a;
    val[i] = ((data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11) * a) / 255;
    if (a > 140) count++;
  }
  const opaque = new Uint32Array(count);
  for (let i = 0, j = 0; i < n; i++) if (alpha[i] > 140) opaque[j++] = i;
  const edge = (i) => {
    const x = i % IW, y = (i / IW) | 0;
    if (x < 1 || y < 1 || x >= IW - 1 || y >= IH - 1) return 0;
    return Math.abs(val[i + 1] - val[i - 1]) + Math.abs(val[i + IW] - val[i - IW]);
  };
  let s = 1337; // mulberry32: stable seeds across reloads
  const rnd = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const grains = new Float32Array(N * 4);
  for (let i = 0; i < N && count; i++) {
    let idx = opaque[(rnd() * count) | 0];
    if (i & 1) { // every other grain prefers lines and edges of the drawing
      for (let tries = 0; tries < 24 && rnd() * 70 > edge(idx); tries++) idx = opaque[(rnd() * count) | 0];
    }
    grains[i * 4] = (idx % IW) + rnd();
    grains[i * 4 + 1] = ((idx / IW) | 0) + rnd();
    grains[i * 4 + 2] = rnd();
    grains[i * 4 + 3] = val[idx] / 255;
  }
  return { alpha, grains };
}

// Samples a source in a worker so the heavy part never freezes the page.
// Resolves with a prep object for createDissolve(..., { prep }), or null when
// workers / OffscreenCanvas are missing (createDissolve then samples itself).
let dissolveWorker = null, dissolveJobs = 0;
const dissolveWaiting = new Map();
window.prepareDissolve = async function prepareDissolve(source, N = 160000) {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || !window.createImageBitmap) return null;
  try {
    if (!dissolveWorker) {
      const code = `${sampleGrains.toString()}
        onmessage = async ({ data: { id, blob, px, w, h, N } }) => {
          let IW = w, IH = h;
          if (blob) {                                           // decode here, not on the page
            const bmp = await createImageBitmap(blob); IW = bmp.width; IH = bmp.height;
            const c = new OffscreenCanvas(IW, IH).getContext('2d', { willReadFrequently: true });
            c.drawImage(bmp, 0, 0); bmp.close();
            px = c.getImageData(0, 0, IW, IH).data;
          }
          const { alpha, grains } = sampleGrains(px, IW, IH, N);
          postMessage({ id, IW, IH, N, alpha, grains }, [alpha.buffer, grains.buffer]);
        };`;
      dissolveWorker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
      dissolveWorker.onmessage = ({ data }) => { const r = dissolveWaiting.get(data.id); dissolveWaiting.delete(data.id); r && r(data); };
    }
    // <img>: decode from the (cached) file bytes. createImageBitmap(blob) decodes off the main
    // thread, createImageBitmap(img) would decode on it. Canvases are copied as they are.
    const isImg = source instanceof HTMLImageElement;
    const blob = isImg ? await (await fetch(source.currentSrc || source.src)).blob() : null;
    const id = ++dissolveJobs;
    let job;
    if (isImg) job = { id, blob, N };
    else {                                    // canvas: one pixel read, handed over (no copy)
      const px = source.getContext('2d').getImageData(0, 0, source.width, source.height).data;
      job = { id, px, w: source.width, h: source.height, N };
    }
    const [prep, bitmap] = await Promise.all([
      new Promise((r) => { dissolveWaiting.set(id, r); dissolveWorker.postMessage(job, job.px ? [job.px.buffer] : []); }),
      isImg ? createImageBitmap(blob, { premultiplyAlpha: 'premultiply' }) : null,   // canvases upload as they are
    ]);
    prep.bitmap = bitmap;                     // decoded off-thread: cheap texture upload (images only)
    return prep;
  } catch (err) { console.warn('prepareDissolve:', err); return null; }
};

// ---------- GPU programs (shared by every layer) ----------
  const SHARED = `
    uniform vec2 uView; uniform vec2 uOrigin; uniform float uScale; uniform float uOpacity;
    uniform vec2 uBrush; uniform float uR; uniform float uExp; uniform float uNoise;
    uniform vec2 uWave; uniform float uReveal; uniform float uBand;
    vec4 toClip(vec2 screen){ vec2 c = screen / uView * 2. - 1.; return vec4(c.x, -c.y, 0, 1); }
    float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
    // hover: > 0 means exposed (rest position, noise in screen scale)
    float exposure(vec2 rest){
      vec2 q = rest * uNoise;
      float n = vnoise(q * 0.03) * 0.6 + vnoise(q * 0.09) * 0.4;
      // (1-uExp)*0.7 sinks everything below the erosion band as the brush
      // fades, so no stray holes or grains survive at rest
      return uExp - (length(rest - uBrush) / uR + (n - 0.5) * 0.5) - (1. - uExp) * 0.7;
    }
    // intro: 1 = still dust, 0 = materialized. Ring edge wobbles a little.
    // (noise is looked up at the rest position in a fixed scale, so zooming
    // never reshuffles the pattern)
    float dustAt(vec2 screen, vec2 rest){
      float d = length(screen - uWave) + (vnoise(rest * uNoise * 0.012) - 0.5) * uBand * 0.6;
      return smoothstep(uReveal - uBand, uReveal, d);
    }
    float frontAt(vec2 screen, vec2 rest){
      float d = length(screen - uWave) + (vnoise(rest * uNoise * 0.012) - 0.5) * uBand * 0.6;
      float x = (d - (uReveal - uBand * 0.5)) / (uBand * 0.16);
      return exp(-x * x);
    }`;

  const solidVS = `#version 300 es
    in vec2 aPos; uniform vec2 uImg; out vec2 vUv; out vec2 vScreen; ${SHARED}
    void main(){ vUv = aPos; vScreen = uOrigin + aPos * uImg * uScale; gl_Position = toClip(vScreen); }`;
  const solidFS = `#version 300 es
    precision highp float; in vec2 vUv; in vec2 vScreen; uniform sampler2D uTex; uniform vec2 uImg; out vec4 o; ${SHARED}
    void main(){
      vec4 src = texture(uTex, vUv) * uOpacity;
      float s = exposure(vUv * uImg);
      // hover: the surface wears away grain by grain over a wide soft band
      // (fine stipple fixed to the rest position, ~1.5 screen px cells)
      float t = smoothstep(-0.38, 0.02, s) * 1.08 - 0.04;
      float cell = hash(floor(vUv * uImg * uNoise / 1.5) + 17.);
      float keep = clamp((cell - t) * 10. + 0.5, 0., 1.) * (1. - dustAt(vScreen, vUv * uImg));
      vec4 c = src * keep;
      // glowing white ring where the figure materializes
      float f = frontAt(vScreen, vUv * uImg) * src.a;
      c = c * (1. - f) + vec4(f);
      if (c.a < 0.002) discard;
      o = c;
    }`;
  const grainVS = `#version 300 es
    in vec2 aRest; in float aSeed; in float aLum;
    uniform float uTime; uniform float uPt; uniform float uDpr; uniform float uDustIn;
    out float vA; ${SHARED}
    void main(){
      vec2 rs = aRest * uScale;
      vec2 scr = uOrigin + rs;
      float h1 = fract(aSeed * 91.7), h2 = fract(aSeed * 13.3), h3 = fract(aSeed * 7.1);
      bool hi = h3 > 0.94;

      float s = exposure(aRest);
      float aHover = smoothstep(-0.34, -0.02, s);   // grains appear where the surface thins
      float D = dustAt(scr, aRest) * uDustIn;
      float F = frontAt(scr, aRest);
      float a = max(aHover, max(D, F * 0.9));
      if (a < 0.002) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; vA = 0.; return; }

      // 65% stay close, 26% drift a little, 9% travel farther (screen px)
      float amp = aSeed < 0.65 ? 8. : (aSeed < 0.91 ? 28. : 90.);
      vec2 rn = aRest * uNoise;               // flow field phase in a fixed scale
      vec2 flow = vec2(sin(rn.y * 0.02 + uTime * 0.55 + h1 * 6.2832),
                       cos(rn.x * 0.02 - uTime * 0.45 + h2 * 6.2832));
      vec2 away = aRest - uBrush; away /= max(length(away), 1.);
      vec2 off = (away * 0.7 + flow * 0.75 + vec2(0., -0.4)) * amp * smoothstep(-0.2, 0.6, s);
      vec2 out_ = scr - uWave; out_ /= max(length(out_), 1.);
      off += (out_ * 0.8 + flow * 0.6 + vec2(0., -0.5)) * amp * 0.7 * F;   // spray off the ring
      off += flow * 0.7 * D;                                                // dust shimmer
      gl_Position = toClip(scr + off);
      gl_PointSize = uPt * uDpr * (0.7 + h2 * 0.6) * (hi ? 1.6 : 1.);

      // white dust; the sculpture keeps some of the drawing's light and shade
      float dustA = (0.28 + 0.62 * mix(1., aLum, 0.65)) * (hi ? 0.75 + 0.25 * sin(uTime * 3. + h1 * 40.) : 0.8);
      float hoverA = hi ? 1. : 0.55 + 0.35 * h1;
      vA = uOpacity * max(aHover * hoverA, max(D * dustA, F * 0.9));
    }`;
  const grainFS = `#version 300 es
    precision mediump float; in float vA; out vec4 o;
    void main(){ float r = length(gl_PointCoord - 0.5); float a = vA * smoothstep(0.5, 0.1, r); o = vec4(a, a, a, a); }`;


function startProgram(gl, vs, fs) {
  const p = gl.createProgram(), shaders = [];
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src); gl.compileShader(sh);
    gl.attachShader(p, sh); shaders.push(sh);
  }
  gl.linkProgram(p);
  return { p, shaders };
}
const GL_ATTRS = { alpha: true, premultipliedAlpha: true, antialias: false };
// Starts a layer's context and shader compiles early (page start). Compiles run in the
// driver (KHR_parallel_shader_compile), so they are done by the time the layer is built.
window.warmDissolve = function warmDissolve(canvas) {
  if (!canvas || canvas.__dz || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try {
    const gl = canvas.getContext('webgl2', GL_ATTRS);
    if (!gl) return;
    gl.getExtension('KHR_parallel_shader_compile');
    canvas.__dz = { a: startProgram(gl, solidVS, solidFS), b: startProgram(gl, grainVS, grainFS) };
  } catch (e) { /* createDissolve retries and reports */ }
};

// Async so each heavy step (context, shader compile, texture upload) gets its own
// frame: the page keeps animating while it builds.
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
window.createDissolve = async function createDissolve(canvas, source, opts = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const gl = canvas.getContext('webgl2', GL_ATTRS);
  if (!gl) return null;

  const N = opts.count || 160000;          // grains
  const BRUSH_PX = opts.brushPx || 90;     // brush radius on screen (CSS px)
  const GRAIN_PX = opts.grainPx || 1.4;    // grain size (CSS px)

  // compile + link without asking for the result, so the driver can work in parallel
  const par = gl.getExtension('KHR_parallel_shader_compile');
  function finishProgram({ p, shaders }) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = shaders.map((sh) => gl.getShaderInfoLog(sh)).join(' ') + gl.getProgramInfoLog(p);
      throw new Error(log);
    }
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }
  let solid, grain;
  try {
    const warm = canvas.__dz; canvas.__dz = null;
    const a = warm ? warm.a : startProgram(gl, solidVS, solidFS), b = warm ? warm.b : startProgram(gl, grainVS, grainFS);
    if (par) {                                           // wait for the driver without blocking
      for (let k = 0; k < 600 && !(gl.getProgramParameter(a.p, par.COMPLETION_STATUS_KHR) && gl.getProgramParameter(b.p, par.COMPLETION_STATUS_KHR)); k++) await nextFrame();
    } else await nextFrame();
    solid = finishProgram(a); grain = finishProgram(b);
  }
  catch (err) { console.warn('dissolve disabled:', err); return null; }
  await nextFrame();

  const solidVao = gl.createVertexArray();
  gl.bindVertexArray(solidVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  let loc = gl.getAttribLocation(solid.p, 'aPos');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const grainVao = gl.createVertexArray();
  gl.bindVertexArray(grainVao);
  const gbuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, gbuf);
  gl.bufferData(gl.ARRAY_BUFFER, N * 16, gl.STATIC_DRAW);
  for (const [name, size, off] of [['aRest', 2, 0], ['aSeed', 1, 8], ['aLum', 1, 12]]) {
    loc = gl.getAttribLocation(grain.p, name);
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 16, off);
  }
  gl.bindVertexArray(null);

  const tex = gl.createTexture();
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  // ---------- source: picking alpha + grain samples + texture ----------
  let IW = 1, IH = 1, alpha = new Uint8Array(1);
  function setSource(src, prep) {
    IW = src.naturalWidth || src.width; IH = src.naturalHeight || src.height;
    let grains;
    if (prep && prep.IW === IW && prep.IH === IH && prep.N === N) {
      ({ alpha, grains } = prep);                  // sampled off the main thread
    } else {
      let data;
      if (src.getContext) data = src.getContext('2d').getImageData(0, 0, IW, IH).data;
      else {
        const cv = document.createElement('canvas'); cv.width = IW; cv.height = IH;
        const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(src, 0, 0);
        data = cx.getImageData(0, 0, IW, IH).data;
      }
      ({ alpha, grains } = sampleGrains(data, IW, IH, N));
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gbuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, grains);

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);   // ignored for ImageBitmap (premultiplied at creation)
    const texSrc = prep && prep.bitmap && prep.bitmap.width === IW ? prep.bitmap : src;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texSrc);
    if (texSrc !== src) { texSrc.close(); prep.bitmap = null; }
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    exp = 0; brush = null; dirty = true;
  }

  // ---------- pointer + brush state ----------
  let pointer = null;              // CSS px relative to the canvas, or null
  let brush = null;                // eased brush in source px
  let exp = 0, time = 0, dirty = true;
  let noiseScale = 0;              // scale the patterns are built at; frozen while active
  let vw = 1, vh = 1, dpr = 1, lastKey = '';

  const release = () => { pointer = null; };
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;          // touch drags scroll the page
    const r = canvas.getBoundingClientRect();
    pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', release);
  addEventListener('pointercancel', release);
  addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => document.hidden && release());

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    vw = canvas.clientWidth; vh = canvas.clientHeight;
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    dirty = true;
  }

  // hit test against the INTACT source, re-run every frame so a still pointer
  // keeps working while the scroll zoom moves the layer underneath it
  // A small tolerance ring keeps the brush steady across thin gaps (between
  // letters, inside an O, between Gojo's fingers) so it doesn't flicker on/off.
  const RING = [[0, 0]];
  for (let i = 0; i < 8; i++) RING.push([Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);
  const TOL_PX = opts.tolerancePx ?? 24;
  function opaqueAt(x, y) {
    if (x < 0 || y < 0 || x >= IW || y >= IH) return false;
    return alpha[(y | 0) * IW + (x | 0)] > 120;
  }
  function hit(xf) {
    if (!pointer) return null;
    const ix = (pointer.x - xf.x) / xf.scale, iy = (pointer.y - xf.y) / xf.scale;
    const tol = TOL_PX / xf.scale;
    for (const [dx, dy] of RING) if (opaqueAt(ix + dx * tol, iy + dy * tol)) return { x: ix, y: iy };
    return null;
  }

  function frame(dt, xf, gate, o = {}) {
    const opacity = o.opacity ?? 1;
    const rv = o.reveal || null;
    const key = `${xf.x}|${xf.y}|${xf.scale}|${opacity}|${!!rv}`;
    const moved = key !== lastKey;
    lastKey = key;
    const h = gate > 0 ? hit(xf) : null;
    const k = (rate) => 1 - Math.exp(-rate * dt);
    if (h && !o.blocked) {
      if (!brush || exp < 0.02) brush = { ...h };   // fresh entry: no sweep from the old spot
      brush.x += (h.x - brush.x) * k(16);
      brush.y += (h.y - brush.y) * k(16);
      exp += (1 - exp) * k(7.5);
    } else {
      exp += (0 - exp) * k(3.5);
      if (exp < 0.002) exp = 0;
    }
    const active = exp > 0 || !!rv;
    // while idle the pattern follows the current zoom; once a brush or the intro
    // is running it stays frozen so scrolling doesn't make the dust boil
    if (!active || !noiseScale) noiseScale = xf.scale;
    if (active) time += dt;
    if (active || moved || dirty) draw(xf, gate, opacity, rv);
    dirty = active;                                  // one more frame after settling
    return !!h;
  }

  function draw(xf, gate, opacity, rv) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (opacity <= 0.001) return;
    const b = brush || { x: -1e6, y: -1e6 };
    const e = exp * gate;
    const wave = rv || { x: 0, y: 0, r: 1e7, band: 1, dustIn: 0 };
    const common = (u) => {
      gl.uniform2f(u.uView, vw, vh);
      gl.uniform2f(u.uOrigin, xf.x, xf.y);
      gl.uniform1f(u.uScale, xf.scale);
      gl.uniform1f(u.uOpacity, opacity);
      gl.uniform2f(u.uBrush, b.x, b.y);
      gl.uniform1f(u.uR, BRUSH_PX / xf.scale);
      gl.uniform1f(u.uExp, e);
      gl.uniform1f(u.uNoise, noiseScale || xf.scale);
      gl.uniform2f(u.uWave, wave.x, wave.y);
      gl.uniform1f(u.uReveal, wave.r);
      gl.uniform1f(u.uBand, wave.band);
    };

    gl.useProgram(solid.p);
    common(solid.u);
    gl.uniform2f(solid.u.uImg, IW, IH);
    gl.uniform1i(solid.u.uTex, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.bindVertexArray(solidVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (e > 0 || rv) {
      gl.useProgram(grain.p);
      common(grain.u);
      gl.uniform1f(grain.u.uTime, time);
      gl.uniform1f(grain.u.uPt, GRAIN_PX);
      gl.uniform1f(grain.u.uDpr, dpr);
      gl.uniform1f(grain.u.uDustIn, rv ? rv.dustIn : 0);
      gl.bindVertexArray(grainVao);
      gl.drawArrays(gl.POINTS, 0, N);
    }
    gl.bindVertexArray(null);
  }

  resize();
  const prep = await opts.prep;               // may still be sampling in the worker while shaders compile
  setSource(source, prep);
  await nextFrame();
  return {
    frame,
    resize,
    setSource,
    get exposure() { return exp; },
  };
};
