// Turist deneyimi slide: a low-poly 3D island (three.js) with five places of a day in Akyaka. A tourist
// walks a path to them in order (morning café → kite beach → historic site → meyhane → night club) while
// the light moves from morning to night; the path draws itself behind the tourist. Everything is built
// from simple flat-shaded shapes here. The scene renders only while its slide is on screen.
import * as THREE from 'three';

const sec = document.getElementById('turist');
const canvas = document.getElementById('touristCanvas');
if (sec && canvas) {
  let started = false;
  const tryStart = () => { if (!started && sec.classList.contains('is-active')) { started = true; init(); } };
  new MutationObserver(tryStart).observe(sec, { attributes: true, attributeFilter: ['class'] });
  tryStart();
}

function init() {
  const stage = canvas.parentElement, pinsBox = document.getElementById('touristPins');
  const steps = Array.from(document.querySelectorAll('#touristSteps li'));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 2, 0.1, 200);

  // ---- materials (flat shaded = low poly) ----
  const M = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...extra });
  const mat = {
    grass: M(0x8fb35a), grassDark: M(0x6f9a45), sand: M(0xe8cf94), rock: M(0xc9bba6), rockDark: M(0xa8998a),
    water: M(0x3aa6b8, { roughness: 0.35, transparent: true, opacity: 0.92 }), trunk: M(0x7a5135),
    leaf: M(0x5f8f3a), leafDark: M(0x3f6e2c), cypress: M(0x2f5a2c), white: M(0xf3efe6), stone: M(0xe6d3ae),
    roofRed: M(0xc0603a), wood: M(0x9a6b45), blue: M(0x3c6fb5), yellow: M(0xffc800), pink: M(0xff2d6f),
    dark: M(0x2a2530), path: M(0xf1e2bd), skin: M(0xf0c29a), shirt: M(0xff8a3d), shorts: M(0x2f6fb0),
    cap: M(0xffc800), bag: M(0x4b8a5a),
  };
  const glow = (color) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0, flatShading: true });
  const night = [];  // emissive materials that light up at night: [material, strength]

  const add = (geo, m, x = 0, y = 0, z = 0, parent = scene) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
  // Low-poly roughness: every vertex is pushed a little. The push depends only on the vertex's position, so
  // vertices that three.js duplicates (cap centres, seams) move together and the surface stays closed.
  const hash = (x, y, z, k) => { const s = Math.sin(Math.round(x * 100) * 12.9898 + Math.round(y * 100) * 78.233 + Math.round(z * 100) * 37.719 + k * 4.1) * 43758.5453; return s - Math.floor(s) - .5; };
  const jitter = (geo, a) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x + hash(x, y, z, 1) * a, y + hash(x, y, z, 2) * a, z + hash(x, y, z, 3) * a); } geo.computeVertexNormals(); return geo; };
  const rock = (x, z, s = 1, m = mat.rock, y = 0) => { const r = add(jitter(new THREE.IcosahedronGeometry(s, 0), s * .35), m, x, y + s * .45, z); r.scale.y = .7; r.rotation.y = Math.random() * 6; return r; };
  const pine = (x, z, s = 1) => { const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g); add(new THREE.CylinderGeometry(.08 * s, .12 * s, 1.2 * s, 5), mat.trunk, 0, .6 * s, 0, g); const c = add(jitter(new THREE.IcosahedronGeometry(.75 * s, 0), .25 * s), mat.leaf, 0, 1.45 * s, 0, g); c.scale.y = .55; return g; };
  const cypress = (x, z, s = 1) => add(jitter(new THREE.ConeGeometry(.28 * s, 1.9 * s, 6), .06 * s), mat.cypress, x, .95 * s, z);
  const bush = (x, z, s = .4) => { const b = add(jitter(new THREE.IcosahedronGeometry(s, 0), s * .3), mat.leafDark, x, s * .6, z); b.scale.y = .7; };

  // ---- island: grass on top, sand edge, sea on one side ----
  const R = 12;
  const island = add(jitter(new THREE.CylinderGeometry(R, R * 1.03, 1.2, 28, 1), .25), mat.grass, 0, -.6, 0);
  island.receiveShadow = true;
  const cliff = add(jitter(new THREE.CylinderGeometry(R * 1.02, R * .86, 2.2, 28, 2), .35), mat.rockDark, 0, -2.3, 0);
  const sea = add(jitter(new THREE.CylinderGeometry(15, 14.4, .4, 32), .3), mat.water, 0, -1.3, 0);  // a ring of sea; the island floats on black sea.receiveShadow = true;
  // sandy bay (kite beach) on the north-west edge
  const beach = add(jitter(new THREE.CylinderGeometry(4.2, 4.6, .3, 14), .12), mat.sand, -6.5, -.05, -6.2);
  const bay = add(new THREE.CylinderGeometry(3, 3.2, .3, 14), mat.water, -8.6, -.12, -8.4);

  // ---- 1 · morning café: house with awning, tables with umbrellas, a yoga mat ----
  const P1 = new THREE.Vector3(-7, 0, 3.5);
  { const g = new THREE.Group(); g.position.copy(P1); g.rotation.y = .5; scene.add(g);
    add(new THREE.BoxGeometry(2.2, 1.4, 1.6), mat.white, 0, .7, -.6, g);
    const roof = add(new THREE.ConeGeometry(1.75, .9, 4), mat.roofRed, 0, 1.85, -.6, g); roof.rotation.y = Math.PI / 4; roof.scale.z = .75;
    add(new THREE.BoxGeometry(2.3, .08, .7), mat.yellow, 0, 1.15, .45, g);
    for (const [x, z] of [[-.6, 1.1], [.7, 1.2]]) { add(new THREE.CylinderGeometry(.28, .28, .06, 8), mat.wood, x, .5, z, g); add(new THREE.CylinderGeometry(.03, .03, 1.2, 4), mat.wood, x, .6, z, g); add(new THREE.ConeGeometry(.55, .3, 8), mat.yellow, x, 1.25, z, g); }
    add(new THREE.BoxGeometry(.9, .03, .4), mat.pink, 1.6, .02, .3, g);  // yoga mat
    const cup = add(new THREE.CylinderGeometry(.09, .07, .12, 8), mat.white, -.6, .59, 1.1, g);
  }

  // ---- 2 · kite beach: sand, boards, a kite flying on a line ----
  const P2 = new THREE.Vector3(-5.4, .1, -5.2);
  const kite = new THREE.Group(); scene.add(kite);
  { const k = add(new THREE.OctahedronGeometry(.6, 0), mat.pink, 0, 0, 0, kite); k.scale.set(1.4, .25, 1); k.rotation.z = .3;
    add(new THREE.BoxGeometry(.25, .05, 1.1), mat.yellow, -6.8, .15, -5.4).rotation.y = .6;
    add(new THREE.BoxGeometry(.25, .05, 1.1), mat.blue, -7.3, .15, -5.0).rotation.y = .2;
    const um = add(new THREE.ConeGeometry(.6, .3, 8), mat.blue, -4.6, 1.25, -6.6); add(new THREE.CylinderGeometry(.03, .03, 1.2, 4), mat.wood, -4.6, .6, -6.6); }
  const kiteLineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  scene.add(new THREE.Line(kiteLineGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .6 })));
  const kiteAnchor = new THREE.Vector3(-7.6, .3, -7.3);

  // ---- 3 · historic site: rock hill with a temple-front rock tomb and columns ----
  const P3 = new THREE.Vector3(3.2, 0, -6.6);
  { const hill = add(jitter(new THREE.IcosahedronGeometry(2.6, 1), .5), mat.rock, 4.2, .6, -9.9); hill.scale.set(1.3, .8, .8);
    const g = new THREE.Group(); g.position.set(4, .2, -6.95); g.rotation.y = -.15; scene.add(g);
    add(new THREE.BoxGeometry(1.8, .18, .5), mat.stone, 0, .09, 0, g);
    for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(.09, .1, 1.1, 6), mat.stone, -.66 + i * .44, .73, 0, g);
    add(new THREE.BoxGeometry(1.9, .18, .55), mat.stone, 0, 1.36, 0, g);
    // pediment as a flat triangle prism
    const tri = new THREE.Shape([new THREE.Vector2(-.98, 0), new THREE.Vector2(.98, 0), new THREE.Vector2(0, .42)]);
    add(new THREE.ExtrudeGeometry(tri, { depth: .45, bevelEnabled: false }), mat.stone, 0, 1.45, -.22, g);
    add(new THREE.BoxGeometry(.4, .7, .05), mat.dark, 0, .55, -.2, g);
    // a smaller tomb to the side and a stone stair
    const g2 = new THREE.Group(); g2.position.set(2.1, .5, -8.1); scene.add(g2);
    add(new THREE.BoxGeometry(.8, .7, .2), mat.stone, 0, .35, 0, g2); add(new THREE.BoxGeometry(.3, .4, .05), mat.dark, 0, .25, .1, g2);
    for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(.7, .1, .3), mat.stone, 4, .05 + i * .1, -6.4 + i * -.12);
  }

  // ---- 4 · meyhane: white house, blue shutters, long table, lanterns ----
  const P4 = new THREE.Vector3(6.4, 0, 1.6);
  const lanternMat = glow(0xffb347); night.push([lanternMat, 1.6]);
  { const g = new THREE.Group(); g.position.copy(P4); g.rotation.y = -.9; scene.add(g);
    add(new THREE.BoxGeometry(2, 1.5, 1.6), mat.white, 0, .75, -.7, g);
    const roof = add(new THREE.ConeGeometry(1.6, .8, 4), mat.roofRed, 0, 1.9, -.7, g); roof.rotation.y = Math.PI / 4; roof.scale.z = .8;
    for (const x of [-.55, .55]) add(new THREE.BoxGeometry(.4, .5, .05), mat.blue, x, .9, .11, g);
    add(new THREE.BoxGeometry(1.8, .08, .5), mat.wood, 0, .5, 1, g);
    for (const x of [-.8, .8]) add(new THREE.BoxGeometry(.06, .5, .4), mat.wood, x, .25, 1, g);
    for (let i = 0; i < 5; i++) add(new THREE.SphereGeometry(.07, 6, 4), lanternMat, -.9 + i * .45, 1.45 - Math.sin(i / 4 * Math.PI) * .18, 1.1, g);
    add(new THREE.CylinderGeometry(.03, .03, 1.6, 4), mat.wood, -1, .8, 1.1, g); add(new THREE.CylinderGeometry(.03, .03, 1.6, 4), mat.wood, 1, .8, 1.1, g);
  }

  // ---- 5 · night club: dark box with neon strips and light beams ----
  const P5 = new THREE.Vector3(1.4, 0, 6.6);
  const neonA = glow(0xff2d6f), neonB = glow(0x29e0ff); night.push([neonA, 2.2], [neonB, 2.2]);
  const beams = [];
  { const g = new THREE.Group(); g.position.copy(P5); g.rotation.y = .3; scene.add(g);
    add(new THREE.BoxGeometry(2.6, 1.6, 1.8), mat.dark, 0, .8, -.4, g);
    add(new THREE.BoxGeometry(2.62, .08, .05), neonA, 0, 1.35, .51, g);
    add(new THREE.BoxGeometry(2.62, .08, .05), neonB, 0, .25, .51, g);
    add(new THREE.BoxGeometry(.6, .8, .05), neonB, 0, .45, .5, g);
    for (const [x, c] of [[-.8, 0xff2d6f], [.8, 0x29e0ff]]) {
      const bm = new THREE.Mesh(new THREE.ConeGeometry(.6, 4, 10, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      bm.position.set(x, 3.6, -.4); g.add(bm); beams.push(bm);
    }
  }
  const places = [P1, P2, P3, P4, P5];

  // ---- trees, rocks, bushes scattered (kept off the path) ----
  [[-9.5, -1], [-3, 1], [-1.5, -3], [8.5, -3.5], [9.5, 4.5], [-4.5, 8], [5.5, 8.8], [-9, 6.5], [0.5, -9.5], [7.8, -6.5], [-1, 9.5], [3.5, 3]].forEach(([x, z], i) => pine(x, z, .8 + (i % 3) * .15));
  [[-2.5, 4.5], [-2, 5.2], [8.6, 0], [9, .9], [-8.8, 1.2], [5.6, -4.5], [6.2, -3.9], [-0.5, -6.8]].forEach(([x, z]) => cypress(x, z, .8));
  [[-10.2, 3.5, .7], [10.5, -1.5, .8], [-1.5, -10.6, .9], [9.8, 7, .6], [-6.5, 9.5, .6], [3, 10.6, .7]].forEach(([x, z, s]) => rock(x, z, s));
  for (let i = 0; i < 26; i++) { const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 8; const x = Math.cos(a) * r, z = Math.sin(a) * r; if (places.some((p) => Math.hypot(p.x - x, p.z - z) < 2.2)) continue; bush(x, z, .25 + Math.random() * .2); }

  // ---- the day's path: a smooth curve through the five places ----
  const way = [new THREE.Vector3(-5.6, .05, 4.6), P1.clone().setY(.05), new THREE.Vector3(-7, .05, .2), new THREE.Vector3(-6.2, .1, -3.6), P2.clone().setY(.12),
    new THREE.Vector3(-2.5, .05, -5.4), new THREE.Vector3(.8, .05, -5.4), P3.clone().setY(.05), new THREE.Vector3(5.5, .05, -4), new THREE.Vector3(6.6, .05, -1.2),
    P4.clone().setY(.05), new THREE.Vector3(5.4, .05, 4), new THREE.Vector3(3.4, .05, 5.8), P5.clone().setY(.05)];
  const curve = new THREE.CatmullRomCurve3(way, false, 'centripetal', .5);
  const SEG = 400;
  const tubeGeo = new THREE.TubeGeometry(curve, SEG, .09, 5, false);
  const tube = new THREE.Mesh(tubeGeo, new THREE.MeshStandardMaterial({ color: 0xffc800, emissive: 0xffc800, emissiveIntensity: .35, flatShading: true }));
  scene.add(tube);
  const ghost = new THREE.Mesh(new THREE.TubeGeometry(curve, SEG, .05, 4, false), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .18 }));
  scene.add(ghost);
  const idxPerSeg = tubeGeo.index.count / SEG;
  // where each place sits along the curve (0…1)
  const stopsU = places.map((p) => { let best = 0, bd = 1e9; for (let i = 0; i <= 600; i++) { const u = i / 600, d = curve.getPointAt(u).distanceTo(p); if (d < bd) { bd = d; best = u; } } return best; });

  // ---- the tourist: legs, shorts, shirt, head, cap, backpack ----
  const tourist = new THREE.Group(); scene.add(tourist);
  const body = new THREE.Group(); tourist.add(body);
  const legL = add(new THREE.BoxGeometry(.12, .42, .14), mat.skin, -.09, .21, 0, body), legR = add(new THREE.BoxGeometry(.12, .42, .14), mat.skin, .09, .21, 0, body);
  add(new THREE.BoxGeometry(.32, .2, .2), mat.shorts, 0, .5, 0, body);
  add(new THREE.CylinderGeometry(.17, .19, .45, 6), mat.shirt, 0, .82, 0, body);
  add(new THREE.IcosahedronGeometry(.17, 0), mat.skin, 0, 1.2, 0, body);
  add(new THREE.CylinderGeometry(.18, .18, .07, 8), mat.cap, 0, 1.33, 0, body);
  add(new THREE.BoxGeometry(.12, .03, .16), mat.cap, 0, 1.31, .2, body);
  add(new THREE.BoxGeometry(.28, .32, .14), mat.bag, 0, .85, -.2, body);
  tourist.scale.setScalar(1.7);

  // ---- light: sun + sky colour from morning to night ----
  const hemi = new THREE.HemisphereLight(0xffffff, 0x5a6b3a, .8); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 }); sun.shadow.bias = -0.0005;
  scene.add(sun); scene.add(sun.target);
  // keyframes per stop: sun angle, sun colour/intensity, sky colour, night glow
  const day = [
    { sun: [-14, 9, 8], c: 0xffd9a8, i: 2.0, h: .9, sky: '#7fb6d9', n: 0 },     // morning
    { sun: [-2, 18, 4], c: 0xffffff, i: 2.6, h: 1.0, sky: '#69b4e8', n: 0 },     // noon
    { sun: [10, 12, -2], c: 0xffe1a0, i: 2.2, h: .85, sky: '#e2b36f', n: 0 },    // afternoon
    { sun: [15, 4, -6], c: 0xff9a5c, i: 1.4, h: .55, sky: '#c4627a', n: .5 },    // evening
    { sun: [8, 10, -10], c: 0x8fa8ff, i: .45, h: .25, sky: '#1b2347', n: 1 },    // night (moon)
  ];
  const cA = new THREE.Color(), cB = new THREE.Color(), skyA = new THREE.Color(), skyB = new THREE.Color();
  function setLight(f) {   // f: 0…4 between keyframes
    const i = Math.min(3, Math.floor(f)), t = THREE.MathUtils.smoothstep(f - i, 0, 1), a = day[i], b = day[i + 1] || a;
    sun.position.set(...a.sun.map((v, k) => v + (b.sun[k] - v) * t));
    sun.color.copy(cA.set(a.c).lerp(cB.set(b.c), t)); sun.intensity = a.i + (b.i - a.i) * t; hemi.intensity = a.h + (b.h - a.h) * t;
    const n = a.n + (b.n - a.n) * t;
    night.forEach(([m, s]) => { m.emissiveIntensity = n * s; });
    beams.forEach((bm) => { bm.material.opacity = n * .22; });
  }

  // ---- number pins over the places (HTML), projected each frame ----
  const NAMES = ['Lemongrass', 'Kitebeach', 'İdyma antik kenti', 'Backloop', 'No22'];
  const pins = places.map((p, i) => { const el = document.createElement('span'); el.className = 'tw-pin'; el.innerHTML = `<i>${i + 1}</i>${NAMES[i]}`; pinsBox.appendChild(el); return el; });
  const v = new THREE.Vector3();

  // ---- timeline: walk to a place, stay, walk on; the loop restarts at morning ----
  const WALK = 3.2, STAY = 2.4, START = 1.2;
  const legs = [];  // [u0, u1] for each walk; the first walk comes in from the edge to the café
  let prevU = 0;
  stopsU.forEach((u) => { legs.push([prevU, u]); prevU = u; });
  const TOTAL = START + legs.length * (WALK + STAY) + 1.5;
  let t0 = performance.now(), lastActive = true;

  function size() {
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    // keep the whole island in view on narrow and wide stages
    const dist = Math.max(34, 44 / Math.min(1.6, camera.aspect));  // whole island (with its sea ring) in view
    camera.position.set(0, dist * .78, dist * .82); camera.lookAt(0, -.5, .6);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(size).observe(stage); size();

  function frame(now) {
    requestAnimationFrame(frame);
    const active = sec.classList.contains('is-active');
    if (!active) { lastActive = false; return; }
    if (!lastActive) { t0 = now; lastActive = true; }   // replay from morning each time the slide opens
    const T = ((now - t0) / 1000) % TOTAL;
    // which leg / stay are we in?
    let u = 0, at = -1, walking = false, k = T - START;
    if (k < 0) { u = 0; }
    else {
      const leg = Math.min(legs.length - 1, Math.floor(k / (WALK + STAY)));
      const r = k - leg * (WALK + STAY);
      if (r < WALK) { walking = true; const e = THREE.MathUtils.smootherstep(r / WALK, 0, 1); u = legs[leg][0] + (legs[leg][1] - legs[leg][0]) * e; at = leg - .5; }
      else { u = legs[leg][1]; at = leg; }
      if (k > legs.length * (WALK + STAY)) { u = legs[legs.length - 1][1]; at = legs.length - 1; }
    }
    // tourist on the curve, facing along it, bobbing while walking
    const p = curve.getPointAt(Math.min(.999, u)), d = curve.getTangentAt(Math.min(.999, u));
    tourist.position.set(p.x, 0, p.z);
    tourist.rotation.y = Math.atan2(d.x, d.z);
    const sw = walking ? Math.sin(now / 90) : 0;
    legL.rotation.x = sw * .6; legR.rotation.x = -sw * .6; body.position.y = walking ? Math.abs(Math.sin(now / 90)) * .06 : 0;
    // the path drawn up to the tourist
    tube.geometry.setDrawRange(0, Math.floor(u * SEG) * idxPerSeg);
    // light follows the day: each place is one keyframe
    setLight(Math.max(0, Math.min(4, at < 0 ? 0 : at)));
    // steps and pins
    const cur = at % 1 === 0 ? at : -1, next = Math.ceil(at);
    steps.forEach((li, i) => { li.classList.toggle('on', i === cur || (cur < 0 && i === next)); li.classList.toggle('done', i < (cur < 0 ? next : cur)); });
    pins.forEach((el, i) => {
      v.copy(places[i]).setY(2.6).project(camera);
      el.style.left = ((v.x + 1) / 2 * stage.clientWidth) + 'px'; el.style.top = ((1 - v.y) / 2 * stage.clientHeight) + 'px';
      el.classList.toggle('on', i === cur); el.classList.toggle('done', i < (cur < 0 ? next : cur));
    });
    // kite flies, sea breathes
    const kt = now / 1000;
    kite.position.set(-9 + Math.sin(kt * .7) * .8, 4.2 + Math.sin(kt * 1.3) * .4, -9.5 + Math.cos(kt * .5) * .6);
    kite.rotation.z = Math.sin(kt) * .3;
    kiteLineGeo.setFromPoints([kiteAnchor, kite.position.clone()]);
    sea.position.y = -1.3 + Math.sin(kt * .8) * .03;
    beams.forEach((bm, i) => { bm.rotation.z = Math.sin(kt * 1.5 + i * 2) * .35; });
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}
