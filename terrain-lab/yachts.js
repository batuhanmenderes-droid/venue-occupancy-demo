import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Two large motor yachts and a sailing yacht lying at anchor in Gökova Bay. Low-poly, one merged vertex-coloured
// mesh each (plus a glowing window strip for the night). They ride the bay's swell: rise and fall with its ~11 s
// period, pitch and roll gently with the shorter shore waves. Sizes are exaggerated like the houses
// (×0.65: the motor yachts ~90–105 m, the sailing yacht ~60 m on the map). 1 world unit ≈ 100 m.
const SPOTS = [
  { kind: 'motor', x: -14.6, z: -8.2, heading: -1.75, size: 1.8, phase: 0, hull: '#f4f4f1', accent: '#1d2a3a' },
  { kind: 'motor', x: -17.4, z: -12.6, heading: -1.45, size: 1.55, phase: 2.1, hull: '#f6f3ec', accent: '#5b4632' },
  { kind: 'sail', x: -12.4, z: -3.6, heading: -1.95, size: 1.5, phase: 4.3, hull: '#1f3550', accent: '#c9a06a' },
];

class Kit {
  constructor() { this.parts = []; }
  add(geo, color, [x, y, z], [rx, ry, rz] = [0, 0, 0], [sx, sy, sz] = [1, 1, 1]) {
    const g = geo.clone(); g.scale(sx, sy, sz); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z);
    const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); this.parts.push(g.index ? g.toNonIndexed() : g);
  }
  box(x, y, z, sx, sy, sz, color, ry = 0) { this.add(new THREE.BoxGeometry(1, 1, 1), color, [x, y, z], [0, ry, 0], [sx, sy, sz]); }
  // A tapered deck/hull slab: plan outline (pointed bow at +z), extruded upward, top a little smaller than the bottom.
  slab(len, beam, y, h, color, bow = .32, flare = 1, z = 0) {
    const s = new THREE.Shape(), hl = len / 2, hb = beam / 2;
    s.moveTo(-hb, -hl); s.lineTo(hb, -hl); s.lineTo(hb, hl - len * bow); s.quadraticCurveTo(hb * .9, hl - len * .06, 0, hl); s.quadraticCurveTo(-hb * .9, hl - len * .06, -hb, hl - len * bow); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 5 }); g.rotateX(-Math.PI / 2);
    // Shape y → world -z after the rotation; turn it round so the bow points +z, then flare the sides.
    g.rotateY(Math.PI); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = p.getY(i) / h; p.setX(i, p.getX(i) * (flare + (1 - flare) * (1 - t))); }
    g.computeVertexNormals(); this.add(g, color, [0, y, z]);
  }
  build(material) { const g = mergeGeometries(this.parts); g.computeVertexNormals(); return new THREE.Mesh(g, material); }
}

const GLASS = '#1b2633', TEAK = '#b98a5a', WHITE = '#f7f7f4', STEEL = '#c9ced3';
function motorYacht(o, mat, glowMat) {
  const k = new Kit(), L = .9, B = .17, glow = new Kit();
  k.slab(L, B, -.03, .055, o.accent, .3, .97);                   // dark boot-top / lower hull
  k.slab(L, B * 1.02, .025, .07, o.hull, .3, 1.04);              // main white hull with a little flare
  k.slab(L * .9, B * .9, .095, .008, TEAK, .32, 1, -.02);        // teak main deck
  k.slab(L * .66, B * .8, .103, .05, o.hull, .26, .96, -.07);    // main deck saloon
  k.slab(L * .64, B * .81, .118, .02, GLASS, .26, 1, -.07);      // saloon glass band
  k.slab(L * .5, B * .74, .153, .045, o.hull, .24, .94, -.1);    // upper deck
  k.slab(L * .48, B * .75, .162, .018, GLASS, .24, 1, -.1);      // bridge windows
  k.slab(L * .3, B * .64, .198, .03, o.hull, .2, .92, -.12);     // sun deck / flybridge
  k.box(0, .245, -.1, .012, .05, .012, STEEL);                    // radar mast
  k.box(0, .27, -.1, .07, .008, .016, STEEL);                     // radar bar
  k.box(0, .232, -.18, .1, .01, .07, WHITE);                      // hardtop
  k.box(0, .09, -L * .47, B * .8, .02, .04, TEAK);                // swim platform
  for (const s of [-1, 1]) k.box(s * B * .5, .062, .02, .004, .012, L * .55, o.accent); // hull window line
  // Window strips that glow at night (same positions as the glass bands, a hair proud of them).
  glow.slab(L * .645, B * .815, .121, .012, '#ffd9a0', .26, 1, -.07);
  glow.slab(L * .485, B * .755, .165, .01, '#ffd9a0', .24, 1, -.1);
  const g = new THREE.Group(); g.add(k.build(mat)); g.add(glow.build(glowMat)); return g;
}
function sailingYacht(o, mat, glowMat, sailMat) {
  const k = new Kit(), L = .62, B = .13, glow = new Kit();
  k.slab(L, B, -.02, .05, o.hull, .34, 1.05);                    // navy hull
  k.slab(L * .96, B * .95, .03, .006, TEAK, .34, 1);             // teak deck
  k.slab(L * .34, B * .6, .036, .03, WHITE, .2, .9, -.03);       // low deckhouse
  k.slab(L * .33, B * .61, .046, .01, GLASS, .2, 1, -.03);
  k.box(0, .27, .06, .01, .48, .01, STEEL);                       // mast
  k.box(0, .07, -.04, .006, .006, .26, STEEL);                    // boom
  k.box(0, .045, -L * .44, B * .5, .012, .04, TEAK);              // transom
  glow.slab(L * .335, B * .615, .049, .006, '#ffd9a0', .2, 1, -.03);
  const g = new THREE.Group(); g.add(k.build(mat)); g.add(glow.build(glowMat));
  // Furled-in-the-wind sails: a mainsail behind the mast and a jib to the bow, slightly curved triangles.
  const sail = (pts) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); geo.computeVertexNormals(); return new THREE.Mesh(geo, sailMat); };
  g.add(sail([[0, .08, .055], [0, .5, .058], [.03, .08, -.19]]));
  g.add(sail([[0, .07, .3], [0, .46, .07], [.028, .07, .09]]));
  return g;
}

// Small simple boats (fishing boats and day boats) moored off Akyaka's town beach, between the beach and the yachts.
const SHRINK = .65;  // 2026-12-11: bütün tekneler %35 küçük
const SMALL = ['#e2553f', '#2f6fa8', '#f2c14e', '#3d8c6a', '#e9e4d8', '#b5462f'];
function smallBoat(color, mat, cabin) {
  const k = new Kit(), L = .22, B = .075;
  k.slab(L, B, -.01, .03, '#f3f1ea', .36, 1.08);                 // hull
  k.slab(L * 1.01, B * 1.03, .012, .008, color, .36, 1);          // coloured sheer stripe
  k.slab(L * .9, B * .86, .021, .004, '#b58a5c', .36, 1);        // wooden deck
  if (cabin) { k.box(0, .045, -.01, B * .62, .04, L * .3, '#f7f6f1'); k.box(0, .07, -.01, B * .7, .008, L * .34, color); }
  else k.box(0, .03, -L * .36, B * .3, .02, .02, '#444');         // outboard motor
  return k.build(mat);
}
export function addYachts(group, field) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .08, flatShading: true });
  const glowMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ffcf8a', emissiveIntensity: 0, roughness: .4 });
  const sailMat = new THREE.MeshStandardMaterial({ color: '#fbf8f0', roughness: .8, side: THREE.DoubleSide, flatShading: true });
  const boats = SPOTS.map(o => {
    let { x, z } = o;
    // Stay on open water: if the spot is not water, step out along a small spiral until it is.
    for (let r = 0; r < 3 && field.isWater && !field.isWater(x, z); r += .1) { x -= .1; }
    const g = o.kind === 'sail' ? sailingYacht(o, mat, glowMat, sailMat) : motorYacht(o, mat, glowMat);
    g.scale.setScalar(o.size * SHRINK); g.rotation.order = 'YXZ'; group.add(g);
    return { ...o, x, z, g };
  });
  // Six small boats scattered on the water off the town beach: random spots that are water with ~40 m of water
  // round them, kept apart from each other.
  const rnd = (() => { let a = 9127; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })(), small = [];
  const wet = (x, z) => !field.isWater || [[0, 0], [.4, 0], [-.4, 0], [0, .4], [0, -.4]].every(([dx, dz]) => field.isWater(x + dx, z + dz));
  for (let tries = 0; small.length < 6 && tries < 600; tries++) {
    const x = -18 + rnd() * 6, z = -16.6 + rnd() * 2.4;
    if (!wet(x, z) || small.some(b => Math.hypot(b.x - x, b.z - z) < .55)) continue;
    const i = small.length, g = new THREE.Group(); g.add(smallBoat(SMALL[i], mat, i % 2 === 0)); g.scale.setScalar((1.4 + rnd() * .4) * SHRINK); g.rotation.order = 'YXZ'; group.add(g);
    small.push({ kind: 'small', x, z, g, heading: rnd() * 6.28, phase: rnd() * 6.28 });
  }
  boats.push(...small);
  function update(t, night = 0) {
    glowMat.emissiveIntensity = night * 1.6;
    for (const b of boats) {
      // Always moving on the water: the swell (~11 s) lifts and drops it, quick short waves (~2.5–4 s) rock it —
      // a noticeable roll and pitch, more for the small boats, a touch less for the big motor yachts.
      const k = b.kind === 'small' ? 1.8 : b.kind === 'sail' ? 1.25 : 1, sw = 2 * Math.PI * t * .09 + b.phase + b.x * .7;
      const r1 = t * 2.3 + b.phase, r2 = t * 1.55 + b.phase * 1.7, p1 = t * 1.9 + b.phase * .6;
      b.g.position.set(b.x, .012 + Math.cos(sw) * .014 + (Math.sin(r1) * .004 + Math.sin(p1 * 1.3) * .003) * k, b.z);
      b.g.rotation.set(Math.sin(sw) * .03 + (Math.sin(p1) * .03 + Math.sin(r2 * 1.4) * .012) * k,
        b.heading + Math.sin(t * .05 + b.phase) * .08 + Math.sin(t * .4 + b.phase) * .015 * k,
        (Math.sin(r1) * .05 + Math.sin(r2) * .025) * k);
    }
  }
  update(0);
  return { update };
}
