// All work (work.html): filters, list and grid views, rows that rise in as they scroll into view,
// and a preview that trails the pointer over the list. Styles are in src/styles.css (.work-*).
(() => {
  const list = document.querySelector('[data-work]');
  if (!list) return;
  const items = [...list.children];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const pad = (n) => String(n).padStart(2, '0');
  const tags = (li) => li.dataset.tags.split(/\s+/);
  const ease = { wipe: 'cubic-bezier(.7,0,.2,1)', rise: 'cubic-bezier(.2,.8,.2,1)' };

  // Title letters rise one after another (CSS reads --i); the count runs up beside them.
  document.querySelectorAll('[data-work-title] [data-letter]').forEach((l, i) => l.style.setProperty('--i', i));
  const count = document.querySelector('[data-work-count]');
  if (count) {
    const to = items.length;
    if (reduce.matches) count.textContent = pad(to);
    else {
      const t0 = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - t0) / 1400);
        count.textContent = pad(Math.round(to * (1 - (1 - k) ** 3)));
        if (k < 1) requestAnimationFrame(step);
      };
      count.textContent = '00';
      requestAnimationFrame(step);
    }
  }

  // Rows rise in as they enter, staggered within each batch.
  const io = new IntersectionObserver((entries) => {
    entries.filter((e) => e.isIntersecting).forEach((e, i) => {
      e.target.style.setProperty('--d', `${i * 0.09}s`);
      e.target.classList.add('is-in');
      io.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.1 });
  items.forEach((li) => io.observe(li));

  // Filters: counts on each button, the choice kept in the address (?tag=ios) so a filtered view can be shared.
  const filters = [...document.querySelectorAll('[data-filter]')];
  const empty = document.querySelector('[data-work-empty]');
  const matches = (li, f) => f === 'all' || tags(li).includes(f);
  filters.forEach((b) => {
    const n = items.filter((li) => matches(li, b.dataset.filter)).length;
    b.querySelector('[data-n]').textContent = pad(n);
    if (!n) b.hidden = true;
  });

  // FLIP: fade out what leaves, then slide what stays from where it was, and fade in what arrives.
  let busy = Promise.resolve();
  function filter(f, animate = true) {
    filters.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === f)));
    const url = new URL(location.href);
    f === 'all' ? url.searchParams.delete('tag') : url.searchParams.set('tag', f);
    history.replaceState(null, '', url);
    busy = busy.then(() => run(f, animate && !reduce.matches));
  }
  async function run(f, animate) {
    const shown = items.filter((li) => !li.hidden);
    const leaving = shown.filter((li) => !matches(li, f));
    const entering = items.filter((li) => li.hidden && matches(li, f));
    const first = new Map(shown.map((li) => [li, li.getBoundingClientRect()]));
    if (animate && leaving.length) {
      await Promise.all(leaving.map((li) =>
        li.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.98)' }], { duration: 260, easing: 'ease-in', fill: 'forwards' }).finished));
    }
    leaving.forEach((li) => { li.hidden = true; li.getAnimations().forEach((a) => a.cancel()); });
    entering.forEach((li) => { li.hidden = false; li.classList.add('is-in'); });
    empty.classList.toggle('hidden', items.some((li) => !li.hidden));
    if (!animate) return;
    items.filter((li) => !li.hidden).forEach((li, i) => {
      const a = first.get(li);
      if (a && !entering.includes(li)) {
        const b = li.getBoundingClientRect();
        const dx = a.left - b.left, dy = a.top - b.top;
        if (dx || dy) li.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 750, easing: ease.wipe });
      } else {
        li.animate([{ opacity: 0, transform: 'translateY(2.5rem)' }, { opacity: 1, transform: 'none' }],
          { duration: 800, delay: 120 + i * 40, easing: ease.rise, fill: 'backwards' });
      }
    });
  }
  filters.forEach((b) => b.addEventListener('click', () => filter(b.dataset.filter)));
  const start = new URLSearchParams(location.search).get('tag');
  if (start && filters.some((b) => b.dataset.filter === start && !b.hidden)) filter(start, false);

  // Views: list by default with a mouse, grid on touch screens; the choice is remembered.
  // Switching morphs each project from row to card where the browser can (View Transitions).
  const viewBtns = [...document.querySelectorAll('[data-view-btn]')];
  const setView = (v) => {
    list.dataset.view = v;
    viewBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.viewBtn === v)));
    try { localStorage.setItem('work-view', v); } catch (e) {}
    hidePreview();
  };
  viewBtns.forEach((b) => b.addEventListener('click', () => {
    const v = b.dataset.viewBtn;
    if (v === list.dataset.view) return;
    if (!document.startViewTransition || reduce.matches) return setView(v);
    const named = items.filter((li) => !li.hidden);
    named.forEach((li, i) => (li.style.viewTransitionName = `work-${i}`));
    document.startViewTransition(() => setView(v)).finished.finally(() => named.forEach((li) => (li.style.viewTransitionName = '')));
  }));

  // Preview: trails the pointer with a little lag and leans into the direction it moves.
  // Each project's image wipes up over the last one.
  const pv = document.querySelector('[data-work-preview]');
  const imgs = new Map();
  let x = 0, y = 0, tx = 0, ty = 0, on = false, raf = 0, z = 0, current = null;
  const active = () => fine.matches && list.dataset.view === 'list';
  const loop = () => {
    const k = reduce.matches ? 1 : 0.13;
    x += (tx - x) * k;
    y += (ty - y) * k;
    const lean = reduce.matches ? 0 : Math.max(-9, Math.min(9, (tx - x) * 0.05));
    pv.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-50%) rotate(${lean.toFixed(2)}deg)`;
    raf = on || Math.abs(tx - x) > 0.4 || Math.abs(ty - y) > 0.4 ? requestAnimationFrame(loop) : 0;
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(loop); };
  function show(link) {
    const li = link.closest('li');
    if (li === current) return;
    current = li;
    const src = li.querySelector('.work-thumb img').getAttribute('src');
    let img = imgs.get(src);
    if (!img) {
      img = new Image();
      img.src = src;
      img.alt = '';
      pv.append(img);
      imgs.set(src, img);
      void img.offsetWidth; // start from the closed state so the first wipe runs
    }
    pv.style.background = getComputedStyle(li).getPropertyValue('--bg');
    img.style.zIndex = ++z;
    img.classList.add('is-on');
    imgs.forEach((o) => { if (o !== img) setTimeout(() => o.style.zIndex < img.style.zIndex && o.classList.remove('is-on'), 750); });
    if (!on) { on = true; pv.classList.add('is-on'); }
    wake();
  }
  function hidePreview() {
    if (!pv || !on) return;
    on = false;
    current = null;
    pv.classList.remove('is-on');
  }
  if (pv) {
    list.addEventListener('pointermove', (e) => {
      if (!active()) return;
      if (!on) { x = tx = e.clientX; y = ty = e.clientY; }
      tx = e.clientX;
      ty = e.clientY;
      const link = e.target.closest('.work-link');
      link ? show(link) : hidePreview();
      wake();
    });
    list.addEventListener('pointerleave', hidePreview);
    // Rows move under a still pointer while scrolling: follow whichever one is under it now.
    addEventListener('scroll', () => {
      if (!on) return;
      const link = document.elementFromPoint(tx, ty)?.closest('.work-link');
      link && list.contains(link) ? show(link) : hidePreview();
    }, { passive: true });
  }

  // Start in the remembered view (set last: it closes the preview, declared above)
  let saved = null;
  try { saved = localStorage.getItem('work-view'); } catch (e) {}
  setView(saved === 'list' || saved === 'grid' ? saved : fine.matches ? 'list' : 'grid');
})();
