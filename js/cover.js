// Travel between sections, so the page plays as one shot:
//  - hero -> story: an eyes portal. The camera dives into Gojo's eyes while the story
//    opens out of them through a widening iris (blue rim), its art pulling back from
//    a close-up.
//  - every later section slides up over the one before; the pinned stage underneath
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
      if (portal && i === 1) { st.clipPath = ''; st.boxShadow = ''; st.transformOrigin = ''; rim.style.opacity = 0; }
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
      // slide-over: the pinned stage underneath sinks back
      const e = ease(kout);
      dims[i].style.opacity = (0.82 * e).toFixed(3);
      st.transformOrigin = '';
      st.transform = kout > 0 ? `translate3d(0, ${(-8 * e).toFixed(2)}vh, 0) scale(${(1 - 0.06 * e).toFixed(4)})` : '';
    });
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  // the hero's camera and the scene push-in keep moving after the scroll stops
  (function follow() { if (portal) { const t = pairs[1].el.getBoundingClientRect().top; if (t > -viewH() && t < overlap(pairs[1].el) * 1.05) queue(); } requestAnimationFrame(follow); })();
  update();
})();
