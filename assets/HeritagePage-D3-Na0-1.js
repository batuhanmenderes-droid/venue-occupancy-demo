import{r as v,j as u}from"./react-ByYNseWY.js";import{a9 as C,a7 as j,a8 as q,L as f,t as A,aa as V,ab as I,ac as _}from"./index-BvCecP0v.js";import{V as F}from"./VenueMapBackdrop-CFeTwZTf.js";const t=s=>String(s??"").replace(/[&<>"]/g,a=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[a]),H=I,M=(s,a="")=>`<svg class="hx-hex" viewBox="0 0 100 115" aria-hidden="true"><polygon points="50,2 98,29.5 98,85.5 50,113 2,85.5 2,29.5" class="hx-hex-edge"/><polygon points="50,9 92,33 92,82 50,106 8,82 8,33" class="hx-hex-fill"/><g transform="translate(26 ${a?22:31}) scale(2)" class="hx-hex-icon">${H[s]}</g>${a?`<text x="50" y="86" text-anchor="middle" class="hx-hex-label">${t(a)}</text>`:""}</svg>`,z='<span class="msym dir-ic" aria-hidden="true">turn_right</span><svg class="dir-map" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 20.4615L9 18.3615L4.69625 20.0268C4.40142 20.1409 4.12833 20.1083 3.877 19.9288C3.62567 19.7493 3.5 19.5038 3.5 19.1923V6.077C3.5 5.8795 3.55292 5.70225 3.65875 5.54525C3.76442 5.38825 3.91283 5.2745 4.104 5.204L9 3.5385L15 5.6385L19.3038 3.97325C19.5986 3.85908 19.8717 3.88692 20.123 4.05675C20.3743 4.22658 20.5 4.46408 20.5 4.76925V17.9615C20.5 18.1653 20.4423 18.3442 20.327 18.498C20.2115 18.6518 20.0551 18.764 19.8577 18.8345L15 20.4615ZM14.25 18.627V6.927L9.75 5.35375V17.0538L14.25 18.627ZM15.75 18.627L19 17.55V5.7L15.75 6.927V18.627ZM5 18.3L8.25 17.0538V5.35375L5 6.45V18.3Z" fill="currentColor"/></svg>';function N(s){const a=f==="en"&&s.en?s.en:s.tr,i=f==="en"?s.topic.en:s.topic.tr,p=`?route=${encodeURIComponent(`tarihi:${s.id}`)}#harita`,c=A("getDirections"),d=e=>t(e).split(" ").map((l,$)=>`<span class="lw" style="--d:${$*60}ms">${l}</span>`).join(" "),h=e=>t(_(s.id,e));return`
  <header class="vhead">
    <a class="back" href="./" data-i18n="back">‹ Venues</a>
    <div class="vtitle">
      <a class="vback-ic" href="./" data-i18n-aria="back" aria-label="Venues"><span class="msym" aria-hidden="true">arrow_back_ios_new</span></a>
      <span class="vlogo hx-vlogo">${V(s.icon)}</span>
      <div>
        <div class="vname"><h1>${t(s.name)}</h1></div>
        <p class="vhours hx-tagline"><span>${t(i)}</span></p>
      </div>
      <a class="directions" href="${p}" aria-label="${t(c)}">${z}<span data-i18n="getDirections">${t(c)}</span></a>
    </div>
  </header>
  <section id="tab-landing" class="landing heritage" role="tabpanel">
    <section class="lp-sec lp-hero hx-hero">
      <div class="lp-hero-tx">
        <p class="lp-kicker hx-tag">${M(s.icon)}${t(i)}</p>
        <div class="lp-titlerow"><h2 class="lp-title">${d(a.title)}</h2></div>
        <p class="lp-sub reveal">${t(a.intro)}</p>
      </div>
      ${s.hero?`<figure class="hx-hero-art reveal"><img src="${h(s.hero)}" alt="${t(s.name)}" data-speed="0.06"></figure>`:""}
    </section>
    <section class="lp-sec lp-story">
      <p class="lp-lead reveal">${t(a.historyLead)}</p>
      ${a.history.map((e,l)=>`<p class="lp-body reveal" style="--d:${l*120}ms">${t(e)}</p>`).join("")}
      ${s.photos.length?`<div class="lp-gallery hx-gallery">${s.photos.map((e,l)=>e.src?`<figure class="reveal" style="--d:${l*80}ms"><img src="${h(e.src)}" alt="${t(e.alt)}" loading="lazy" data-speed="${(l%3-1)*.06}">${e.credit?`<figcaption>${t(e.credit)}${e.license?` · ${t(e.license)}`:""}</figcaption>`:""}</figure>`:`<figure class="reveal hx-slot" style="--d:${l*80}ms"><span class="msym" aria-hidden="true">add_photo_alternate</span><span>${t(e.alt)}</span></figure>`).join("")}</div>`:""}
      ${a.more.map((e,l)=>`<p class="lp-body reveal" style="--d:${l*120}ms">${t(e)}</p>`).join("")}
    </section>
    <section class="lp-sec lp-num-sec">
      <h3 class="lp-h reveal">${t(a.statsTitle)}</h3>
      <div class="lp-stats">${a.stats.map((e,l)=>`<div class="lp-stat reveal" style="--d:${l*90}ms"><div class="lp-stat-tx"><b data-count="${t(e.value)}">${t(e.value)}</b><span>${t(e.label)}</span></div></div>`).join("")}</div>
    </section>
    <section class="lp-sec lp-outro">
      <div class="lp-outro-bg" data-speed="0.2" aria-hidden="true"></div>
      <h3 class="lp-outro-title reveal">${t(a.ctaTitle)}</h3>
      <p class="reveal">${t(a.cta)}</p>
      ${a.visit?`<p class="reveal lp-punch">${t(a.visit)}</p>`:""}
      <a class="lp-cta reveal" href="${p}"><span class="msym" aria-hidden="true">directions</span><span class="lp-cta-tx">${t(c)}</span></a>
    </section>
  </section>
  <footer class="hx-credits">
    ${s.photos.some(e=>e.src&&e.credit)?`<p>${f==="en"?"Photos":"Fotoğraflar"}: ${s.photos.filter(e=>e.src&&e.credit).map(e=>e.source?`<a href="${t(e.source)}" target="_blank" rel="noopener">${t(e.credit)}</a>`:t(e.credit)).join(", ")}</p>`:""}
    <p>${f==="en"?"Sources":"Kaynaklar"}: ${s.sources.map(e=>`<a href="${t(e.url)}" target="_blank" rel="noopener">${t(e.label)}</a>`).join(" · ")}</p>
  </footer>`}function R(s){var b;const a=[],i=r=>{const n=(r.dataset.count||"").match(/^(\D*)(\d[\d.]*)(.*)$/);if(!n)return;const o=n[2].replace(/\./g,""),m=+o,g=n[2].includes("."),y=performance.now(),E=x=>g?x.toLocaleString("tr-TR"):String(x),L=x=>{const S=Math.min(1,(x-y)/900),w=1-Math.pow(1-S,3);r.textContent=n[1]+E(Math.round(m*w))+n[3],S<1&&requestAnimationFrame(L)};requestAnimationFrame(L)},p=new IntersectionObserver(r=>r.forEach(n=>{if(!n.isIntersecting)return;const o=n.target;o.classList.add("in"),o.querySelectorAll("[data-count]").forEach(i),o.classList.contains("lp-gallery")&&o.querySelectorAll("figure").forEach(m=>m.classList.add("in")),p.unobserve(o)}),{threshold:.18});s.querySelectorAll(".lp-sec").forEach((r,n)=>{r.classList.add("fx"),r.style.zIndex=String(n+1)}),s.querySelectorAll(".reveal, .lp-sec, .lp-gallery, .lp-stat").forEach(r=>p.observe(r)),a.push(()=>p.disconnect());const c=[...s.querySelectorAll("[data-speed]")];let d=0;const h=()=>{d=0;const r=innerHeight;for(const g of c){const y=g.parentElement.getBoundingClientRect();g.style.transform=`translate3d(0, ${(y.top+y.height/2-r/2)*-+g.dataset.speed}px, 0)`}const n=document.body,o=document.querySelector(".vhead .back"),m=o!=null&&o.offsetHeight?o.offsetHeight+parseFloat(getComputedStyle(o.parentElement).paddingTop):0;n.style.setProperty("--back-row",`${m}px`),n.classList.toggle("vhead-scrolled",scrollY>4),n.classList.toggle("vhead-compact",scrollY>m-8)},e=()=>{d||(d=requestAnimationFrame(h))};addEventListener("scroll",e,{passive:!0}),addEventListener("resize",e),a.push(()=>{removeEventListener("scroll",e),removeEventListener("resize",e),cancelAnimationFrame(d)});const l=s.querySelector(".vhead");if(l){const r=new ResizeObserver(()=>document.body.style.setProperty("--vhead-h",`${l.offsetHeight}px`));r.observe(l),a.push(()=>r.disconnect())}const $=()=>{const r=s.querySelector(".lp-title"),n=s.querySelector(".lp-sub");r&&(r.style.maxWidth="none",r.style.width="100%",r.style.textWrap="balance"),n&&(n.style.maxWidth="100%",n.style.setProperty("font-size","13px","important"))};return $(),(b=document.fonts)==null||b.ready.then($),requestAnimationFrame(()=>{var r;h(),(r=s.querySelector(".lp-title"))==null||r.classList.add("in")}),()=>a.forEach(r=>r())}let k=!1;function O({id:s,sharedMap:a=!1}){const[i,p]=v.useState(void 0),c=v.useRef(null);return v.useEffect(()=>{let d=!0;return C(s).then(h=>{d&&p(h)}),()=>{d=!1}},[s]),v.useLayoutEffect(()=>(document.body.classList.add("venue-mounted","has-landing","on-landing","heritage-page"),()=>{document.body.classList.remove("venue-mounted","has-landing","on-landing","heritage-page","vhead-scrolled","vhead-compact"),document.title="herkez nerde?! · Akyaka"}),[]),v.useLayoutEffect(()=>{if(!(!i||!c.current))return c.current.innerHTML=N(i),document.title=`${i.name} · herkez nerde?!`,j(),k||(k=!0,q()),R(c.current)},[i]),u.jsxs(u.Fragment,{children:[!a&&u.jsx(F,{}),u.jsx("main",{ref:c,className:"venuepage venue-slide-in heritagepage",children:i===null&&u.jsxs("header",{className:"vhead",children:[u.jsx("a",{className:"back",href:"./",children:"‹"}),u.jsx("p",{className:"hx-missing",children:f==="en"?"This place could not be found.":"Bu tarihi yer bulunamadı."})]})})]})}export{O as default};
