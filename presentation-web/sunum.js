// HerkezNerde single-page presentation: scroll reveals, the top bar, and the live app in the iPhone.
(function () {
  // Reveal sections as they scroll into view
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

  // The live React app inside the iPhone. On the public demo the app is one level up; locally it is the
  // build in react-app/dist (run vite build after app changes).
  const W = 390, BAR = 50;
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const APP = local ? '../react-app/dist/index.html' : '../index.html';
  document.querySelectorAll('.app-live').forEach((box) => {
    const screen = box.closest('.iphone-screen');
    const status = document.createElement('div');
    status.className = 'bar';
    status.innerHTML = '<span>21:30</span><span class="r"><span class="sig"><i style="height:4px"></i><i style="height:6px"></i><i style="height:8px"></i><i style="height:10px"></i></span><span class="bat"><i></i></span></span>';
    const frame = document.createElement('iframe');
    frame.title = 'HerkezNerde uygulaması';
    frame.setAttribute('tabindex', '-1');
    frame.setAttribute('loading', 'lazy');
    box.append(status, frame);
    const fit = () => {
      const s = screen.clientWidth / W;
      status.style.height = (BAR * s) + 'px';
      status.style.fontSize = (15 * s) + 'px';
      frame.style.top = (BAR * s) + 'px';
      frame.style.width = W + 'px';
      frame.style.height = ((screen.clientHeight - BAR * s) / s) + 'px';
      frame.style.transform = 'scale(' + s + ')';
    };
    fit();
    new ResizeObserver(fit).observe(screen);
    frame.addEventListener('load', () => {
      try {
        const st = frame.contentDocument.createElement('style');
        st.textContent = '#kitties,.kitties{display:none!important}html{scrollbar-width:none}::-webkit-scrollbar{display:none}';
        frame.contentDocument.head.appendChild(st);
      } catch (e) { /* cross-origin: the app still shows */ }
    }, { once: true });
    const [q, hash] = box.dataset.src.split('#');
    frame.src = APP + q + '&emb=sunum1' + (hash ? '#' + hash : '');
  });
})();

// Live headcount demo: the number drifts by a person or two every few seconds while on screen
(function () {
  const n = document.getElementById('liveN');
  if (!n) return;
  // the widget keeps the app's 500 px layout and is zoomed to fill its column
  const w = document.getElementById('appw');
  const fit = () => w.style.setProperty('--z', (w.parentElement.clientWidth / 500).toFixed(3));
  new ResizeObserver(fit).observe(w.parentElement); fit();
  let v = +n.textContent, on = false;
  const lo = Math.max(0, v - 5), hi = v + 6;
  new IntersectionObserver((e) => { on = e[0].isIntersecting; }).observe(n);
  setInterval(() => {
    if (!on) return;
    v = Math.max(lo, Math.min(hi, v + [-1, -1, 1, 1, 0][Math.floor(Math.random() * 5)]));
    n.textContent = v;
  }, 2600);
})();

// Panel story: every step shows its own widget next to its text, cut out of the live app (the venue page
// in an iframe, full height, so every card is drawn). Frames load when their step comes near and are
// freed again far away, so only a few app pages run at once.
(function () {
  const steps = Array.from(document.querySelectorAll('.step'));
  if (!steps.length) return;
  const W = 1600, PHONE = 430;
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const APP = local ? '../react-app/dist/index.html' : '../index.html';
  const HIDE = '.venue-background-shell,.venue-map-backdrop,.vbg,.shell-chrome,.langswitch,.va-fab,.va-panel,#notifPanel,#kitties,.kitties{display:none!important}html,body{background:#1f2020!important;scrollbar-width:none}::-webkit-scrollbar{display:none}';

  function find(doc, target) {
    if (target.startsWith('title:')) {
      const t = target.slice(6);
      return Array.from(doc.querySelectorAll('.card')).find((c) => { const h = c.querySelector('h2, h3'); return h && h.textContent.trim() === t; });
    }
    return doc.querySelector(target);
  }
  // "Crowd per event": busiest event first (the app lists newest first)
  function sortEvents(win, doc) {
    const bars = doc.getElementById('evBars');
    if (!bars) return;
    const n = (r) => parseInt((r.querySelector('.evb-n') || {}).textContent, 10) || 0;
    const apply = () => {
      const rows = Array.from(bars.children), sorted = rows.slice().sort((a, b) => n(b) - n(a));
      if (sorted.some((r, i) => rows[i] !== r)) sorted.forEach((r) => bars.appendChild(r));
      const c = bars.closest('.card');
      const hint = c && Array.from(c.querySelectorAll('p, .hint')).find((e) => /en yeniden eskiye/.test(e.textContent));
      if (hint) hint.textContent = hint.textContent.replace('en yeniden eskiye', 'en kalabalıktan en sakine');
    };
    apply();
    new win.MutationObserver(apply).observe(bars, { childList: true });
  }

  function setup(step) {
    const box = step.querySelector('.vis-box'), tab = step.dataset.tab, target = step.dataset.target;
    const page = target === 'page', fw = page ? PHONE : W;
    box.classList.toggle('vis-phone', page);
    const f = document.createElement('iframe');
    f.title = step.querySelector('h3').textContent; f.tabIndex = -1;
    f.style.width = fw + 'px'; f.style.height = '1000px';
    box.appendChild(f);
    let el = null, doc = null, panT = null;
    const place = () => {
      if (!doc) return;
      const bw = box.clientWidth;
      if (page) {
        const s = bw / fw, h = Math.round(bw * 1.55);
        box.style.height = h + 'px';
        f.style.transform = `scale(${s})`;
        // pan slowly down the tab and back while it is on screen
        const end = Math.max(0, Math.min(doc.documentElement.scrollHeight - h / s, 2600));
        clearInterval(panT); let down = true;
        const go = () => { f.style.transition = 'transform 16s linear'; f.style.transform = `translateY(${down ? -end * s : 0}px) scale(${s})`; down = !down; };
        setTimeout(go, 800); panT = setInterval(go, 17000);
        return;
      }
      el = el || find(doc, target);
      if (!el) return;
      const r = el.getBoundingClientRect(), s = Math.min(bw / r.width, 1.5);
      box.style.height = Math.round(r.height * s) + 'px';
      box.style.width = Math.round(r.width * s) + 'px';
      f.style.transform = `translate(${-r.left * s}px, ${-r.top * s}px) scale(${s})`;
    };
    f.addEventListener('load', () => {
      const d = f.contentDocument, st = d.createElement('style');
      st.textContent = HIDE; d.head.appendChild(st);
      const wait = (n) => {
        const ok = d.querySelector('.venuepage') && (page || find(d, target));
        if (!ok && n < 60) return setTimeout(() => wait(n + 1), 250);
        f.style.height = Math.max(1000, d.documentElement.scrollHeight) + 'px';
        if (target === '#evCrowdCard') sortEvents(f.contentWindow, d);
        doc = d;
        // cards slide in inside the app: place now, and again once they have settled
        setTimeout(() => { f.style.height = Math.max(1000, d.documentElement.scrollHeight) + 'px'; place(); box.classList.add('ready'); }, 300);
        setTimeout(place, 1200);
      };
      wait(0);
    }, { once: true });
    f.src = APP + '?mekan=lemongrass-cafe&lang=tr&tab=' + tab + '&emb=sunum1';
    step._place = place;
    step._free = () => { clearInterval(panT); box.innerHTML = ''; box.classList.remove('ready'); box.style.height = ''; box.style.width = ''; };
  }

  const near = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      const s = e.target;
      if (e.isIntersecting && !s._on) { s._on = true; setup(s); }
      else if (!e.isIntersecting && s._on) { s._on = false; s._free(); }
    });
  }, { rootMargin: '900px 0px' });
  steps.forEach((s) => near.observe(s));
  addEventListener('resize', () => steps.forEach((s) => s._on && s._place && s._place()));
})();


// Live app pages inside the iMacs: the app at desktop size (1600 × 900) scaled to the screen.
// .imac-scroll is the owner panel and takes pointer input, so it can be scrolled like the real app;
// .imac-live (the map) only shows. Both load when their section comes near and are freed far away.
(function () {
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const APP = local ? '../react-app/dist/index.html' : '../index.html';
  const W = 1600;
  const HIDE = '#kitties,.kitties{display:none!important}html{scrollbar-width:none}::-webkit-scrollbar{display:none}';
  function setup(box) {
    const interactive = box.classList.contains('imac-scroll');
    const f = document.createElement('iframe'); f.title = box.getAttribute('aria-label') || 'HerkezNerde';
    if (!interactive) f.tabIndex = -1;
    f.className = interactive ? 'live-in' : '';
    box.appendChild(f);
    const fit = () => {
      const s = box.clientWidth / W;
      f.style.width = W + 'px'; f.style.height = (box.clientHeight / s) + 'px';
      f.style.transform = `scale(${s})`;
    };
    f.addEventListener('load', () => {
      try { const d = f.contentDocument, st = d.createElement('style'); st.textContent = HIDE; d.head.appendChild(st); } catch (e) {}
    }, { once: true });
    const [q, hash] = box.dataset.src.split('#');
    f.src = APP + q + '&emb=sunum1' + (hash ? '#' + hash : '');
    fit();
    box._fit = fit;
  }
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    const b = e.target;
    if (e.isIntersecting && !b._on) { b._on = true; setup(b); }
    else if (!e.isIntersecting && b._on) { b._on = false; b.innerHTML = ''; }
  }), { rootMargin: '700px 0px' });
  document.querySelectorAll('.imac-scroll, .imac-live').forEach((b) => io.observe(b));
  addEventListener('resize', () => document.querySelectorAll('.imac-scroll, .imac-live').forEach((b) => b._fit && b._fit()));
})();

// Phone tour (old deck slide 23): one slide, steps 1–5 (data-step, set by the slide controller).
//  1 · the map is dragged so the user's profile pin (in Akyaka) is in view, and it is marked
//  2 · every venue POI on screen gets a ring
//  3 · the app's filter panel opens
//  4 · the app's assistant panel opens
//  5 · Lemongrass Cafe's page slides in and reads slowly down
(function () {
  const sec = document.getElementById('harita-mobil');
  if (!sec) return;
  const steps = Array.from(sec.querySelectorAll('.tour-step'));
  const screen = sec.querySelector('.iphone-screen'), spot = sec.querySelector('.tour-spot');
  const mapBox = sec.querySelector('.tour-map'), detailBox = sec.querySelector('.tour-detail');
  const rings = document.createElement('div'); rings.className = 'tour-rings'; screen.appendChild(rings);
  const BAR = 50, W = 390;
  let step = 0, panned = false, timer = null;
  const frame = (box) => box.querySelector('iframe');
  const app = () => { const f = frame(mapBox); try { return f && f.contentDocument && f.contentDocument.querySelector('.tabbar') ? { f, d: f.contentDocument, w: f.contentWindow } : null; } catch (e) { return null; } };
  const terrain = (a) => { const t = a.d.querySelector('iframe'); try { return t && t.contentDocument && t.contentDocument.querySelector('canvas') ? { f: t, d: t.contentDocument, w: t.contentWindow } : null; } catch (e) { return null; } };
  const S = () => screen.clientWidth / W;
  const place = (el, r, pad) => { const s = S(); el.style.left = (r.left * s - pad) + 'px'; el.style.top = (BAR * s + r.top * s - pad) + 'px'; el.style.width = (r.width * s + pad * 2) + 'px'; el.style.height = (r.height * s + pad * 2) + 'px'; };

  // drag the 3D map (as a finger would) so Akyaka and the user's pin come into view
  async function pan(t) {
    if (panned) return; panned = true;
    const c = t.d.querySelector('canvas');
    const fire = (type, x, y) => c.dispatchEvent(new t.w.PointerEvent(type, { pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: type === 'pointerup' ? 0 : 1 }));
    fire('pointerdown', 195, 400);
    for (let k = 1; k <= 15; k++) { fire('pointermove', 195 + 210 * k / 15, 400 + 230 * k / 15); await new Promise((r) => setTimeout(r, 16)); }
    fire('pointerup', 405, 630);
    await new Promise((r) => setTimeout(r, 900));
  }
  function panelsFor(n, a) {
    const fbtn = a.d.getElementById('filterBtn');
    if (fbtn) { const open = fbtn.getAttribute('aria-expanded') === 'true'; if ((n === 3) !== open) fbtn.click(); }
    const abtn = a.d.querySelector('.tabbar [data-nav="assistant"]');
    if (abtn) { const open = abtn.getAttribute('aria-expanded') === 'true'; if ((n === 4) !== open) abtn.click(); }
  }
  async function render() {
    steps.forEach((li) => li.classList.toggle('on', +li.dataset.s === step));
    sec.classList.toggle('show-detail', step === 5);
    clearInterval(timer);
    spot.classList.remove('on'); rings.replaceChildren();
    const a = app();
    if (a) panelsFor(step, a);
    if (!a || step < 1) return;
    const t = terrain(a);
    if (t && step <= 2) await pan(t);
    if (step === 1 && t) {
      const you = t.d.querySelector('.venue-pin-you');
      if (you && getComputedStyle(you).display !== 'none') {
        const r = you.getBoundingClientRect(), fr = t.f.getBoundingClientRect();
        place(spot, { left: fr.left + r.left, top: fr.top + r.top, width: r.width, height: r.height }, 10);
        spot.classList.add('on', 'round');
      }
    }
    if (step === 2) {
      spot.classList.remove('round');
      const vw = a.d.documentElement.clientWidth, vh = a.d.documentElement.clientHeight;
      Array.from(a.d.querySelectorAll('.leaflet-marker-icon.maplogo')).forEach((m) => {
        const r = m.getBoundingClientRect();
        if (r.width && r.left > 0 && r.right < vw && r.top > 80 && r.bottom < vh - 100) { const ring = document.createElement('i'); place(ring, r, 4); rings.appendChild(ring); }
      });
    }
    if (step === 5) {
      const f = frame(detailBox); if (!f) return;
      const w = f.contentWindow; let y = 0, dir = 1;
      try { w.scrollTo(0, 0); } catch (e) { return; }
      timer = setInterval(() => {
        const max = w.document.documentElement.scrollHeight - w.innerHeight;
        y += dir * 1.2; if (y >= Math.min(max, 2600)) dir = -1; if (y <= 0) dir = 1;
        w.scrollTo(0, y);
      }, 16);
    }
  }
  // the slide's in-slide step (data-step, set by the slide controller) picks the step
  const sync = () => { step = sec.classList.contains('is-active') ? Math.max(1, +sec.dataset.step || 1) : 0; steps.forEach((li) => li.classList.toggle('seen', +li.dataset.s < step)); render(); };
  new MutationObserver(sync).observe(sec, { attributes: true, attributeFilter: ['data-step', 'class'] });
  steps.forEach((li) => li.addEventListener('click', () => { sec.dataset.step = li.dataset.s; }));
  // the live map needs a few seconds before its pins can be found: try again until they are marked
  setInterval(() => { if ((step === 1 && !spot.classList.contains('on')) || (step === 2 && !rings.children.length)) render(); }, 1500);
})();


// Assistant: the conversation plays each time the phone comes into view — the question, a typing
// indicator before each answer, venue cards in between.
(function () {
  const app = document.getElementById('aiApp');
  if (!app) return;
  const items = Array.from(app.querySelectorAll('.ai-item')), typing = app.querySelector('.ai-typing'), feed = app.querySelector('.ai-feed');
  let timers = [];
  const reset = () => { timers.forEach(clearTimeout); timers = []; items.forEach((e) => e.classList.remove('on')); typing.classList.remove('on'); };
  function play() {
    reset();
    let at = 500;
    items.forEach((el) => {
      if (el.hasAttribute('data-think')) {
        timers.push(setTimeout(() => { feed.appendChild(typing); typing.classList.add('on'); }, at + 200));
        at += 1600;
      } else at += 650;
      timers.push(setTimeout(() => { typing.classList.remove('on'); el.classList.add('on'); }, at));
    });
  }
  new IntersectionObserver((e) => { if (e[0].isIntersecting) play(); else reset(); }, { threshold: 0.5 }).observe(app);
})();

// Akyaka Social: once the live map has loaded, open the chat composer and type a sample message (not sent)
(function () {
  const box = document.querySelector('.social-live');
  if (!box) return;
  const MSG = 'Yogadan sonra Lemongrass’ta kahveye kim geliyor? ☕';
  let done = false;
  const tick = setInterval(() => {
    if (done) return clearInterval(tick);
    const f = box.querySelector('iframe'); if (!f) return;
    let d; try { d = f.contentDocument; } catch (e) { return clearInterval(tick); }
    const btn = d && d.querySelector('.tabbar [data-nav="chat"]');
    if (!btn || !d.querySelector('.leaflet-container')) return;
    if (btn.getAttribute('aria-expanded') !== 'true') btn.click();
    const input = d.querySelector('#chatComposer input');
    if (!input) return;
    const set = Object.getOwnPropertyDescriptor(f.contentWindow.HTMLInputElement.prototype, 'value').set;
    let i = 0;
    done = true;
    const type = setInterval(() => {
      i++; set.call(input, MSG.slice(0, i)); input.dispatchEvent(new f.contentWindow.Event('input', { bubbles: true }));
      if (i >= MSG.length) clearInterval(type);
    }, 55);
  }, 1000);
})();


// Slides: every section is one slide. → ↓ space / PageDown and ← ↑ / PageUp move between them, as do the
// mouse wheel and a swipe; a slide taller than the screen scrolls first and moves on at its end.
// The address keeps the slide (#problem …), and the top bar's links jump to a slide.
(function () {
  const slides = Array.from(document.querySelectorAll('main > .sec'));
  const bar = document.getElementById('topbar'), links = Array.from(bar.querySelectorAll('.topbar-links a'));
  const count = document.getElementById('deckCount'), prog = document.getElementById('deckBar');
  let cur = -1, lock = 0;
  function go(i, back) {
    i = Math.max(0, Math.min(slides.length - 1, i));
    if (i === cur) return;
    if (cur >= 0) slides[cur].classList.remove('is-active', 'back');
    cur = i;
    const s = slides[i];
    if (s.dataset.steps) s.dataset.step = back ? s.dataset.steps : 1;
    s.classList.toggle('back', !!back);
    s.classList.add('is-active');
    s.scrollTop = back ? s.scrollHeight : 0;
    s.querySelectorAll('.reveal').forEach((el) => el.classList.add('in'));
    bar.classList.toggle('on', i > 0);
    // the link of this slide, or of the last section before it that has a link
    let k = -1;
    for (let j = i; j >= 0 && k < 0; j--) k = links.findIndex((a) => a.getAttribute('href') === '#' + slides[j].id);
    links.forEach((a, n) => a.classList.toggle('on', n === k));
    count.textContent = (i + 1) + ' / ' + slides.length;
    prog.style.width = ((i + 1) / slides.length * 100) + '%';
    if (s.id) history.replaceState(null, '', '#' + s.id);
  }
  // a slide with data-steps="n" walks through its steps (data-step 1…n) before moving on
  const stepOf = (s) => +s.dataset.step || 1;
  const next = () => { const s = slides[cur], n = +s.dataset.steps || 0; if (n && stepOf(s) < n) s.dataset.step = stepOf(s) + 1; else go(cur + 1); };
  const prev = () => { const s = slides[cur], n = +s.dataset.steps || 0; if (n && stepOf(s) > 1) s.dataset.step = stepOf(s) - 1; else go(cur - 1, true); };
  const atEnd = (s, dir) => dir > 0 ? s.scrollTop + s.clientHeight >= s.scrollHeight - 2 : s.scrollTop <= 2;

  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || /input|textarea/i.test(e.target.tagName)) return;
    const s = slides[cur];
    if (['ArrowRight', 'PageDown', ' '].includes(e.key) || e.key === 'ArrowDown') {
      if (e.key === 'ArrowDown' && !atEnd(s, 1)) return;          // let the slide scroll
      e.preventDefault(); next();
    } else if (['ArrowLeft', 'PageUp'].includes(e.key) || e.key === 'ArrowUp') {
      if (e.key === 'ArrowUp' && !atEnd(s, -1)) return;
      e.preventDefault(); prev();
    } else if (e.key === 'Home') go(0); else if (e.key === 'End') go(slides.length - 1);
  });
  // wheel: scroll inside a tall slide first; at its edge, one gesture moves one slide
  let acc = 0, accT = 0;
  addEventListener('wheel', (e) => {
    const s = slides[cur], dir = Math.sign(e.deltaY);
    if (!dir) return;
    if (!atEnd(s, dir)) { acc = 0; return; }
    const now = Date.now();
    if (now < lock) return;
    if (now - accT > 300) acc = 0;
    accT = now; acc += e.deltaY;
    if (Math.abs(acc) > 60) { acc = 0; lock = now + 900; dir > 0 ? next() : prev(); }
  }, { passive: true });
  let ty = null, tTop = 0;
  addEventListener('touchstart', (e) => { ty = e.touches[0].clientY; tTop = slides[cur].scrollTop; }, { passive: true });
  addEventListener('touchend', (e) => {
    if (ty == null) return;
    const dy = ty - e.changedTouches[0].clientY, s = slides[cur]; ty = null;
    if (Math.abs(dy) < 60 || s.scrollTop !== tTop && !atEnd(s, Math.sign(dy))) return;
    if (atEnd(s, Math.sign(dy))) dy > 0 ? next() : prev();
  }, { passive: true });
  // links to a slide (#id) jump to it
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    const i = slides.findIndex((s) => '#' + s.id === a.getAttribute('href'));
    if (i >= 0) { e.preventDefault(); go(i, i < cur); }
  });
  const fromHash = slides.findIndex((s) => '#' + s.id === location.hash);
  go(fromHash >= 0 ? fromHash : 0);
  window.goSlide = go;
})();
