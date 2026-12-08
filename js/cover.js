// Travel between sections, so the page plays as one shot:
//  - hero -> story: an eyes portal. The camera dives into Gojo's eyes while the story
//    opens out of them through a widening iris (blue rim), its art pulling back from
//    a close-up.
//  - story -> honored: the seal breaks. A jagged crack runs across the story, then
//    tears open top and bottom; the awakening is waiting behind it. The upper edge
//    burns Blue, the lower edge Red (the two orbs that follow), sparks fly off both.
//  - honored -> finale: Hollow Purple erases the screen. A purple sphere swells from
//    the point of the hit; inside it the finale is already there, a shockwave ring
//    runs ahead of it.
//  - for the seal and the purple the hole is cut in the OUTGOING screen, which is
//    already painted and pinned; the incoming screen waits underneath, pinned by CSS
//    (sticky with a -100vh margin) and painted the whole time. Revealing a screen
//    that only appears at the start of the transition shows unpainted tiles on big
//    high-DPI screens (dark squares, or the old screen flashing through).
//  - every other section slides up over the one before; the pinned stage underneath
//    sinks back (dims, shrinks, drifts up a little).
// Each section overlaps the one before by one screen; that screen is the transition.
(() => {
  const $ = (id) => document.getElementById(id);
  const pairs = [
    ['track', '#stage'], ['story', '.st-stage'], ['honored', '.ho-stage'], ['finale', '.fi-stage'],
  ].map(([id, sel]) => { const el = $(id); return el && { el, stage: el.querySelector(sel) }; }).filter((p) => p && p.stage);
  if (pairs.length < 2) return;
  const dims = pairs.map((p) => {
    const d = document.createElement('i');
    d.className = 'cover-dim'; d.setAttribute('aria-hidden', 'true');
    p.stage.appendChild(d);
    return d;
  });
  const hook = $('hook'), scene = $('scene');
  const rim = document.createElement('i');
  rim.className = 'portal-rim'; rim.setAttribute('aria-hidden', 'true');
  document.body.appendChild(rim);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (x) => x * x * (3 - 2 * x);
  const portal = pairs[0].el.id === 'track' && pairs[1].el.id === 'story';
  const sealI = pairs.findIndex((p) => p.el.id === 'honored');
  const seal = sealI > 0 ? makeSeal(pairs[sealI].stage.querySelector('.ho-inner')) : null;
  const eraseI = pairs.findIndex((p) => p.el.id === 'finale');
  const erase = eraseI > 0 && pairs[eraseI - 1].el.id === 'honored' ? makeErase(pairs[eraseI].stage.querySelector('.fi-bg')) : null;

  // where the eyes are on screen right now (the scene may be mid push-in)
  // layout viewport (innerHeight can lie: mobile URL bars, emulators); the overlap is
  // read from the CSS itself (margin-top: -100vh), so k hits 1 exactly when pinned
  const viewW = () => document.documentElement.clientWidth;
  const viewH = () => document.documentElement.clientHeight;
  const overlap = (el) => -parseFloat(getComputedStyle(el).marginTop) || viewH();
  function eyePoint() {
    const vw = viewW(), vh = viewH(), E = window.GojoEye || { x: vw / 2, y: vh * 0.2 };
    const s = parseFloat(getComputedStyle(scene).scale) || 1;
    return { x: vw * 0.5 + (E.x - vw * 0.5) * s, y: vh * 0.46 + (E.y - vh * 0.46) * s };
  }

  let queued = false;
  function update() {
    queued = false;
    const vw = viewW(), vh = viewH();
    // k[i] = how far section i+1 has come in over section i (0..1)
    const tops = pairs.map((p) => p.el.getBoundingClientRect().top);
    const k = pairs.map((p, i) => { const n = pairs[i + 1]; if (!n) return 0; const o = overlap(n.el); return clamp((o - tops[i + 1]) / o); });
    pairs.forEach((p, i) => {
      const st = p.stage.style;
      const kin = i > 0 ? k[i - 1] : 1;                 // this section's own entrance
      const kout = k[i];                                // being covered by the next
      // fully covered: hide it, so a zoomed or shrinking stage above can never reveal it
      st.visibility = kout >= 1 ? 'hidden' : '';
      if (portal && i === 1 && kin < 1) {
        // the story opens out of the eyes: held still, revealed through a growing circle
        const E = eyePoint(), e = ease(kin);
        const maxR = Math.hypot(Math.max(E.x, vw - E.x), Math.max(E.y, vh - E.y)) * 1.04;
        const R = maxR * Math.pow(e, 1.7);
        const s = 1.45 - 0.45 * e;                      // close-up pulling back to normal
        const top = tops[1];
        st.transformOrigin = `${E.x.toFixed(1)}px ${E.y.toFixed(1)}px`;
        st.transform = `translate3d(0, ${(-top).toFixed(1)}px, 0) scale(${s.toFixed(4)})`;
        st.clipPath = `circle(${(R / s).toFixed(1)}px at ${E.x.toFixed(1)}px ${E.y.toFixed(1)}px)`;
        st.boxShadow = 'none';
        // iris rim: Six Eyes blue, bright while small, gone once the circle fills the screen
        const ra = kin > 0 ? clamp(R / 40) * (1 - clamp((R / maxR - 0.45) / 0.4)) : 0;
        rim.style.opacity = ra.toFixed(3);
        rim.style.transform = `translate3d(${E.x.toFixed(1)}px, ${E.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        rim.style.width = rim.style.height = `${(2 * R).toFixed(1)}px`;
        dims[i].style.opacity = 0;
        return;
      }
      // portal done: drop its counter-translate too (a fast jump can skip the kin = 1 frame,
      // and the seal branch below returns before the slide-over would reset it)
      if (portal && i === 1) { st.clipPath = ''; st.boxShadow = ''; st.transformOrigin = ''; st.transform = ''; rim.style.opacity = 0; }
      if (portal && i === 0) {
        // the dive: the whole hero scales up around his eyes; the title card blows past
        const E = eyePoint(), e = ease(kout);
        st.transformOrigin = `${E.x.toFixed(1)}px ${E.y.toFixed(1)}px`;
        st.transform = kout > 0 ? `scale(${(1 + 14 * Math.pow(e, 2.2)).toFixed(4)})` : '';
        st.filter = kout > 0 ? `brightness(${(1 - 0.5 * e).toFixed(3)})` : '';
        hook.style.opacity = kout > 0 ? (1 - clamp(kout / 0.3)).toFixed(3) : '';
        dims[i].style.opacity = 0;
        return;
      }
      if (seal && i === sealI - 1) {
        // the story is the seal: the crack is cut out of it, the awakening waits underneath
        if (kout > 0 && kout < 1) { seal.cut(st, kout, vw, vh); dims[i].style.opacity = (0.3 * ease(kout)).toFixed(3); return; }
        seal.clear(st); dims[i].style.opacity = 0;
        if (kout <= 0) return;
      }
      if (seal && i === sealI) seal.settle(kin);
      if (erase && i === eraseI - 1) {
        // the honored screen is burnt away from the point of the hit, the finale waits underneath
        if (kout > 0 && kout < 1) { erase.cut(st, kout, vw, vh); dims[i].style.opacity = (0.45 * ease(kout)).toFixed(3); return; }
        erase.clear(st); dims[i].style.opacity = 0;
        if (kout <= 0) return;
      }
      if (erase && i === eraseI) { erase.settle(kin); dims[i].style.opacity = 0; st.transform = ''; return; }
      // slide-over: the pinned stage underneath sinks back
      const e = ease(kout);
      dims[i].style.opacity = (0.82 * e).toFixed(3);
      st.transformOrigin = '';
      st.transform = kout > 0 ? `translate3d(0, ${(-8 * e).toFixed(2)}vh, 0) scale(${(1 - 0.06 * e).toFixed(4)})` : '';
    });
  }
  // ---------- Hollow Purple erasing the screen (honored -> finale) ----------
  function makeErase(bgEl) {
    const ring = document.createElement('i'), wave = document.createElement('i');
    ring.className = 'erase-rim'; wave.className = 'erase-wave';
    ring.setAttribute('aria-hidden', 'true'); wave.setAttribute('aria-hidden', 'true');
    document.body.append(ring, wave);
    let on = false;
    const place = (el, x, y, r, a) => {
      el.style.opacity = a.toFixed(3);
      el.style.width = el.style.height = `${(2 * r).toFixed(1)}px`;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    };
    function cut(st, k, vw, vh) {
      const x = vw * 0.5, y = vh * 0.56;                                   // where the purple hit
      const maxR = Math.hypot(Math.max(x, vw - x), Math.max(y, vh - y)) * 1.03;
      const e = ease(k), R = maxR * Math.pow(e, 1.5);
      const sc = 1 + 0.12 * e;                                             // blown outward around the hit
      st.transformOrigin = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
      st.transform = `scale(${sc.toFixed(4)})`;
      st.filter = `saturate(${(1 + 0.8 * e).toFixed(3)}) hue-rotate(${(-25 * e).toFixed(1)}deg)`;
      // the screen minus a circle (evenodd), in the stage's own px: the scale is around the
      // circle's centre, so only the radius changes
      const r = Math.max(0.01, R / sc), X = x.toFixed(1), Y = y.toFixed(1);
      st.clipPath = `path(evenodd, "M-4 -4H${vw + 4}V${vh * 1.5}H-4Z M${(x - r).toFixed(1)} ${Y}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0Z")`;
      void X;
      const fade = 1 - clamp((R / maxR - 0.6) / 0.4);
      place(ring, x, y, R, k > 0.01 ? clamp(R / 30) * fade : 0);
      const W = maxR * Math.min(1.25, Math.pow(clamp(k * 1.6), 0.8) * 1.25);   // shockwave runs ahead
      place(wave, x, y, W, (1 - clamp(k * 1.6)) * 0.9);
      on = true;
    }
    function clear(st) {
      if (!on) return;
      on = false;
      st.clipPath = ''; st.transform = ''; st.transformOrigin = ''; st.filter = '';
      ring.style.opacity = wave.style.opacity = 0;
    }
    // the finale underneath settles as the sphere swells
    function settle(kin) { if (bgEl) bgEl.style.scale = kin > 0 && kin < 1 ? (1.25 - 0.25 * ease(kin)).toFixed(4) : ''; }
    return { cut, clear, settle };
  }

  // ---------- the seal breaking (story -> honored) ----------
  function makeSeal(inner) {
    const cv = document.createElement('canvas');
    cv.className = 'seal-fx'; cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv);
    const g = cv.getContext('2d');
    const N = 34;                                   // points along the crack
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // a crack profile: small jitter plus a few sharp spikes, calmer at the screen edges
    const prof = () => Array.from({ length: N + 1 }, (_, j) => {
      const edge = Math.sin(Math.PI * j / N) ** 0.35;
      const spike = rnd() < 0.18 ? (rnd() - 0.5) * 3.2 : 0;
      return ((rnd() - 0.5) * 1.3 + spike) * (0.35 + 0.65 * edge);
    });
    const jT = prof(), jB = prof(), jC = prof();
    let top = [], bot = [], glow = 0, reach = 0, opened = 0, active = false, run = false, last = 0, dpr = 1;
    const sparks = [];

    function size() {
      dpr = Math.min(1.5, devicePixelRatio || 1);
      cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    }
    addEventListener('resize', size); size();

    function cut(st, kin, vw, vh) {
      const open = ease(clamp((kin - 0.14) / 0.86));          // 0 while the crack runs, then it tears open
      reach = clamp(kin / 0.12);                                // the crack running across, left to right
      const cy = vh * 0.5, A = (8 + 26 * (1 - open)) * clamp(vw / 1400, 0.45, 1);   // jag size, calmer on phones
      const h = open * (vh * 0.5 + A * 3);
      top = []; bot = [];
      for (let j = 0; j <= N; j++) {
        const x = (vw * j) / N, c = jC[j] * A * 0.9;
        top.push([x, cy - h + c + jT[j] * A * open]);
        bot.push([x, cy + h + c + jB[j] * A * open]);
      }
      // the story trembles while the crack runs (a small translate, undone in the clip below)
      const sh = clamp(kin / 0.14) * (1 - clamp((kin - 0.14) / 0.2)) * 5, t = performance.now() / 1000;
      const tx = Math.sin(t * 83) * sh, ty = Math.cos(t * 71) * sh * 0.6;
      st.transformOrigin = '';
      st.transform = sh > 0.01 ? `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)` : '';
      if (open > 0.002) {
        // everything except the band between the two edges: top part, then bottom part,
        // joined along the left edge (zero width), in the stage's own px
        const pt = ([x, y]) => `${(x - tx).toFixed(1)}px ${(y - ty).toFixed(1)}px`;
        const ring = [[-4, -4], [vw + 4, -4], [vw + 4, top[N][1]], ...top.slice().reverse(), [-4, top[0][1]],
          [-4, bot[0][1]], ...bot, [vw + 4, bot[N][1]], [vw + 4, vh * 1.5], [-4, vh * 1.5]];
        st.clipPath = `polygon(evenodd, ${ring.map(pt).join(',')})`;
      } else st.clipPath = '';
      glow = reach * (1 - clamp((open - 0.55) / 0.45));
      opened = open;
      if (!active) { active = true; kick(); }
    }
    function clear(st) {
      if (!active && !st.clipPath) return;
      active = false; glow = 0;
      st.clipPath = ''; st.transform = '';
    }
    // the awakening underneath settles into place while the seal breaks
    function settle(kin) { inner.style.scale = kin > 0 && kin < 1 ? (1.16 - 0.16 * ease(kin)).toFixed(4) : ''; }

    // one glowing edge (CSS px), cut off where the crack hasn't reached yet
    function edge(pts, color, dir, n) {
      const reachX = innerWidth * reach;
      g.beginPath();
      pts.forEach(([x, y], j) => { if (x <= reachX + 1) j ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.shadowColor = color; g.shadowBlur = 24;
      g.strokeStyle = color; g.lineWidth = 6; g.globalAlpha = 0.5 * glow; g.stroke();
      g.shadowBlur = 8; g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.globalAlpha = glow; g.stroke();
      for (let s = 0; s < n; s++) {                  // sparks thrown away from the opening
        const j = Math.floor(Math.random() * N), f = Math.random();
        const [x0, y0] = pts[j], [x1, y1] = pts[j + 1];
        const x = x0 + (x1 - x0) * f;
        if (x > reachX) continue;
        sparks.push({ x, y: y0 + (y1 - y0) * f, vx: (Math.random() - 0.5) * 160, vy: dir * (60 + Math.random() * 280),
          life: 0, max: 0.5 + Math.random() * 0.8, r: 0.6 + Math.random() * 1.8, c: color });
      }
    }

    function kick() { if (!run) { run = true; last = 0; requestAnimationFrame(tick); } }
    function tick(now) {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, cv.width, cv.height);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.lineCap = g.lineJoin = 'round';
      if (active && glow > 0.01) {
        const n = Math.round(7 * glow);
        if (opened < 0.03) {                          // the first crack: one white-hot line, a hint of Purple
          edge(top, 'rgb(176, 120, 255)', -1, n >> 1);
          edge(top, 'rgb(176, 120, 255)', 1, n >> 1);
        } else {
          edge(top, 'rgb(111, 196, 255)', -1, n);     // Blue above
          edge(bot, 'rgb(232, 57, 47)', 1, n);        // Red below
        }
      }
      g.shadowBlur = 0;
      for (let s = sparks.length - 1; s >= 0; s--) {
        const p = sparks[s];
        p.life += dt;
        if (p.life >= p.max) { sparks.splice(s, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.97; p.vy *= 0.97;
        const a = 1 - p.life / p.max;
        g.globalAlpha = a;
        g.fillStyle = p.life < 0.12 ? '#fff' : p.c;
        g.beginPath(); g.arc(p.x, p.y, p.r * (0.6 + 0.4 * a), 0, 6.283); g.fill();
      }
      g.globalAlpha = 1;
      if (active || sparks.length) requestAnimationFrame(tick);
      else { run = false; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); }
    }
    return { cut, clear, settle };
  }

  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  // the hero's camera and the scene push-in keep moving after the scroll stops
  (function follow() { if (portal) { const t = pairs[1].el.getBoundingClientRect().top; if (t > -viewH() && t < overlap(pairs[1].el) * 1.05) queue(); } requestAnimationFrame(follow); })();
  update();
})();
