// Two candidate endings (one will be kept):
//  1. "Honored One": the awakening quote lights up word by word as you scroll,
//     the Hollow Purple art behind it bleeds from grey into colour.
//  2. "Nah, I'd win.": the closing title card, red light sweeping through the
//     letters (like The Nun's "Pray for forgiveness"), embers rising, credits.
// Debug: ?ho=0.5 / ?fi=0.5 freeze progress.
(() => {
  const qs = new URLSearchParams(location.search);
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const ease = (x) => x * x * (3 - 2 * x);

  // shared: progress of a sticky section, loop runs only while it is near the screen
  function scrollSection(sec, forcedKey, covered, draw) {
    const forced = qs.get(forcedKey);
    let q = 0, running = false, last = 0;
    const target = () => {
      if (forced !== null) return clamp(+forced);
      const r = sec.getBoundingClientRect();
      // covered = the next section slides over the last screen, so finish before it
      const vh = sec.firstElementChild.offsetHeight;      // the pinned stage = one screen (innerHeight can lie on phones)
      return clamp(-r.top / Math.max(1, r.height - vh * (covered ? 2 : 1)));
    };
    function frame(now) {
      if (!running) return;
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
      const t = target();
      q += (t - q) * (1 - Math.exp(-dt * 6));
      if (Math.abs(t - q) < 1e-4) q = t;
      draw(q, dt, now);
      requestAnimationFrame(frame);
    }
    new IntersectionObserver(([en]) => {
      if (en.isIntersecting && !running) { running = true; last = 0; requestAnimationFrame(frame); }
      else if (!en.isIntersecting) running = false;
    }, { rootMargin: '10% 0px' }).observe(sec);
  }

  // ---------- 1. Honored One: Hollow Purple ----------
  const ho = document.getElementById('honored');
  if (ho) {
    const inner = ho.querySelector('.ho-inner'), bg = ho.querySelector('.ho-bg'), flash = ho.querySelector('.ho-flash');
    const sign = ho.querySelector('.ho-sign');
    const l1 = ho.querySelector('.ho-l1'), l2 = ho.querySelector('.ho-l2');
    const fx = document.getElementById('hoFx'), g = fx.getContext('2d');
    let W = 0, H = 0, dpr = 1;
    // where Gojo's palms and chest sit in the art (fractions of the image), so the orbs ride his hands
    const PT = { l: [0.075, 0.57], r: [0.928, 0.57], c: [0.5, 0.58] };
    let fit = { s: 1, ox: 0, oy: 0, iw: 2880, ih: 1621 };
    const size = () => {
      dpr = Math.min(2, devicePixelRatio || 1); W = fx.clientWidth; H = fx.clientHeight; fx.width = W * dpr; fx.height = H * dpr;
      const iw = bg.naturalWidth || 2880, ih = bg.naturalHeight || 1621;
      const pos = getComputedStyle(bg).objectPosition.split(' ').map((v) => parseFloat(v) / 100);
      const s = Math.max(W / iw, H / ih);                                  // object-fit: cover
      fit = { s, iw, ih, ox: (W - iw * s) * (pos[0] || 0.5), oy: (H - ih * s) * (isNaN(pos[1]) ? 0.5 : pos[1]) };
    };
    // image fraction -> screen px, including the bg's own scale (around its centre)
    const at = (p, k) => [W / 2 + (fit.ox + p[0] * fit.iw * fit.s - W / 2) * k, H / 2 + (fit.oy + p[1] * fit.ih * fit.s - H / 2) * k];
    addEventListener('resize', size); size();
    if (!bg.complete) bg.addEventListener('load', size, { once: true });
    // sparks orbiting each orb
    const sparks = Array.from({ length: 70 }, (_, i) => ({ side: i % 2, a: Math.random() * 6.283, r: 0.6 + Math.random() * 1.1, sp: 1.5 + Math.random() * 2.5, s: 0.6 + Math.random() * 1.6 }));
    const BLUE = [111, 211, 255], RED = [255, 92, 72], PURPLE = [178, 122, 255];
    const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    function orb(x, y, R, col, alpha) {
      if (R < 0.5 || alpha <= 0) return;
      const gr = g.createRadialGradient(x, y, 0, x, y, R * 3.2);
      gr.addColorStop(0, `rgba(255,255,255,${alpha})`);
      gr.addColorStop(0.16, `rgba(${col},${alpha})`);
      gr.addColorStop(0.42, `rgba(${col},${0.35 * alpha})`);
      gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, R * 3.2, 0, 6.283); g.fill();
    }
    // big planet-like spheres (anime Blue / Red): cloudy grainy body, light ribbons sweeping through and trailing out
    const PAL = {
      blue: { base: [58, 120, 235], light: [150, 225, 255], dark: [20, 30, 110], band: [120, 200, 255] },
      red: { base: [205, 36, 84], light: [255, 150, 190], dark: [80, 8, 30], band: [255, 95, 160] },
      purple: { base: [120, 60, 220], light: [225, 195, 255], dark: [40, 10, 90], band: [190, 140, 255] },
    };
    const rgb = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
    function makeSprite(p) {
      const SZ = 512, c = document.createElement('canvas'); c.width = c.height = SZ;
      const x = c.getContext('2d');
      x.beginPath(); x.arc(SZ / 2, SZ / 2, SZ / 2, 0, 6.283); x.fillStyle = rgb(p.base, 1); x.fill();
      x.globalCompositeOperation = 'source-atop';
      for (let i = 0; i < 9; i++) {                                     // a few big dark continents
        const bx = Math.random() * SZ, by = Math.random() * SZ, r = 70 + Math.random() * 120;
        const gr = x.createRadialGradient(bx, by, 0, bx, by, r);
        gr.addColorStop(0, rgb(p.dark, 0.55)); gr.addColorStop(0.6, rgb(p.dark, 0.25)); gr.addColorStop(1, rgb(p.dark, 0));
        x.fillStyle = gr; x.fillRect(bx - r, by - r, r * 2, r * 2);
      }
      for (let i = 0; i < 340; i++) {                                   // clouds
        const bx = Math.random() * SZ, by = Math.random() * SZ, r = 6 + Math.pow(Math.random(), 2) * 90;
        const col = Math.random() < 0.5 ? p.light : p.dark, a = 0.1 + Math.random() * 0.38;
        const gr = x.createRadialGradient(bx, by, 0, bx, by, r);
        gr.addColorStop(0, rgb(col, a)); gr.addColorStop(1, rgb(col, 0));
        x.fillStyle = gr; x.fillRect(bx - r, by - r, r * 2, r * 2);
      }
      const id = x.getImageData(0, 0, SZ, SZ), d = id.data;            // film grain like the anime frame
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3]) continue;
        const n = (Math.random() - 0.5) * 46;
        d[i] = clamp(d[i] + n, 0, 255); d[i + 1] = clamp(d[i + 1] + n, 0, 255); d[i + 2] = clamp(d[i + 2] + n, 0, 255);
      }
      x.putImageData(id, 0, 0);
      return c;
    }
    const SPR = { blue: makeSprite(PAL.blue), red: makeSprite(PAL.red), purple: makeSprite(PAL.purple) };
    function bands(sx, sy, Rs, p, a, dir, t, inside) {
      for (let i = 0; i < 5; i++) {
        const base = sy + (i - 2) * Rs * 0.36 + Math.sin(t * 0.7 + i * 1.7) * Rs * 0.06;
        const x0 = inside ? sx - Rs * 1.05 : sx + dir * Rs * 0.4;
        const x1 = inside ? sx + Rs * 1.05 : sx + dir * (Rs * 1.3 + W * 0.45);
        g.beginPath();
        for (let s = 0; s <= 28; s++) {
          const xx = x0 + (x1 - x0) * s / 28;
          const yy = base + Math.sin((xx - sx) / Rs * 1.6 - t * 1.4 * dir + i * 2.1) * Rs * 0.1;
          s ? g.lineTo(xx, yy) : g.moveTo(xx, yy);
        }
        const k = inside ? 1 : 0.8;
        let st = rgb(p.band, 0.26 * a * k), core = rgb(p.light, 0.3 * a * k);
        if (!inside) {
          st = g.createLinearGradient(x0, 0, x1, 0); st.addColorStop(0, rgb(p.band, 0.3 * a)); st.addColorStop(1, rgb(p.band, 0));
          core = g.createLinearGradient(x0, 0, x1, 0); core.addColorStop(0, rgb(p.light, 0.32 * a)); core.addColorStop(1, rgb(p.light, 0));
        }
        g.lineCap = 'round';
        g.strokeStyle = st; g.lineWidth = Rs * 0.24; g.stroke();
        g.strokeStyle = core; g.lineWidth = Rs * 0.04; g.stroke();
      }
    }
    function sphere(sx, sy, Rs, key, a, dir, t) {
      if (a <= 0.01 || Rs < 1) return;
      const p = PAL[key];
      g.globalCompositeOperation = 'lighter';
      const halo = g.createRadialGradient(sx, sy, Rs * 0.85, sx, sy, Rs * 1.9);   // outer glow
      halo.addColorStop(0, rgb(p.band, 0.5 * a)); halo.addColorStop(1, rgb(p.band, 0));
      g.fillStyle = halo; g.beginPath(); g.arc(sx, sy, Rs * 1.9, 0, 6.283); g.fill();
      if (Rs > 14) bands(sx, sy, Rs, p, a, dir, t, false);                 // light trailing out behind it
      g.globalCompositeOperation = 'source-over';
      g.save();
      g.globalAlpha = a;
      g.beginPath(); g.arc(sx, sy, Rs, 0, 6.283); g.clip();
      g.translate(sx, sy); g.rotate(t * 0.12 * dir);
      g.drawImage(SPR[key], -Rs, -Rs, Rs * 2, Rs * 2);
      g.rotate(-t * 0.12 * dir); g.translate(-sx, -sy);
      const hi = g.createRadialGradient(sx - Rs * 0.35, sy - Rs * 0.38, 0, sx - Rs * 0.35, sy - Rs * 0.38, Rs * 1.1);
      hi.addColorStop(0, 'rgba(255,255,255,.3)'); hi.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = hi; g.fillRect(sx - Rs, sy - Rs, Rs * 2, Rs * 2);
      const limb = g.createRadialGradient(sx, sy, Rs * 0.55, sx, sy, Rs);
      limb.addColorStop(0, 'rgba(0,0,0,0)'); limb.addColorStop(1, rgb(p.dark, 0.55));
      g.fillStyle = limb; g.fillRect(sx - Rs, sy - Rs, Rs * 2, Rs * 2);
      g.globalCompositeOperation = 'lighter';
      if (Rs > 14) bands(sx, sy, Rs, p, 1, dir, t, true);                  // ribbons sweeping across the surface
      g.restore();
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = rgb(p.light, 0.45 * a); g.lineWidth = Math.max(1, Rs * 0.025);   // rim light
      g.beginPath(); g.arc(sx, sy, Rs, 0, 6.283); g.stroke();
    }
    const fade = (a, b, q) => ease(clamp((q - a) / (b - a)));
    scrollSection(ho, 'ho', true, (q, dt, now) => {
      const t = now / 1000;
      const narrowV = W < 700;
      // 1) Blue and Red ride in with their lines (the closer they get, the faster)
      const travel = clamp((q - 0.04) / 0.44);
      const ti = travel * travel * (3 - 2 * travel);
      const lineK = 1 - Math.pow(1 - clamp((q - 0.04) / 0.4), 3);       // lines settle a little before the orbs meet
      const off = (1 - lineK) * (W * 0.62);
      l1.style.transform = `translate3d(${(-off).toFixed(1)}px, 0, 0)`;
      l2.style.transform = `translate3d(${off.toFixed(1)}px, 0, 0)`;
      const blurL = (1 - lineK) * 10;
      l1.style.filter = l2.style.filter = blurL > 0.05 ? `blur(${blurL.toFixed(2)}px)` : '';
      // 2) the collision
      const hit = 0.5;
      const merge = clamp((q - 0.44) / 0.06);                            // orbs fuse into Purple
      const burst = clamp((q - hit) / 0.16);                            // shockwave after the hit
      const flashA = q < hit ? Math.pow(clamp((q - 0.46) / 0.04), 2) : Math.pow(1 - burst, 1.6);
      flash.style.opacity = (0.92 * flashA).toFixed(3);
      const tint = 1 - fade(hit, hit + 0.08, q);
      l1.style.setProperty('--tint', (0.55 * tint).toFixed(3));
      l2.style.setProperty('--tint', (0.55 * tint).toFixed(3));
      l1.style.setProperty('--tag', tint.toFixed(3));
      l2.style.setProperty('--tag', tint.toFixed(3));
      // a short shake as they meet
      const shake = q > 0.47 && q < 0.56 ? (1 - Math.abs(q - hit) / 0.06) : 0;
      inner.style.transform = shake > 0 ? `translate3d(${(Math.sin(t * 90) * 6 * shake).toFixed(2)}px, ${(Math.cos(t * 77) * 4 * shake).toFixed(2)}px, 0)` : '';
      // 3) the art: Gojo is there from the start in shadow, the hit lights him up
      const rv = fade(hit, hit + 0.18, q);
      const k = 1.07 - 0.05 * q + 0.025 * flashA;                       // slow pull-back, small punch on the hit
      bg.style.transform = `scale(${k.toFixed(4)})`;
      ho.style.setProperty('--rv', rv.toFixed(3));
      const done = fade(0.6, 0.74, q);
      l2.style.setProperty('--glow', done.toFixed(3));
      sign.style.opacity = done.toFixed(3);

      // orbs on the canvas
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      g.globalCompositeOperation = 'lighter';
      const R = Math.max(10, Math.min(W, H) * (narrowV ? 0.03 : 0.026));
      // born in his palms, pulled together to his chest
      let [lx, ly] = at(PT.l, k), [rhx, rhy] = at(PT.r, k);
      const [cx, cy] = at(PT.c, k);
      lx = Math.max(lx, -R * 1.5); rhx = Math.min(rhx, W + R * 1.5);   // phones: palms are off-screen, start at the edge
      flash.style.setProperty('--fx', (cx / W * 100).toFixed(2) + '%');
      flash.style.setProperty('--fy', (cy / H * 100).toFixed(2) + '%');
      // small sparks in his palms, swelling into two huge spheres that nearly touch, then fuse
      const Rbig = narrowV ? W * 0.27 : Math.min(H * 0.3, W * 0.21);
      const grow = ease(clamp(travel / 0.85));
      const Rs = R + (Rbig - R) * grow;
      const gap = Rs * 1.03 * (1 - merge);
      const arc = Math.sin(ti * Math.PI) * H * 0.07;                  // they spiral in
      const bx = lx + (cx - gap - lx) * ti, rx = rhx + (cx + gap - rhx) * ti;
      const by = ly + (cy - ly) * ti - arc, ry = rhy + (cy - rhy) * ti + arc;
      const pre = 1 - merge, inA = 1;
      // WebGL spheres (js/orbs3d.js, three.js) when available, else the 2D ones
      const gl3 = window.HoOrbs3D && window.HoOrbs3D.ready;
      const Rp = Rbig * (0.95 + 0.3 * merge + 0.8 * burst), pA = merge > 0 ? merge * Math.pow(1 - burst, 1.3) : 0;
      if (gl3) {
        window.HoOrbs3D.render({ t, b: { x: bx, y: by, r: Rs, a: pre }, r: { x: rx, y: ry, r: Rs, a: pre }, p: { x: cx, y: cy, r: Rp, a: pA, pull: merge } });
      } else {
        sphere(bx, by, Rs, 'blue', pre, -1, t);
        sphere(rx, ry, Rs, 'red', pre, 1, t);
      }
      const spark = 1 - clamp((Rs - R) / (R * 3));                    // hot core glow while they are still small
      orb(bx, by, R, BLUE.join(','), spark * pre);
      orb(rx, ry, R, RED.join(','), spark * pre);
      if (!gl3) sparks.forEach((s) => {           // the 3D version has its own dust
        s.a += s.sp * dt * (1 + 2 * ti);
        const ox = s.side ? rx : bx, oy = s.side ? ry : by;
        const rr = Rs * (1.15 + s.r * 0.45) * (1 - 0.4 * merge);
        const col = s.side ? RED : BLUE;
        g.fillStyle = `rgba(${col.join(',')},${(0.75 * inA * pre).toFixed(3)})`;
        g.beginPath(); g.arc(ox + Math.cos(s.a) * rr, oy + Math.sin(s.a) * rr * 0.55, s.s, 0, 6.283); g.fill();
      });
      if (merge > 0) {
        // Purple: the fused orb swells, then a ring tears outward and fades
        const P = mix(mix(BLUE, RED, 0.5), PURPLE, 0.7).join(',');
        if (!gl3) sphere(cx, cy, Rp, 'purple', pA, 1, t);
        const swell = R * (1.4 + 7 * merge + 30 * burst);
        orb(cx, cy, swell / 3.2 * 1.6, P, (0.6 * merge) * (1 - burst));
        if (burst > 0 && burst < 1) {
          g.strokeStyle = `rgba(${P},${(0.8 * (1 - burst)).toFixed(3)})`;
          g.lineWidth = 2 + 10 * (1 - burst);
          g.beginPath(); g.arc(cx, cy, Math.hypot(W, H) * 0.6 * Math.pow(burst, 0.7), 0, 6.283); g.stroke();
        }
      }
      // after the hit: a quiet purple ember where they met
      const ember = fade(hit + 0.1, hit + 0.25, q);
      orb(cx, cy, R * 0.9, PURPLE.join(','), 0.22 * ember * (0.8 + 0.2 * Math.sin(t * 2.4)));
      g.globalCompositeOperation = 'source-over';
    });
  }

  // ---------- 2. Nah, I'd win ----------
  const fi = document.getElementById('finale');
  if (fi) {
    const bg = fi.querySelector('.fi-bg'), kicker = fi.querySelector('.fi-kicker');
    const lines = [...fi.querySelectorAll('.fi-title b')];
    const sub = fi.querySelector('.fi-sub'), cta = fi.querySelector('.fi-cta'), foot = fi.querySelector('.fi-foot');
    const cv = document.getElementById('fiEmbers'), c = cv.getContext('2d');
    let W = 0, H = 0, dpr = 1;
    const embers = [];
    function size() {
      dpr = Math.min(2, devicePixelRatio || 1);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      const n = W < 700 ? 70 : 140;
      embers.length = 0;
      for (let i = 0; i < n; i++) embers.push(spawn(true));
    }
    function spawn(any) {
      return {
        x: Math.random() * W, y: any ? Math.random() * H : H + 10,
        r: 0.6 + Math.random() * 1.8, v: 18 + Math.random() * 46, sway: Math.random() * 6.28,
        life: 0.4 + Math.random() * 0.6,
      };
    }
    addEventListener('resize', size);
    size();
    const fade = (a, b, q) => ease(clamp((q - a) / (b - a)));
    scrollSection(fi, 'fi', false, (q, dt, now) => {
      bg.style.transform = `translate3d(-50%, 0, 0) scale(${(1.16 - 0.14 * q).toFixed(4)})`;
      bg.style.opacity = (0.25 + 0.75 * fade(0, 0.2, q)).toFixed(3);
      kicker.style.opacity = fade(0.04, 0.14, q).toFixed(3);
      lines.forEach((b, i) => {
        const k = fade(0.07 + i * 0.08, 0.25 + i * 0.08, q);
        b.style.transform = `translate3d(0, ${((1 - k) * 105).toFixed(1)}%, 0)`;
      });
      sub.style.opacity = fade(0.32, 0.42, q).toFixed(3);
      cta.style.opacity = fade(0.38, 0.48, q).toFixed(3);
      cta.style.pointerEvents = q > 0.42 ? 'auto' : 'none';
      foot.style.opacity = fade(0.44, 0.54, q).toFixed(3);
      // embers drift up through the frame
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      c.globalCompositeOperation = 'lighter';
      const t = now / 1000;
      for (let i = 0; i < embers.length; i++) {
        const e = embers[i];
        e.y -= e.v * dt;
        e.x += Math.sin(t * 0.9 + e.sway) * 12 * dt;
        if (e.y < -10) embers[i] = spawn(false);
        const a = e.life * clamp(e.y / H * 1.4) * (0.55 + 0.45 * Math.sin(t * 3 + e.sway));
        c.fillStyle = `rgba(255, ${90 + (e.r * 30) | 0}, 70, ${a.toFixed(3)})`;
        c.beginPath(); c.arc(e.x, e.y, e.r, 0, 6.283); c.fill();
      }
      c.globalCompositeOperation = 'source-over';
    });
  }
})();
