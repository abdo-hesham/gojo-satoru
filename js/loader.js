// Preloader: white dust gathers into Gojo's Infinity sign (∞) as the page loads.
// The sign draws itself along its path in step with the real load progress,
// then pulls in and bursts outward while the black curtain fades and the hero
// intro (dust sculpture -> ring) takes over.
//
// API (window.GojoLoader):
//   progress(p)      real load progress 0..1 (shown value never jumps ahead of it)
//   reach(p)         promise: resolves once the shown value reaches p
//   finish(onExit)   play the exit; onExit fires as the curtain starts to fade
//   skip()           remove at once (debug / no-JS paths)
// Debug: ?loader=0 skips it, ?loader=0.6 freezes it at 60%.
(() => {
  const el = document.getElementById('loader');
  if (!el) return;
  const cv = el.querySelector('canvas');
  const pctEl = document.getElementById('loaderPct');
  const ctx = cv.getContext('2d');
  const q = new URLSearchParams(location.search);
  const frozen = q.get('loader');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MIN_T = 2.1;                    // seconds: the sign never forms faster than this

  document.documentElement.classList.add('is-loading');
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  scrollTo(0, 0);

  let real = 0, shown = 0, t0 = performance.now(), last = t0, time = 0;
  let exitT = -1, onExit = null, raf = 0, gone = false, pending = false, holdT = 0;
  const waiters = [];

  // ---------- geometry ----------
  let vw = 1, vh = 1, dpr = 1, cx = 0, cy = 0, A = 100;
  const N = reduce ? 0 : Math.round(Math.min(3200, Math.max(1600, innerWidth * innerHeight / 520)));
  const P = new Array(N);
  const rnd = (() => { let s = 7331; return () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;

  // lemniscate of Bernoulli, unit size (x in -1..1)
  const lem = (t) => { const s = Math.sin(t), c = Math.cos(t), d = 1 + s * s; return [c / d, s * c / d]; };

  for (let i = 0; i < N; i++) {
    const t = rnd() * Math.PI * 2;
    const [x, y] = lem(t);
    const [x2, y2] = lem(t + 0.001);
    let nx = -(y2 - y), ny = x2 - x; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
    const thick = 0.022 + 0.07 * Math.abs(Math.cos(t)) ** 1.5;   // brush stroke: thin at the crossing
    const off = gauss() * thick;
    const core = Math.abs(Math.cos(t)) < 0.2;                     // around the crossing
    // the stroke draws itself: start at the right tip, run the whole figure
    // (all grains leave by 85%, so the sign is whole when the counter reaches 100%)
    const th = 0.03 + 0.72 * (((t + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)) + 0.1 * rnd();
    const ang = rnd() * Math.PI * 2, rad = 0.35 + 0.65 * Math.sqrt(rnd());
    P[i] = {
      ux: x + nx * off, uy: y + ny * off,           // target, unit space
      hx: Math.cos(ang) * rad, hy: Math.sin(ang) * rad, // floating home, unit of screen radius
      th, u: 0, on: false, fx: 0, fy: 0, x: 0, y: 0,
      sp: 0.7 + 0.9 * rnd(), side: rnd() < 0.5 ? -1 : 1,
      ph: rnd() * 6.283, size: 0.7 + rnd() * 0.9 + (rnd() < 0.05 ? 0.8 : 0),
      blue: core ? rnd() < 0.55 : rnd() < 0.03,
      a: 0.55 + 0.45 * rnd(), burst: 0.6 + rnd() * 1.4,
    };
  }

  // soft dot sprites (white + Six Eyes blue)
  const sprite = (rgb) => {
    const s = document.createElement('canvas'); s.width = s.height = 16;
    const g = s.getContext('2d'), gr = g.createRadialGradient(8, 8, 0, 8, 8, 8);
    gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(0.45, `rgba(${rgb},.85)`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, 16, 16); return s;
  };
  const DOT = sprite('255,255,255'), DOT_B = sprite('150,225,255');

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    vw = innerWidth; vh = innerHeight;
    cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
    cx = vw / 2; cy = vh * 0.46;
    A = Math.min(vw * 0.17, vh * 0.2, 230);          // half-width of the sign
    if (pctEl) pctEl.style.top = `${cy + A * 0.5 + 34}px`;
  }
  resize();
  addEventListener('resize', resize);

  const clamp = (v) => Math.max(0, Math.min(1, v));
  const ease = (x) => x * x * (3 - 2 * x);

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
    // shown value: follows real progress, capped by the minimum duration
    const cap = (now - t0) / 1000 / MIN_T;
    const goal = frozen !== null ? clamp(+frozen) : Math.min(real, cap);
    shown += (goal - shown) * (1 - Math.exp(-dt * 5));
    if (goal - shown < 0.004) shown = goal;
    for (let i = waiters.length - 1; i >= 0; i--) if (shown >= waiters[i].p - 1e-6) { waiters[i].r(); waiters.splice(i, 1); }
    if (pctEl) pctEl.textContent = `${Math.round(shown * 100)}%`;

    // exit only once the sign is whole: every grain landed, then a short hold
    if (pending && exitT < 0 && shown >= 1) {
      let landed = true;
      for (let i = 0; i < N && landed; i++) if (P[i].u < 0.98) landed = false;
      holdT += dt;
      if ((landed && holdT > 0.2) || holdT > 2) { pending = false; startExit(); }
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    const R = Math.hypot(vw, vh) * 0.5;

    // exit: short pull inwards, then everything blows out past the edges
    let sc = 1, fade = 1, te = 0;
    if (exitT >= 0) {
      exitT += dt; te = exitT;
      sc = te < 0.24 ? 1 - 0.16 * ease(te / 0.24) : 0.84 + ((te - 0.24) ** 1.7) * 7;
      fade = 1 - clamp((te - 0.3) / 0.75);
    }

    // Six Eyes glow in the crossing once the sign is nearly whole
    const glowA = clamp((shown - 0.82) / 0.18) * fade * (0.55 + 0.1 * Math.sin(time * 3));
    if (glowA > 0.01) {
      const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, A * 0.55);
      gr.addColorStop(0, `rgba(140,220,255,${0.35 * glowA})`); gr.addColorStop(1, 'rgba(140,220,255,0)');
      ctx.fillStyle = gr; ctx.fillRect(cx - A, cy - A, A * 2, A * 2);
    }

    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < N; i++) {
      const p = P[i];
      // floating dust position (slow drift)
      const fxp = cx + (p.hx + Math.sin(time * 0.15 * p.sp + p.ph) * 0.05) * R;
      const fyp = cy + (p.hy + Math.cos(time * 0.12 * p.sp + p.ph * 1.3) * 0.05) * R;
      if (!p.on && shown >= p.th) { p.on = true; p.fx = p.x || fxp; p.fy = p.y || fyp; }
      let x, y, a;
      if (p.on) {
        p.u = Math.min(1, p.u + dt * p.sp * 2.1);
        const k = ease(p.u);
        const tx = cx + p.ux * A + Math.sin(time * 2.1 + p.ph) * 0.5;
        const ty = cy + p.uy * A + Math.cos(time * 1.7 + p.ph) * 0.5;
        // curved flight: sideways bow that dies out on arrival
        const dx = tx - p.fx, dy = ty - p.fy, bow = Math.sin(Math.PI * k) * 0.22 * p.side;
        x = p.fx + dx * k - dy * bow;
        y = p.fy + dy * k + dx * bow;
        a = p.a * (0.25 + 0.75 * k);
      } else {
        x = fxp; y = fyp; a = 0.1 + 0.18 * p.a * (0.5 + 0.5 * Math.sin(time * 1.3 + p.ph));
      }
      if (exitT >= 0) {
        const s = sc + (sc > 1 ? (sc - 1) * (p.burst - 1) : 0);
        x = cx + (x - cx) * s; y = cy + (y - cy) * s;
        a *= fade;
      }
      p.x = x; p.y = y;
      if (a < 0.01) continue;
      const sz = p.size * 2.4;
      ctx.globalAlpha = a;
      ctx.drawImage(p.blue ? DOT_B : DOT, x - sz / 2, y - sz / 2, sz, sz);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (exitT >= 1.25) return remove();
    raf = requestAnimationFrame(frame);
  }

  function remove() {
    if (gone) return; gone = true;
    cancelAnimationFrame(raf);
    el.remove();
    document.documentElement.classList.remove('is-loading');
    removeEventListener('resize', resize);
  }

  function startExit() {
    exitT = 0;
    setTimeout(() => { el.classList.add('out'); onExit && onExit(); }, reduce ? 0 : 260);
    if (reduce) setTimeout(remove, 700);
  }

  const api = {
    progress(p) { real = Math.max(real, clamp(p)); },
    reach(p) { return shown >= p || gone ? Promise.resolve() : new Promise((r) => waiters.push({ p, r })); },
    finish(cb) {
      onExit = cb;
      api.progress(1);
      if (frozen === null) pending = true;   // frozen: stay on screen for inspection
    },
    skip() { remove(); },
  };
  window.GojoLoader = api;

  if (frozen === '0') { api.skip(); return; }
  raf = requestAnimationFrame(frame);
})();
