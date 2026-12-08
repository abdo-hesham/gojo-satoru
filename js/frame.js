// Fixed frame (The Nun's chrome, for Gojo): menu button, centred logo,
// chapter counter on the left edge, chapter name on the right edge,
// scroll cue. Also the split menu (sound engine kept silent: no toggle).
(() => {
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const frame = $('frame'), menu = $('menu'), menuBtn = $('menuBtn');
  const num = $('frNum'), bar = $('frBar'), label = $('frLabel');
  if (!frame) return;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

  const secs = [
    // land = where a menu jump lands (share of the section), so its content is already showing
    { el: $('track'), name: 'The Honored One', land: 0 },
    { el: $('story'), name: 'Story', land: 0.17 },
    { el: $('honored'), name: 'Heaven & Earth', land: 0.45 },
    { el: $('finale'), name: "Nah, I'd Win", land: 0.5 },
  ].filter((s) => s.el);
  const links = [...document.querySelectorAll('[data-go]')];
  const menuLinks = [...menu.querySelectorAll('[data-go]')];

  // ---------- counter + label ----------
  let cur = -1, labelT = 0, queued = false;
  function update() {
    queued = false;
    if (Math.abs(scrollX) >= 1) scrollTo(0, scrollY);          // safety: snap back if anything shifted the page sideways (sub-pixel noise is ignored: on iOS a scrollTo kills the momentum)
    const mid = scrollY + innerHeight * 0.5;
    let i = 0;
    secs.forEach((s, k) => { if (mid >= s.el.offsetTop) i = k; });
    const el = secs[i].el;
    if (bar) bar.style.transform = `scaleY(${clamp((scrollY - el.offsetTop) / Math.max(1, el.offsetHeight - innerHeight)).toFixed(4)})`;
    frame.classList.toggle('scrolled', scrollY > 40);
    if (i === cur) return;
    const first = cur < 0;
    cur = i;
    if (num) num.textContent = String(i + 1).padStart(2, '0');
    menuLinks.forEach((a) => a.classList.toggle('active', +a.dataset.go === i));
    clearTimeout(labelT);
    if (first) { label.textContent = secs[i].name; return; }
    label.classList.add('swap');
    labelT = setTimeout(() => { label.textContent = secs[i].name; label.classList.remove('swap'); }, 350);
    Audio.whoosh();
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);

  // ---------- menu ----------
  // loop the poster columns seamlessly
  // three copies per column: a short column (few tiles) never runs out and shows black while it loops (-33.333%)
  menu.querySelectorAll('.menu-grid .col').forEach((col) => { const set = [...col.children]; for (let n = 0; n < 2; n++) set.forEach((img) => col.appendChild(img.cloneNode())); });
  // menu clips play only while the menu is open
  const clips = [...menu.querySelectorAll('.menu-grid video')];
  clips.forEach((v) => { v.muted = true; v.addEventListener('loadedmetadata', () => v.style.setProperty('--ar', `${v.videoWidth} / ${v.videoHeight}`)); });
  const playClips = (on) => clips.forEach((v) => (on ? v.play().catch(() => {}) : v.pause()));
  const txt = menuBtn.querySelector('.fr-txt b');
  function setMenu(open) {
    root.classList.toggle('menu-open', open);
    playClips(open);
    grabbed = false; prevDx = null;
    if (open) kickGoo();
    menu.setAttribute('aria-hidden', String(!open));
    menuBtn.setAttribute('aria-expanded', String(open));
    txt.textContent = open ? 'Close' : 'Menu';
    Audio.whoosh();
  }
  menuBtn.addEventListener('click', () => setMenu(!root.classList.contains('menu-open')));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('menu-open')) setMenu(false); });

  // liquid edge between the posters and the links (The Nun's menu): a membrane. Push the
  // cursor through it and it sticks to the cursor, stretching the way you move (left
  // drags it left, right drags it right). Pull MAXS px away, or leave the window, and it
  // lets go and wobbles back on a spring. A cursor that never touches it does nothing.
  const goo = menu.querySelector('.menu-goo'), light = menu.querySelector('.menu-light');
  const gooOK = matchMedia('(pointer: fine) and (min-width: 761px)');
  const OFF = 200, MAXS = 180;
  let gA = 0, gV = 0, gY = -1, mx = -1e4, my = 0, gooRun = false, gooLast = 0;
  let grabbed = false, prevDx = null;
  const gRect = goo.querySelector('rect'), gPath = goo.querySelector('path');
  function drawGoo(H, W) {
    const x0 = OFF, xe = x0 + gA, s = Math.max(160, H * 0.3), cy = gY;
    gPath.setAttribute('d', `M${W},0L${x0},0L${x0},${cy - s}C${x0},${cy - s * 0.45} ${xe},${cy - s * 0.55} ${xe},${cy}C${xe},${cy + s * 0.55} ${x0},${cy + s * 0.45} ${x0},${cy + s}L${x0},${H}L${W},${H}Z`);
  }
  function gooTick(now) {
    const open = root.classList.contains('menu-open');
    const dt = Math.min(0.033, gooLast ? (now - gooLast) / 1000 : 0.016); gooLast = now;
    const r = light.getBoundingClientRect(), H = r.height, W = r.width + OFF;
    if (goo.getAttribute('width') != W || goo.getAttribute('height') != H) {
      goo.setAttribute('width', W); goo.setAttribute('height', H); goo.setAttribute('viewBox', `0 0 ${W} ${H}`);
      gRect.setAttribute('x', OFF); gRect.setAttribute('width', MAXS + 40); gRect.setAttribute('height', H);
    }
    const ly = my - r.top, dx = mx - r.left;
    if (grabbed && (!open || Math.abs(dx) > MAXS)) grabbed = false;      // pulled too far: it snaps free
    const target = grabbed ? dx : 0;                                     // stuck to the cursor, else rest
    gV += (260 * (target - gA) - 13 * gV) * dt;                          // spring: stiff, under-damped
    gA += gV * dt;
    if (gY < 0) gY = ly;
    gY += (ly - gY) * (1 - Math.exp(-dt * 12));
    drawGoo(H, W);
    if (!open && Math.abs(gA) < 0.3 && Math.abs(gV) < 0.3) { gA = gV = 0; drawGoo(H, W); gooRun = false; return; }
    requestAnimationFrame(gooTick);
  }
  function kickGoo() { if (!gooRun && gooOK.matches) { gooRun = true; gooLast = 0; requestAnimationFrame(gooTick); } }
  addEventListener('pointermove', (e) => {
    mx = e.clientX; my = e.clientY;
    if (!root.classList.contains('menu-open')) { prevDx = null; return; }
    const dx = mx - light.getBoundingClientRect().left;
    // the cursor crossed the resting edge (from either side) close to it: grab
    if (prevDx !== null && Math.sign(dx) !== Math.sign(prevDx) && Math.abs(dx) < MAXS && Math.abs(prevDx) < MAXS) grabbed = true;
    prevDx = dx;
    kickGoo();
  }, { passive: true });
  document.addEventListener('pointerleave', () => { grabbed = false; prevDx = null; kickGoo(); });
  addEventListener('blur', () => { grabbed = false; prevDx = null; });
  const syncGoo = () => menu.classList.toggle('goo', gooOK.matches);
  syncGoo(); gooOK.addEventListener('change', syncGoo);
  links.forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    const i = +a.dataset.go, s = secs[i];
    if (!s) return;
    if (i > 0 && window.GojoGate) window.GojoGate.release();   // jumping past the hero: no hold
    const top = i === 0 ? 0 : s.el.offsetTop + (s.el.offsetHeight - innerHeight) * s.land;
    const wasOpen = root.classList.contains('menu-open');
    if (wasOpen) root.classList.remove('menu-open');           // unlock scrolling for the jump
    window.scrollTo({ top, behavior: 'instant' });
    if (wasOpen) { root.classList.add('menu-open'); setTimeout(() => setMenu(false), 80); }
  }));

  // ---------- sound: generated, off until the visitor turns it on ----------
  const Audio = (() => {
    let ctx = null, master = null, on = false, riserG = null, riserO = null, noiseBuf = null;
    function noise(sec = 2) {
      const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return b;
    }
    function init() {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
      noiseBuf = noise();
      // drone: two detuned saws through a slow-breathing low-pass
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 170; lp.Q.value = 5;
      const dg = ctx.createGain(); dg.gain.value = 0.05;
      for (const f of [55, 55.35, 82.4]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); }
      const lfo = ctx.createOscillator(), lfoG = ctx.createGain(); lfo.frequency.value = 0.07; lfoG.gain.value = 70;
      lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start();
      lp.connect(dg); dg.connect(master);
      // air
      const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = 0.6;
      const ng = ctx.createGain(); ng.gain.value = 0.012;
      n.connect(bp); bp.connect(ng); ng.connect(master); n.start();
      // riser for the domain hold
      riserO = ctx.createOscillator(); riserO.type = 'sine'; riserO.frequency.value = 70;
      riserG = ctx.createGain(); riserG.gain.value = 0;
      riserO.connect(riserG); riserG.connect(master); riserO.start();
    }
    function toggle() {
      if (!ctx) init();
      on = !on;
      if (on) ctx.resume();
      master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.4);
      return on;
    }
    function whoosh() {
      if (!on) return;
      const t = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
      f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.6);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.18); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
      s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + 0.9);
    }
    function boom() {
      if (!on) return;
      const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(34, t + 1.4);
      g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 1.9);
    }
    function riser(h) {
      if (!ctx) return;
      riserG.gain.setTargetAtTime(on ? h * 0.08 : 0, ctx.currentTime, 0.08);
      riserO.frequency.setTargetAtTime(70 + 190 * h * h, ctx.currentTime, 0.1);
    }
    return { toggle, whoosh, boom, riser, get on() { return on; } };
  })();
  window.GojoAudio = Audio;

  update();
})();
