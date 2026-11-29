// HerkezNerde single-page presentation: scroll reveals, the top bar, and the live app in the iPhone.
(function () {
  // Reveal sections as they scroll into view
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

  // Top bar appears once the cover is scrolled past; the current section's link is highlighted
  const bar = document.getElementById('topbar');
  const links = Array.from(bar.querySelectorAll('.topbar-links a'));
  const secs = links.map((a) => document.querySelector(a.getAttribute('href')));
  const onScroll = () => {
    bar.classList.toggle('on', scrollY > innerHeight * 0.6);
    let cur = -1;
    secs.forEach((s, i) => { if (s && s.getBoundingClientRect().top < innerHeight * 0.45) cur = i; });
    links.forEach((a, i) => a.classList.toggle('on', i === cur));
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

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
