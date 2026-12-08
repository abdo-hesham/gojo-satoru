// Scroll-driven zoom-out hero.
// World = reference frame (1672 x 941). Every layer has a final rect in world
// coords; at scroll 0 each layer is scaled up around Gojo's eyes by its own
// factor (bigger = closer to camera), all converging to 1 at the end.
(() => {
  const W = 1672, H = 941;

  // final placement in world coords (measured against reference-final.webp)
  const GS = 0.07025;                        // gojo.webp (1020x3970, 2x AI upscale) scale
  const GOJO = { x: 845 - 444 * GS, y: 67 - 8 * GS, w: 1020 * GS, h: 3970 * GS };
  const EYES = { x: GOJO.x + 420 * GS, y: GOJO.y + 1004 * GS }; // midpoint of the eyes
  const EYE_GAP = 112 * GS;                   // distance between the eyes
  const SKY_TRIM = 34;                        // dark top rows of sky.webp, kept off-screen while zoomed
  const SS = 0.548;                           // sukuna.webp (1586x992) scale
  const SUK = { x: 408, y: H - 992 * SS, w: 1586 * SS, h: 992 * SS };
  const FULL = { x: 0, y: 0, w: W, h: H };

  const $ = (id) => document.getElementById(id);
  const stage = $('stage'), track = $('track');
  const sky = $('sky'), suk = $('sukuna'), gojo = $('gojo');
  const title = $('title'), titleOut = $('titleOutline'), ui = $('ui');
  const gl = $('gojoGL'), titleGL = $('titleGL'), hookGL = $('hookGL');
  const hook = $('hook');
  // split the headline lines into letters for the staggered reveal
  hook.querySelectorAll('[data-split]').forEach((el) => {
    const text = el.textContent.trim();
    el.textContent = '';
    const n = text.length;
    let i = 0;
    text.split(' ').forEach((word, w) => {
      if (w) { el.appendChild(document.createTextNode(' ')); i++; }
      const wd = document.createElement('span');
      wd.className = 'wd';                         // keeps a word together when the line wraps
      [...word].forEach((c) => {
        const sp = document.createElement('span');
        sp.className = 'ch'; sp.textContent = c;
        sp.style.setProperty('--c', Math.abs(i - (n - 1) / 2).toFixed(1)); // distance from the middle: the reveal spreads outward
        sp.style.setProperty('--i', i++); sp.style.setProperty('--n', n);
        wd.appendChild(sp);
      });
      el.appendChild(wd);
    });
  });
  let hookOn = false, hookOff = 0;
  let hookAt = 0;
  function setHook(on) {
    hookOn = on;
    if (on) hookAt = performance.now();
    clearTimeout(hookOff);
    if (on) {
      hook.classList.toggle('gl', !!hookD);
      hook.classList.remove('play'); stage.classList.remove('hook-play');
      void hook.offsetWidth;                       // restart the choreography
      hook.classList.add('on', 'play'); stage.classList.add('hook-play');
    } else {
      hook.classList.remove('on'); stage.classList.remove('hook-play');
      hookOff = setTimeout(() => hook.classList.remove('play'), 460);
    }
  }
  let dissolve = null, gojoXf = { x: 0, y: 0, scale: 1 }, gate = 1, eyes = { x: 0, y: 0 };
  let introT = -1, introStart = 0; // seconds since the materialize intro started, -1 = no intro
  // create the GL contexts now, while the page is still black: it costs ~100 ms of main
  // thread that would otherwise land mid-loader (createDissolve reuses them, same attributes)
  // and start the shader compiles, which the driver finishes in the background
  if (window.warmDissolve) [gl, titleGL, hookGL].forEach((c) => c && window.warmDissolve(c));
  const forcedIntro = new URLSearchParams(location.search).get('intro'); // ?intro=2 freezes the intro (debug)
  let titleD = null, titleTex = null, titleKey = '', titleXf = { x: 0, y: 0, scale: 1 }, titleOpacity = 1;
  const TITLE_PAD = 48; // room for the glow around the letters (CSS px)

  // Title as an image so it can crumble like Gojo: same font, size and glow as the <h1>.
  function buildTitleTexture() {
    const fs = parseFloat(getComputedStyle(title).fontSize);
    const w = title.offsetWidth, h = title.offsetHeight;
    const S = Math.min(2, 4096 / (w + 2 * TITLE_PAD));
    const cv = document.createElement('canvas');
    cv.width = Math.ceil((w + 2 * TITLE_PAD) * S);
    cv.height = Math.ceil((h + 2 * TITLE_PAD) * S);
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.font = `700 ${fs * S}px "Cormorant Garamond"`;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    if ('letterSpacing' in c) c.letterSpacing = `${0.02 * fs * S}px`;
    const text = title.textContent.replace(/\s+/g, ' ').trim();
    const m = c.measureText(text);
    const x = cv.width / 2;
    const y = (TITLE_PAD + h / 2) * S + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    c.fillStyle = '#fff';
    c.shadowColor = 'rgba(255,255,255,.35)'; c.shadowBlur = 34 * S; c.fillText(text, x, y);
    c.shadowColor = 'rgba(255,255,255,.5)'; c.shadowBlur = 4 * S; c.fillText(text, x, y);
    return { canvas: cv, S, w, h };
  }
  function syncTitleLayer() {
    if (!titleD) return;
    titleGL.style.display = portrait ? 'none' : 'block';   // phones keep the stacked DOM title
    title.style.visibility = portrait ? 'visible' : 'hidden';
    if (portrait) return;
    const key = `${title.style.fontSize}|${title.offsetWidth}|${title.offsetHeight}`;
    if (key === titleKey) return;
    titleKey = key;
    titleTex = buildTitleTexture();
    titleD.setSource(titleTex.canvas);
  }

  // ---------- hook card: the two lines condense out of dust, VS first ----------
  // Every letter is drawn where its DOM span sits (same font, spacing, wrap), so
  // the particles land exactly on the layout. A ring of light spreads from VS.
  const hookTitle = hook.querySelector('.hook-title');
  const HOOK_GRAINS = 80000, HOOK_PAD = 40;
  let hookD = null, hookXf = { x: 0, y: 0, scale: 1 }, hookBox = null, hookKey = '', hookBuilding = false, heroBuilt = false;
  const hookKeyNow = () => `${innerWidth}|${innerHeight}|${hookTitle.offsetWidth}|${hookTitle.offsetHeight}`;
  function buildHookTexture() {
    const tr = hookTitle.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    const S = Math.min(2, 4096 / (tr.width + 2 * HOOK_PAD), 4096 / (tr.height + 2 * HOOK_PAD));
    const cv = document.createElement('canvas');
    cv.width = Math.ceil((tr.width + 2 * HOOK_PAD) * S);
    cv.height = Math.ceil((tr.height + 2 * HOOK_PAD) * S);
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.textBaseline = 'alphabetic';
    const draw = (el, color, glow) => {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el), fs = parseFloat(cs.fontSize);
      const text = el.textContent.toUpperCase();
      c.font = `700 ${fs * S}px "Cormorant Garamond"`;
      if ('letterSpacing' in c) c.letterSpacing = `${(parseFloat(cs.letterSpacing) || 0) * S}px`;
      const m = c.measureText(text);
      const x = (r.left - tr.left + HOOK_PAD) * S;     // letter-spacing trails the glyph, so align left
      const y = (r.top - tr.top + HOOK_PAD) * S + (r.height * S + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      c.fillStyle = color;
      c.shadowColor = glow; c.shadowBlur = 26 * S; c.fillText(text, x, y);
      c.shadowBlur = 3 * S; c.fillText(text, x, y);
    };
    hookTitle.querySelectorAll('.ch').forEach((ch) => draw(ch, '#fff', 'rgba(255,255,255,.35)'));
    const vs = hookTitle.querySelector('.vs em');
    draw(vs, '#e8392f', 'rgba(232,57,47,.65)');
    const vr = vs.getBoundingClientRect();
    const cx = vr.left - sr.left + vr.width / 2, cy = vr.top - sr.top + vr.height / 2;
    const L = tr.left - sr.left, T = tr.top - sr.top;
    const band = Math.max(70, tr.height * 0.18);
    hookBox = { cx, cy, band, maxR: Math.hypot(Math.max(cx - L, L + tr.width - cx), Math.max(cy - T, T + tr.height - cy)) + band * 1.6 };
    hookXf = { x: L - HOOK_PAD, y: T - HOOK_PAD, scale: 1 / S };
    hookKey = hookKeyNow();
    return cv;
  }
  // built after the intro (or as soon as the scroll heads for the card), off the loader's path
  async function ensureHook() {
    if (hookD || hookBuilding || !hookGL || !window.createDissolve) return;
    hookBuilding = true;
    if (document.fonts) await document.fonts.ready;
    const tex = buildHookTexture();
    const prep = window.prepareDissolve ? window.prepareDissolve(tex, HOOK_GRAINS) : null;
    try { hookD = await window.createDissolve(hookGL, tex, { count: HOOK_GRAINS, prep, tolerancePx: 12, brushPx: 60 }); }
    catch (err) { console.warn(err); hookD = null; }
    if (!hookD) { hookGL.remove(); return; }
    if (hookKey !== hookKeyNow()) hookD.setSource(buildHookTexture());
    if (hookOn && forced !== null) setHook(true);             // debug views: replay the card in dust
  }

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => t * t * (3 - 2 * t);

  let vw, vh, portrait, mapFig, mapSky, Z0, Fs, Fe, titleH;
  // map: { k, ox, oy } world -> screen
  const toScreen = (m, r) => ({ x: m.ox + r.x * m.k, y: m.oy + r.y * m.k, w: r.w * m.k, h: r.h * m.k });

  function layout() {
    vw = stage.clientWidth;
    vh = stage.clientHeight;
    portrait = vw / vh < 1.2;
    const kc = Math.max(vw / W, vh / H);

    if (!portrait) {
      const extra = Math.max(0, H * kc - vh);
      mapSky = mapFig = { k: kc, ox: (vw - W * kc) / 2, oy: -extra * 0.35 };
    } else {
      // phones: keep the whole duel readable, Gojo near the top under the light
      const kf = Math.min(kc, vw / 620);
      mapFig = { k: kf, ox: vw / 2 - EYES.x * kf, oy: vh * 0.07 - GOJO.y * kf };
      mapSky = { k: kc, ox: vw / 2 - 836 * kc, oy: 0 };
    }
    stage.classList.toggle('is-portrait', portrait);

    // final rects in screen px
    for (const [el, map, r] of [[sky, mapSky, FULL], [suk, mapFig, SUK], [gojo, mapFig, GOJO]]) {
      const s = toScreen(map, r);
      el.style.width = s.w + 'px';
      el.style.height = s.h + 'px';
      el._r = s;
    }

    // start: Gojo's head (~230px of source) fills ~30% of the height
    const sStart = Math.min(vh * 0.30 / 460, vw * 0.5 / 420);
    const zg = Math.max(1.5, sStart / (GS * mapFig.k));
    Z0 = { gojo: zg, suk: 1 + (zg - 1) * 0.22, sky: 1 + (zg - 1) * 0.08 };

    Fe = { x: mapFig.ox + EYES.x * mapFig.k, y: mapFig.oy + EYES.y * mapFig.k };
    Fs = { x: vw / 2, y: vh * (portrait ? 0.36 : 0.34) };

    // title: fit to ~94% width, centred around the mouth line (stacked on phones)
    title.style.fontSize = '100px';
    const fit = (vw * (portrait ? 0.96 : 0.94)) / title.scrollWidth;
    title.style.fontSize = titleOut.style.fontSize = 100 * fit + 'px';
    titleH = title.offsetHeight;
    const titleTop = vh * (portrait ? 0.57 : 0.445) - titleH / 2;
    title.dataset.top = titleTop;
    syncTitleLayer();

    rendered = -1;
  }

  function place(el, Z, F, dy = 0, cover = false, trimTop = 0) {
    const r = el._r;
    let x = F.x + (r.x - Fe.x) * Z;
    let y = F.y + (r.y - Fe.y) * Z + dy;
    if (cover) { // never let the backdrop slide off an edge
      x = clamp(x, vw - r.w * Z, 0);
      y = clamp(y, vh - r.h * Z, -trimTop);
    }
    el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${Z})`;
    return { x, y };
  }

  function render(p) {
    const e = ease(clamp(p / 0.58));          // zoom finishes at 58% of the track (the rest holds the last frame)
    const F = { x: lerp(Fs.x, Fe.x, e), y: lerp(Fs.y, Fe.y, e) };
    eyes = F;
    window.GojoEye = F;                       // where his eyes are on screen: the portal to the story opens there (cover.js)
    const z = (z0) => Math.pow(z0, 1 - e);

    place(sky, z(Z0.sky), F, 0, true, SKY_TRIM * mapSky.k * z(Z0.sky) * (1 - e));
    sky.style.filter = `brightness(${lerp(0.5, portrait ? 0.95 : 0.9, e)}) contrast(1.05)`;

    const sz = z(Z0.suk);
    place(suk, sz, F, vh * 0.3 * (1 - e) * (1 - e));
    suk.style.opacity = clamp((e - 0.04) / 0.25);

    const gz = z(Z0.gojo);
    const gp = place(gojo, gz, F);
    gojoXf = { x: gp.x, y: gp.y, scale: (gojo._r.w * gz) / gojo.naturalWidth };
    gate = 1 - clamp(e / 0.1);                 // hover dissolve only on the opening frame


    // title shrinks back and fades as the camera pulls out
    const tt = clamp(e / 0.32);
    const tTop = +title.dataset.top - vh * 0.12 * tt, tSc = 1 - 0.3 * tt;
    title.style.opacity = titleOut.style.opacity = 1 - tt;
    title.style.transform = titleOut.style.transform = `translate3d(-50%, ${tTop}px, 0) scale(${tSc})`;
    titleOpacity = 1 - tt;
    if (titleTex) {
      const cy = tTop + titleTex.h / 2;
      titleXf = {
        x: vw / 2 - (titleTex.w / 2 + TITLE_PAD) * tSc,
        y: cy - (titleTex.h / 2 + TITLE_PAD) * tSc,
        scale: tSc / titleTex.S,
      };
    }

    ui.style.opacity = 1 - clamp(e / 0.16);
    ui.style.visibility = e > 0.17 ? 'hidden' : 'visible';

    // fight hook: a timed title card fires once Sukuna has fully risen
    // (hysteresis so it doesn't flicker at the threshold)
    if (heroBuilt && p > 0.3) ensureHook();
    if (!hookOn && p >= 0.6) setHook(true);
    else if (hookOn && p < 0.575) setHook(false);
    // the last frame holds while the card plays; then the story slides up over it (cover.js)

  }

  // smoothed scroll progress
  let target = 0, cur = 0, rendered = -1;
  const forced = new URLSearchParams(location.search).get('p'); // ?p=0.5 freezes progress (preview/debug)
  // Scroll gate: the hero must finish before the next section can arrive.
  // The visuals trail the scroll (smoothing), so a fast scroll could leave the
  // pinned hero mid-zoom. Until the zoom has landed and the title card has
  // played, the page is held before the story starts to slide in.
  const CARD_S = 3.6;                                   // title card length
  const gateOff = /[?&](p|intro|loader|hp|mg|st|ho|fi)=/.test(location.search); // debug views
  // once the card has played (or the menu jumps past the hero) the gate stays open
  let gateOpen = false;
  window.GojoGate = { release() { gateOpen = true; } };
  const heroDone = () => gateOpen || (gateOpen = hookOn && (performance.now() - hookAt) / 1000 >= CARD_S);
  const heroLen = () => track.offsetHeight - 2 * vh;        // the last screen is the story sliding over
  const gateY = () => track.offsetTop + 0.86 * heroLen();
  const holdGate = () => {
    if (gateOff || heroDone()) return;
    const g = gateY();
    if (window.scrollY > g + 1) window.scrollTo(0, g);
  };
  const readScroll = () => {
    if (forced !== null) { target = clamp(+forced); return; }
    holdGate();
    const max = heroLen();
    target = clamp((window.scrollY - track.offsetTop) / max);
  };
  let lastT = 0;
  function tick(t = 0) {
    const dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0.016);
    lastT = t;
    holdGate();
    cur += (target - cur) * 0.08;
    if (Math.abs(target - cur) < 0.0002) cur = target;
    if (cur !== rendered) { render(cur); rendered = cur; }
    // intro: white dust sculpture, then a ring from Gojo's eyes materializes him and the title
    let reveal = null;
    if (introT >= 0) {
      if (!introStart) introStart = t;
      introT = forcedIntro !== null ? +forcedIntro : (t - introStart) / 1000; // wall clock, not frame count
      const HOLD = 0.25, SWEEP = 2.8, band = Math.max(120, vh * 0.16);
      const maxR = Math.hypot(Math.max(eyes.x, vw - eyes.x), Math.max(eyes.y, vh - eyes.y)) + band * 1.5;
      const w = clamp((introT - HOLD) / SWEEP);
      const r = maxR * (0.5 - 0.5 * Math.cos(Math.PI * w)) ** 0.85; // even sweep, soft start and stop
      reveal = { x: eyes.x, y: eyes.y, r, band, dustIn: clamp(introT / 0.3) };
      if (w >= 1) introT = -1;
    }
    const hoverGate = reveal ? 0 : gate;
    let overGojo = false;
    if (dissolve) {
      overGojo = dissolve.frame(dt, gojoXf, hoverGate, { reveal });
    }
    // title sits behind Gojo: he blocks it wherever the pointer is on him
    if (titleD && titleTex && !portrait) {
      titleD.frame(dt, titleXf, titleOpacity > 0.3 ? hoverGate : 0, { blocked: overGojo, opacity: titleOpacity, reveal });
    }
    // hook card: dust condenses, then a ring from VS makes the letters solid
    if (hookD && hookBox && hook.classList.contains('gl') && hook.classList.contains('play')) {
      const ht = (performance.now() - hookAt) / 1000;
      const w = clamp((ht - 0.3) / 1.6);
      const rv = w < 1 ? {
        x: hookBox.cx, y: hookBox.cy, band: hookBox.band, dustIn: clamp(ht / 0.45),
        r: hookBox.maxR * (0.5 - 0.5 * Math.cos(Math.PI * w)) ** 0.85,
      } : null;
      hookD.frame(dt, hookXf, rv ? 0 : 1, { reveal: rv });
    }
    requestAnimationFrame(tick);
  }


  window.addEventListener('scroll', readScroll, { passive: true });
  window.addEventListener('resize', () => {
    layout(); readScroll();
    dissolve && dissolve.resize();
    titleD && titleD.resize();
    if (hookD) { hookD.resize(); if (hookKeyNow() !== hookKey) hookD.setSource(buildHookTexture()); }
  });

  // preloader: images + fonts fill 75%, sampling the dust in a worker the next 20%,
  // the short WebGL build the last 5%. The heavy sampling runs off the main thread,
  // so the loader never freezes.
  let loader = window.GojoLoader || null;
  if (loader && (forcedIntro !== null || forced !== null)) { loader.skip(); loader = null; } // debug views
  const imgs = [sky, suk, gojo];
  let loaded = 0;
  const bump = () => loader && loader.progress((0.75 * ++loaded) / (imgs.length + 1));
  const TITLE_GRAINS = 90000;
  let titleCanvas = null, titleBuilt = null;
  Promise.all(imgs.map((i) => (i.complete ? (bump(), 0) : new Promise((r) => (i.onload = i.onerror = () => { bump(); r(); })))))
    .then(() => (document.fonts ? document.fonts.ready : 0))
    .then(async () => {
      bump();
      layout();
      titleBuilt = buildTitleTexture(); titleCanvas = titleBuilt.canvas;
      // sampling (worker) and shader compiles (driver) run at the same time for both layers
      const prepare = window.prepareDissolve || (async () => null);
      let done = 0;
      const step = (v) => { loader && loader.progress(0.75 + 0.2 * (++done / 2)); return v; };
      const make = window.createDissolve || (async () => null);
      const gojoP = make(gl, gojo, { tolerancePx: 10, prep: prepare(gojo).then(step) }).catch((err) => (console.warn(err), null));
      const titleP = make(titleGL, titleCanvas, { count: TITLE_GRAINS, prep: prepare(titleCanvas, TITLE_GRAINS).then(step) }).catch((err) => (console.warn(err), null));
      [dissolve, titleD] = await Promise.all([gojoP, titleP]);
      // WebGL takes over drawing Gojo so his surface can crumble under the pointer
      layout();
      if (dissolve) gojo.style.visibility = 'hidden'; else { gl.remove(); titleD = null; }
      if (!titleD) titleGL.remove();
      else { titleTex = titleBuilt; titleKey = `${title.style.fontSize}|${title.offsetWidth}|${title.offsetHeight}`; } // already sampled: skip the rebuild
      heroBuilt = true;
      layout(); readScroll(); cur = target; tick();
      setTimeout(ensureHook, forced !== null ? 0 : 3400);   // after the intro has played
      // the dust sculpture forms behind the fading curtain
      const startIntro = () => { if (dissolve) introT = 0; };
      if (loader) loader.finish(startIntro); else startIntro();
    });
})();
