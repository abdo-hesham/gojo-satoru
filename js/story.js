// Story: the stacked word S/T/O/R/Y forms from dust (same particle engine as the
// hero, ring reveal driven by scroll), then the lore scrolls through a window on
// the right. The chapter nearest the middle is lit; its art crossfades behind.
// Debug: ?st=0.4 freezes progress.
(() => {
  const sec = document.getElementById('story');
  if (!sec) return;
  const stage = sec.querySelector('.st-stage');
  const word = document.getElementById('stWord');
  const letters = [...word.querySelectorAll('span')];
  const cv = document.getElementById('storyGL');
  const hook = sec.querySelector('.st-hook');
  const box = sec.querySelector('.st-scroll');
  const lore = document.getElementById('stLore');
  const arts = [...lore.querySelectorAll('article')];
  const bgs = [...sec.querySelectorAll('.st-bg img')];
  const fade = sec.querySelector('.st-fade');
  const forced = new URLSearchParams(location.search).get('st');
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const ease = (x) => x * x * (3 - 2 * x);
  const GRAINS = 70000, PAD = 40;

  // ---------- the word as a texture (positions read from the DOM letters) ----------
  let D = null, texCanvas = null, xf = { x: 0, y: 0, scale: 1 }, box0 = { cx: 0, cy: 0, w: 1, h: 1 }, texKey = '';
  function buildTexture() {
    // measure the stage untransformed: this can run mid-portal while cover.js has the stage
    // zoomed (scale 1.45, translated), which would bake a bigger, lower word into the texture.
    // Synchronous, so the cleared transform is never painted.
    const keepT = stage.style.transform;
    stage.style.transform = 'none';
    const wr = word.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    const S = Math.min(2, 4096 / (wr.width + 2 * PAD));
    const c = document.createElement('canvas');
    c.width = Math.ceil((wr.width + 2 * PAD) * S); c.height = Math.ceil((wr.height + 2 * PAD) * S);
    const g = c.getContext('2d', { willReadFrequently: true });
    const fs = parseFloat(getComputedStyle(word).fontSize);
    g.font = `700 ${fs * S}px "Cormorant Garamond"`;
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#fff';
    for (const sp of letters) {
      const r = sp.getBoundingClientRect(), m = g.measureText(sp.textContent);
      const x = (r.left - wr.left + PAD) * S + (r.width * S - m.width) / 2;
      const y = (r.top - wr.top + PAD) * S + (r.height * S + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      g.shadowColor = 'rgba(255,255,255,.3)'; g.shadowBlur = 30 * S; g.fillText(sp.textContent, x, y);
      g.shadowColor = 'rgba(255,255,255,.45)'; g.shadowBlur = 3 * S; g.fillText(sp.textContent, x, y);
    }
    xf = { x: wr.left - sr.left - PAD, y: wr.top - sr.top - PAD, scale: 1 / S };
    box0 = { cx: wr.left - sr.left + wr.width / 2, cy: wr.top - sr.top + wr.height / 2, w: wr.width, h: wr.height };
    texKey = `${innerWidth}|${innerHeight}|${fs}`;
    stage.style.transform = keepT;
    return c;
  }

  let building = false;
  async function ensureGL() {
    if (D || building || !window.createDissolve) return;
    building = true;
    if (document.fonts) await document.fonts.ready;
    texCanvas = buildTexture();
    window.warmDissolve && window.warmDissolve(cv);
    const prep = window.prepareDissolve ? window.prepareDissolve(texCanvas, GRAINS) : null;
    try { D = await window.createDissolve(cv, texCanvas, { count: GRAINS, prep, tolerancePx: 14, brushPx: 70 }); }
    catch (err) { console.warn(err); D = null; }
    if (D) sec.classList.add('gl-ready'); else cv.remove();
  }
  addEventListener('resize', () => {
    if (!D) return;
    D.resize();
    if (`${innerWidth}|${innerHeight}|${parseFloat(getComputedStyle(word).fontSize)}` !== texKey) { texCanvas = buildTexture(); D.setSource(texCanvas); }
  });

  // ---------- scroll ----------
  let q = 0, target = 0, running = false, last = 0, active = -1;
  const readScroll = () => {
    if (forced !== null) { target = clamp(+(window.__st ?? forced)); return; }
    const r = sec.getBoundingClientRect();
    target = clamp(-r.top / (r.height - 2 * stage.offsetHeight));   // the next section slides over the last screen
  };

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
    readScroll();
    q += (target - q) * (1 - Math.exp(-dt * 6));
    if (Math.abs(target - q) < 1e-4) q = target;

    // the word: dust sculpture, then a ring from its centre makes it solid
    const k = clamp((q - 0.025) / 0.13);
    if (D) {
      const band = Math.max(80, box0.h * 0.22);
      const maxR = Math.hypot(box0.w, box0.h) / 2 + band * 1.6;
      const rv = k < 1 ? { x: box0.cx, y: box0.cy, r: maxR * ease(k), band, dustIn: clamp(q / 0.03) } : null;
      D.frame(dt, xf, k >= 1 && q < 0.95 ? 1 : 0, { reveal: rv });
    } else {
      word.style.opacity = ease(k);
    }

    // hook line
    const hk = ease(clamp((q - 0.08) / 0.07));
    hook.style.opacity = hk;
    hook.style.transform = `translate3d(0, ${(1 - hk) * 22}px, 0)`;

    // lore: scrolls through the window, the chapter at the middle is lit
    const bh = box.clientHeight;
    const lastA = arts[arts.length - 1];
    const y0 = bh * 0.7, y1 = bh / 2 - (lastA.offsetTop + lastA.offsetHeight / 2);
    const y = y0 + (y1 - y0) * clamp((q - 0.12) / 0.66);   // last chapter lands at 78%: time to read it before the next section slides over
    lore.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
    let best = 0, bestD = 1e9;
    arts.forEach((a, i) => {
      const d = Math.abs(y + a.offsetTop + a.offsetHeight / 2 - bh / 2);
      if (d < bestD) { bestD = d; best = i; }
      a.style.opacity = (0.14 + 0.86 * (1 - clamp(d / ((bh + a.offsetHeight) * 0.42))) ** 1.4).toFixed(3); // tall chapters (phones) still light fully
    });
    if (best !== active) {
      active = best;
      bgs.forEach((b, i) => b.classList.toggle('on', i === Math.min(best, bgs.length - 1)));
    }
    const drift = 1.1 - 0.08 * q;
    bgs.forEach((b) => { b.style.transform = `scale(${drift.toFixed(4)})`; });

    // in from black, out to black
    // no fade: the section slides in over the hero and is covered by the domain (cover.js)
    requestAnimationFrame(frame);
  }

  new IntersectionObserver(([en]) => { if (en.isIntersecting) ensureGL(); }, { rootMargin: '120% 0px' }).observe(sec);
  new IntersectionObserver(([en]) => {
    if (en.isIntersecting && !running) { running = true; last = 0; requestAnimationFrame(frame); }
    else if (!en.isIntersecting) running = false;
  }, { rootMargin: '10% 0px' }).observe(sec);
})();
