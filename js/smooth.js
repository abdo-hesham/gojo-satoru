// Smooth scroll: wheel input eases toward its target instead of jumping in steps,
// so the camera travels from one section to the next. Keyboard, scrollbar, touch
// and code-driven jumps (menu, scroll gate) stay native: when something else moves
// the page, the easing lets go and follows it.
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const root = document.documentElement;
  let target = 0, cur = 0, last = 0, running = false, setY = -1;
  const maxY = () => root.scrollHeight - innerHeight;

  function step(now) {
    if (setY >= 0 && Math.abs(scrollY - setY) > 2) { target = cur = scrollY; running = false; setY = -1; return; } // moved by someone else
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
    cur += (target - cur) * (1 - Math.exp(-dt * 6.5));
    if (Math.abs(target - cur) < 0.5) cur = target;
    scrollTo(0, cur);
    setY = scrollY;
    if (cur === target) { running = false; setY = -1; return; }
    requestAnimationFrame(step);
  }

  addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.defaultPrevented || root.classList.contains('menu-open')) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;          // sideways gestures pass through
    e.preventDefault();
    if (!running) target = cur = scrollY;
    const d = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
    target = Math.max(0, Math.min(maxY(), target + d));
    if (!running) { running = true; last = 0; setY = -1; requestAnimationFrame(step); }
  }, { passive: false });
})();
