import{r as g,j as u}from"./react-ByYNseWY.js";import{a5 as w,a6 as z,L as f,t as j}from"./index-rPlMKAlB.js";import{a as q,h as C}from"./heritage-D1vdzig1.js";import{V as A}from"./VenueMapBackdrop-BXSF8PWA.js";const s=t=>String(t??"").replace(/[&<>"]/g,a=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[a]),H={tombs:'<path d="M3 9.5 12 4l9 5.5z"/><path d="M4 10.5h16v1.6H4zM5.6 13h1.8v5.4H5.6zM9.4 13h1.8v5.4H9.4zM12.8 13h1.8v5.4h-1.8zM16.6 13h1.8v5.4h-1.8zM3.4 19.2h17.2V21H3.4z"/>',castle:'<path d="M3 21V8h2v2h2V8h2v2h1V4h1.4v1.6h1.2V4H14v6h1V8h2v2h2V8h2v13h-7v-4.2a2 2 0 0 0-4 0V21z"/>'},V=(t,a="")=>`<svg class="hx-hex" viewBox="0 0 100 115" aria-hidden="true"><polygon points="50,2 98,29.5 98,85.5 50,113 2,85.5 2,29.5" class="hx-hex-edge"/><polygon points="50,9 92,33 92,82 50,106 8,82 8,33" class="hx-hex-fill"/><g transform="translate(26 ${a?22:31}) scale(2)" class="hx-hex-icon">${H[t]}</g>${a?`<text x="50" y="86" text-anchor="middle" class="hx-hex-label">${s(a)}</text>`:""}</svg>`,F='<span class="msym dir-ic" aria-hidden="true">turn_right</span><svg class="dir-map" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 20.4615L9 18.3615L4.69625 20.0268C4.40142 20.1409 4.12833 20.1083 3.877 19.9288C3.62567 19.7493 3.5 19.5038 3.5 19.1923V6.077C3.5 5.8795 3.55292 5.70225 3.65875 5.54525C3.76442 5.38825 3.91283 5.2745 4.104 5.204L9 3.5385L15 5.6385L19.3038 3.97325C19.5986 3.85908 19.8717 3.88692 20.123 4.05675C20.3743 4.22658 20.5 4.46408 20.5 4.76925V17.9615C20.5 18.1653 20.4423 18.3442 20.327 18.498C20.2115 18.6518 20.0551 18.764 19.8577 18.8345L15 20.4615ZM14.25 18.627V6.927L9.75 5.35375V17.0538L14.25 18.627ZM15.75 18.627L19 17.55V5.7L15.75 6.927V18.627ZM5 18.3L8.25 17.0538V5.35375L5 6.45V18.3Z" fill="currentColor"/></svg>';function _(t){const a=f==="en"&&t.en?t.en:t.tr,i=f==="en"?t.topic.en:t.topic.tr,h=`?route=${encodeURIComponent(`tarihi:${t.id}`)}#harita`,c=j("getDirections"),d=e=>s(e).split(" ").map((l,$)=>`<span class="lw" style="--d:${$*60}ms">${l}</span>`).join(" "),p=e=>s(C(t.id,e));return`
  <header class="vhead">
    <a class="back" href="./" data-i18n="back">‹ Venues</a>
    <div class="vtitle">
      <a class="vback-ic" href="./" data-i18n-aria="back" aria-label="Venues"><span class="msym" aria-hidden="true">arrow_back_ios_new</span></a>
      <span class="vlogo hx-vlogo">${V(t.icon)}</span>
      <div>
        <div class="vname"><h1>${s(t.name)}</h1></div>
        <p class="vhours hx-tagline"><span>${s(i)}</span></p>
      </div>
      <a class="directions" href="${h}" aria-label="${s(c)}">${F}<span data-i18n="getDirections">${s(c)}</span></a>
    </div>
  </header>
  <section id="tab-landing" class="landing heritage" role="tabpanel">
    <section class="lp-sec lp-hero hx-hero">
      <div class="lp-hero-tx">
        <p class="lp-kicker hx-tag">${V(t.icon)}${s(i)}</p>
        <div class="lp-titlerow"><h2 class="lp-title">${d(a.title)}</h2></div>
        <p class="lp-sub reveal">${s(a.intro)}</p>
      </div>
      ${t.hero?`<figure class="hx-hero-art reveal"><img src="${p(t.hero)}" alt="${s(t.name)}" data-speed="0.06"></figure>`:""}
    </section>
    <section class="lp-sec lp-story">
      <p class="lp-lead reveal">${s(a.historyLead)}</p>
      ${a.history.map((e,l)=>`<p class="lp-body reveal" style="--d:${l*120}ms">${s(e)}</p>`).join("")}
      ${t.photos.length?`<div class="lp-gallery hx-gallery">${t.photos.map((e,l)=>e.src?`<figure class="reveal" style="--d:${l*80}ms"><img src="${p(e.src)}" alt="${s(e.alt)}" loading="lazy" data-speed="${(l%3-1)*.06}">${e.credit?`<figcaption>${s(e.credit)}${e.license?` · ${s(e.license)}`:""}</figcaption>`:""}</figure>`:`<figure class="reveal hx-slot" style="--d:${l*80}ms"><span class="msym" aria-hidden="true">add_photo_alternate</span><span>${s(e.alt)}</span></figure>`).join("")}</div>`:""}
      ${a.more.map((e,l)=>`<p class="lp-body reveal" style="--d:${l*120}ms">${s(e)}</p>`).join("")}
    </section>
    <section class="lp-sec lp-num-sec">
      <h3 class="lp-h reveal">${s(a.statsTitle)}</h3>
      <div class="lp-stats">${a.stats.map((e,l)=>`<div class="lp-stat reveal" style="--d:${l*90}ms"><div class="lp-stat-tx"><b data-count="${s(e.value)}">${s(e.value)}</b><span>${s(e.label)}</span></div></div>`).join("")}</div>
    </section>
    <section class="lp-sec lp-outro">
      <div class="lp-outro-bg" data-speed="0.2" aria-hidden="true"></div>
      <h3 class="lp-outro-title reveal">${s(a.ctaTitle)}</h3>
      <p class="reveal">${s(a.cta)}</p>
      ${a.visit?`<p class="reveal lp-punch">${s(a.visit)}</p>`:""}
      <a class="lp-cta reveal" href="${h}"><span class="msym" aria-hidden="true">directions</span><span class="lp-cta-tx">${s(c)}</span></a>
    </section>
  </section>
  <footer class="hx-credits">
    ${t.photos.some(e=>e.src&&e.credit)?`<p>${f==="en"?"Photos":"Fotoğraflar"}: ${t.photos.filter(e=>e.src&&e.credit).map(e=>e.source?`<a href="${s(e.source)}" target="_blank" rel="noopener">${s(e.credit)}</a>`:s(e.credit)).join(", ")}</p>`:""}
    <p>${f==="en"?"Sources":"Kaynaklar"}: ${t.sources.map(e=>`<a href="${s(e.url)}" target="_blank" rel="noopener">${s(e.label)}</a>`).join(" · ")}</p>
  </footer>`}function I(t){var b;const a=[],i=r=>{const n=(r.dataset.count||"").match(/^(\D*)(\d[\d.]*)(.*)$/);if(!n)return;const o=n[2].replace(/\./g,""),m=+o,v=n[2].includes("."),y=performance.now(),E=x=>v?x.toLocaleString("tr-TR"):String(x),L=x=>{const S=Math.min(1,(x-y)/900),M=1-Math.pow(1-S,3);r.textContent=n[1]+E(Math.round(m*M))+n[3],S<1&&requestAnimationFrame(L)};requestAnimationFrame(L)},h=new IntersectionObserver(r=>r.forEach(n=>{if(!n.isIntersecting)return;const o=n.target;o.classList.add("in"),o.querySelectorAll("[data-count]").forEach(i),o.classList.contains("lp-gallery")&&o.querySelectorAll("figure").forEach(m=>m.classList.add("in")),h.unobserve(o)}),{threshold:.18});t.querySelectorAll(".lp-sec").forEach((r,n)=>{r.classList.add("fx"),r.style.zIndex=String(n+1)}),t.querySelectorAll(".reveal, .lp-sec, .lp-gallery, .lp-stat").forEach(r=>h.observe(r)),a.push(()=>h.disconnect());const c=[...t.querySelectorAll("[data-speed]")];let d=0;const p=()=>{d=0;const r=innerHeight;for(const v of c){const y=v.parentElement.getBoundingClientRect();v.style.transform=`translate3d(0, ${(y.top+y.height/2-r/2)*-+v.dataset.speed}px, 0)`}const n=document.body,o=document.querySelector(".vhead .back"),m=o!=null&&o.offsetHeight?o.offsetHeight+parseFloat(getComputedStyle(o.parentElement).paddingTop):0;n.style.setProperty("--back-row",`${m}px`),n.classList.toggle("vhead-scrolled",scrollY>4),n.classList.toggle("vhead-compact",scrollY>m-8)},e=()=>{d||(d=requestAnimationFrame(p))};addEventListener("scroll",e,{passive:!0}),addEventListener("resize",e),a.push(()=>{removeEventListener("scroll",e),removeEventListener("resize",e),cancelAnimationFrame(d)});const l=t.querySelector(".vhead");if(l){const r=new ResizeObserver(()=>document.body.style.setProperty("--vhead-h",`${l.offsetHeight}px`));r.observe(l),a.push(()=>r.disconnect())}const $=()=>{const r=t.querySelector(".lp-title"),n=t.querySelector(".lp-sub");r&&(r.style.maxWidth="none",r.style.width="100%",r.style.textWrap="balance"),n&&(n.style.maxWidth="100%",n.style.setProperty("font-size","13px","important"))};return $(),(b=document.fonts)==null||b.ready.then($),requestAnimationFrame(()=>{var r;p(),(r=t.querySelector(".lp-title"))==null||r.classList.add("in")}),()=>a.forEach(r=>r())}let k=!1;function B({id:t,sharedMap:a=!1}){const[i,h]=g.useState(void 0),c=g.useRef(null);return g.useEffect(()=>{let d=!0;return q(t).then(p=>{d&&h(p)}),()=>{d=!1}},[t]),g.useLayoutEffect(()=>(document.body.classList.add("venue-mounted","has-landing","on-landing","heritage-page"),()=>{document.body.classList.remove("venue-mounted","has-landing","on-landing","heritage-page","vhead-scrolled","vhead-compact"),document.title="herkez nerde?! · Akyaka"}),[]),g.useLayoutEffect(()=>{if(!(!i||!c.current))return c.current.innerHTML=_(i),document.title=`${i.name} · herkez nerde?!`,w(),k||(k=!0,z()),I(c.current)},[i]),u.jsxs(u.Fragment,{children:[!a&&u.jsx(A,{}),u.jsx("main",{ref:c,className:"venuepage venue-slide-in heritagepage",children:i===null&&u.jsxs("header",{className:"vhead",children:[u.jsx("a",{className:"back",href:"./",children:"‹"}),u.jsx("p",{className:"hx-missing",children:f==="en"?"This place could not be found.":"Bu tarihi yer bulunamadı."})]})})]})}export{B as default};
