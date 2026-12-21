import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALK_PIER } from './world.js';

// Two large motor yachts and a sailing yacht lying at anchor in Gökova Bay. Low-poly, one merged vertex-coloured
// mesh each (plus a glowing window strip for the night). They ride the bay's swell: rise and fall with its ~11 s
// period, pitch and roll gently with the shorter shore waves. Sizes are exaggerated like the houses
// (×0.65: the motor yachts ~90–105 m, the sailing yacht ~60 m on the map). 1 world unit ≈ 100 m.
const SPOTS = [
  { kind: 'motor', x: -13.7, z: -12.5,  // 2026-12-11: brought in close enough for the pier light's sweep to catch it (was -14.6, -8.2)
    heading: .55, size: 1.8, phase: 0, hull: '#f4f4f1', accent: '#1d2a3a' },
  { kind: 'motor', x: -20.4, z: -7.2, heading: 2.5, size: 1.55, phase: 2.1, hull: '#f6f3ec', accent: '#5b4632' },
  { kind: 'sail', x: -12.4, z: -3.6, heading: -1.1, size: 1.5, phase: 4.3, hull: '#1f3550', accent: '#c9a06a' },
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
// The pier runs southwest from the town beach. Find its landward end in the active shoreline mask.
export function pierLanding(field) {
  const dx = -.6, dz = .8;
  let x = -16, z = -11;
  let steps = 0;
  while (steps < 300 && field.isWater(x, z)) {
    x -= dx * .05;
    z -= dz * .05;
    steps++;
  }
  if (!steps || steps === 300) return null;
  return { x: x - dx * .18, z: z - dz * .18, dx, dz };
}

// İskele geçici olarak gizli (2026-12-11, kullanıcı isteği; silinmedi). Açmak için true yap: iskele, fener, ışıkları,
// sudaki gölgesi/yansıması ve iskeledeki tekneler geri gelir.
const SHOW_PIER = true;
function addPier(group, field, glowMat, waterUniforms) {
  if (!SHOW_PIER) return [];
  // Starts on the halk plajı cape's tip and points west: walk west from inside the cape to its edge.
  let landing = null;
  for (let s = 0; s < 60; s++) { const lx = HALK_PIER.x - s * .02; if (field.isWater(lx, HALK_PIER.z)) { landing = { x: lx + .1, z: HALK_PIER.z, dx: -1, dz: 0 }; break; } }
  if (!landing) return [];
  const { x, z, dx, dz } = landing, heading = Math.atan2(dx, dz), width = .30;
  const at = (along, side = 0) => [x + dx * along + dz * side, z + dz * along - dx * side];
  const berths = [];
  let span = 2.4;  // 2026-12-11: another 30% shorter
  for (let along = .9; along <= 3.2 && berths.length < 8; along += .55) {
    const clear = [-.28, .28].every(side =>
      [-.16, 0, .16].every(offset => field.isWater(...at(along + offset, side)))
    );
    if (!clear) continue;
    for (const side of [-.28, .28]) {
      const [bx, bz] = at(along, side);
      berths.push({ x: bx, z: bz, heading: heading + (side > 0 ? Math.PI : 0) });
    }
    span = Math.max(span, along + .53);
  }

  // Reinforced concrete pier: a cast deck on square piles with a kerb along each edge and a wider head, and a
  // small harbour light (red-and-white tower, lantern that lights up at night) at its end.
  const pier = new Kit(), glow = new Kit();
  const CONCRETE = ['#c9c6be', '#c2bfb6', '#cdcac2'], KERB = '#dedbd3', PILE = '#a9a69d';
  const deck = .07, shoreDeck = Math.max(deck, field.height(x, z) + .018), rampLength = .65, slab = .045;
  // On land (along < 0) the deck lies on the ground; from the bank it eases down to its height over the water.
  const BACK = .3, ground = along => field.height(...at(along)) + .012;
  // On land the deck eases down onto the sand so it reads as laid on the beach, not stuck on top of it.
  const deckAt = along => along < 0 ? THREE.MathUtils.lerp(shoreDeck, ground(along) + .004, THREE.MathUtils.smoothstep(-along, 0, BACK * .8)) : THREE.MathUtils.lerp(shoreDeck, deck, Math.min(1, along / rampLength));
  const segs = Math.ceil((span + BACK) / .12);
  for (let i = 0; i < segs; i++) {
    const a0 = -BACK + (span + BACK) * i / segs, a1 = -BACK + (span + BACK) * (i + 1) / segs, mid = (a0 + a1) / 2, [px, pz] = at(mid);
    const y = (deckAt(a0) + deckAt(a1)) / 2;
    // The slab reaches down into the ground on land, so it sits in the terrain instead of floating on it.
    const depth = mid < .15 ? slab + .06 : slab;
    pier.box(px, y - depth / 2, pz, width, depth, (a1 - a0) * 1.02, CONCRETE[i % 3], heading);
    for (const side of [-1, 1]) { const [kx, kz] = at(mid, side * width * .46); pier.box(kx, y + .012, kz, .026, .024, (a1 - a0) * 1.01, KERB, heading); }
  }
  for (let along = .55; along < span - .1; along += .5) for (const side of [-1, 1]) {
    const [px, pz] = at(along, side * width * .36), top = deckAt(along) - slab;
    pier.box(px, (top - .2) / 2, pz, .05, top + .2, .05, PILE, heading);
  }
  // Pier head: a wider square platform with the light on it.
  const head = .42, [hx, hz] = at(span + head * .4);
  pier.box(hx, deck - slab / 2, hz, head, slab, head, CONCRETE[0], heading);
  for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) { const [px, pz] = at(span + head * .4 + s2 * head * .38, s1 * head * .38); pier.box(px, (deck - slab - .2) / 2, pz, .055, deck - slab + .2, .055, PILE, heading); }
  const [lx, lz] = at(span + head * .55), cyl = new THREE.CylinderGeometry(1, 1, 1, 10);
  pier.add(cyl, '#e9e6df', [lx, deck + .03, lz], [0, 0, 0], [.07, .06, .07]);                    // plinth
  [['#f4f2ec', .14], ['#c8382f', .22], ['#f4f2ec', .30], ['#c8382f', .38]].forEach(([c, y], i) =>
    pier.add(cyl, c, [lx, deck + y - .02, lz], [0, 0, 0], [.042 - i * .003, .08, .042 - i * .003]));
  pier.add(cyl, '#3a3f44', [lx, deck + .425, lz], [0, 0, 0], [.04, .01, .04]);                   // gallery
  glow.add(cyl, '#ffe3a8', [lx, deck + .46, lz], [0, 0, 0], [.024, .055, .024]);                 // lantern
  pier.add(new THREE.ConeGeometry(1, 1, 10), '#c8382f', [lx, deck + .515, lz], [0, 0, 0], [.034, .04, .034]); // cap
  cyl.dispose();
  // The landward end dissolves into the ground (dithered, so it still sorts and shadows like a solid).
  const pierMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88, alphaHash: true });
  pierMat.onBeforeCompile = shader => {
    shader.uniforms.pierStart = { value: new THREE.Vector2(x, z) }; shader.uniforms.pierDir = { value: new THREE.Vector2(dx, dz) };
    shader.vertexShader = 'varying vec2 vPierXZ;\n' + shader.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvPierXZ=(modelMatrix*vec4(transformed,1.)).xz;');
    shader.fragmentShader = 'uniform vec2 pierStart,pierDir; varying vec2 vPierXZ;\n' + shader.fragmentShader.replace('#include <alphahash_fragment>',
      'diffuseColor.a*=smoothstep(' + (-BACK * .95).toFixed(3) + ',.12,dot(vPierXZ-pierStart,pierDir));\n#include <alphahash_fragment>');
  };
  const mesh = pier.build(pierMat);
  mesh.name = 'Town beach concrete pier';
  group.add(mesh);
  const lampMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ffd58a', emissiveIntensity: .5, roughness: .4 }), lamp = glow.build(lampMat); lamp.name = 'Pier harbour light'; group.add(lamp);
  // Rotating beam: two opposite soft light fans turning round the lantern, seen at dusk and night.
  const beamMat = new THREE.MeshBasicMaterial({ color: '#ffe2a6', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const fan = new THREE.BufferGeometry(), L = 2.4, Wd = .2, pts = [];
  for (const s3 of [1, -1]) pts.push(0, 0, 0, L * s3, -.05, Wd, L * s3, -.05, -Wd, 0, 0, 0, L * s3, Wd * .6, 0, L * s3, -Wd * .6, 0);
  fan.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const fade = []; for (let i = 0; i < pts.length / 3; i++) fade.push(...(i % 3 === 0 ? [1, 1, 1] : [0, 0, 0]));
  fan.setAttribute('color', new THREE.Float32BufferAttribute(fade, 3)); beamMat.vertexColors = true;
  const beam = new THREE.Mesh(fan, beamMat); beam.position.set(lx, deck + .46, lz); beam.renderOrder = 5; beam.name = 'Pier light beam'; group.add(beam);
  // Flare round the lantern, like the street lamps' glow: a soft additive sprite, brighter at night.
  const fc = document.createElement('canvas'); fc.width = fc.height = 64; const fx = fc.getContext('2d'), fg = fx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fg.addColorStop(0, 'rgba(255,236,196,1)'); fg.addColorStop(.25, 'rgba(255,205,130,.55)'); fg.addColorStop(1, 'rgba(255,190,110,0)'); fx.fillStyle = fg; fx.fillRect(0, 0, 64, 64);
  const flareMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(fc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false });
  const flare = new THREE.Sprite(flareMat); flare.position.set(lx, deck + .46, lz); flare.scale.setScalar(.45); flare.renderOrder = 6; group.add(flare);
  if (waterUniforms?.beaconPos) waterUniforms.beaconPos.value.set(lx, deck + .46, lz);
  // Static lighting: the beam no longer carries real spot lights (two lights every material paid for, every frame);
  // the beam, the lamp, the flare and the beacon glow on the water stay. Stubs keep the night-intensity code as it is.
  const spots = [{ intensity: 0 }, { intensity: 0 }];
  berths.beacon = { beam, beamMat, lampMat, flareMat, flare, spots };
  // The water draws the pier's contact shadow, cast shadow and reflection along this segment.
  if (waterUniforms?.pierSeg) { const [ex, ez] = at(span + head * .8); waterUniforms.pierSeg.value.set(x, z, ex, ez); waterUniforms.pierWidth.value = width * .5; }
  return berths;
}

// Beach umbrellas and sun loungers on halk plajı's sand, west of the pier's root (between it and the town).
function addUmbrellas(group, field) {
  const kit = new Kit(), cone = new THREE.ConeGeometry(1, 1, 8), pole = new THREE.CylinderGeometry(1, 1, 1, 5);
  const CANOPY = ['#e8553f', '#f4efe2', '#2f7fb8', '#f2b33d', '#3f9a7a'];
  let rnd = 4421; const r = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  const spots = [];
  for (let z = -17.9; z <= -15.9; z += .17) for (let x = -11.9; x <= -10.5; x += .2) {
    const px = x + (r() - .5) * .06, pz = z + (r() - .5) * .06;
    if (Math.hypot(px - HALK_PIER.x, pz - HALK_PIER.z) < .45) continue;                  // keep the pier's root clear
    if ([[0, 0], [.09, 0], [-.09, 0], [0, .09], [0, -.09]].some(([a, b]) => field.isWater(px + a, pz + b))) continue;
    if (field.height(px, pz) > .016) continue;                                              // only the low sand
    spots.push([px, pz]);
  }
  // Moy Beach (2026-12-12): rows of umbrellas on the land side of its sand, back from the water's edge.
  const MOY_X = -35, MOY_Z = -17.2;
  for (let z = MOY_Z - 1.7; z <= MOY_Z + 1.7; z += .17) for (let x = MOY_X - 2.6; x <= MOY_X + 2.6; x += .2) {
    const px = x + (r() - .5) * .06, pz = z + (r() - .5) * .06;
    if (((px - MOY_X) / 2.6) ** 2 + ((pz - MOY_Z) / 1.7) ** 2 > .8) continue;
    if (field.isWater(px, pz)) continue;
    const ring = d => Array.from({ length: 8 }, (_, k) => field.isWater(px + Math.cos(k * .785) * d, pz + Math.sin(k * .785) * d)).some(Boolean);
    if (ring(.22) || !ring(.9)) continue;                                                  // the landward part of the sand, back from the water
    if (field.height(px, pz) > .15) continue;                                               // on the beach, not up the slope behind it
    spots.push([px, pz]);
  }
  spots.forEach(([x, z], i) => {
    const y = field.height(x, z), c = CANOPY[i % CANOPY.length], h = .055;
    kit.add(pole, '#d8d2c4', [x, y + h / 2, z], [0, 0, 0], [.0035, h, .0035]);
    kit.add(cone, c, [x, y + h + .006, z], [0, i * .7, 0], [.038, .014, .038]);
    for (const s of [-1, 1]) {                                                                 // two loungers under it
      const lx = x + s * .02, lz = z + .03, ly = field.height(lx, lz);
      kit.box(lx, ly + .005, lz, .014, .005, .04, '#f2ece0');
      kit.box(lx, ly + .011, lz - .016, .014, .004, .014, '#f2ece0');
    }
  });
  cone.dispose(); pole.dispose();
  if (!spots.length) return;
  const mesh = kit.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, flatShading: true }));
  mesh.name = 'Beach umbrellas'; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
}
export function addYachts(group, field, waterUniforms) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .08, flatShading: true, alphaHash: true });
  mat.onBeforeCompile = shader => {
    // Keep the hull depth-tested while blending its lowest edge into the water.
    shader.vertexShader = 'varying float vHullHeight;\n' + shader.vertexShader.replace('#include <worldpos_vertex>', `
      #include <worldpos_vertex>
      vHullHeight = (modelMatrix * vec4(transformed, 1.0)).y;
    `);
    shader.fragmentShader = 'varying float vHullHeight;\n' + shader.fragmentShader.replace('#include <alphahash_fragment>', `
      diffuseColor.a *= smoothstep(-.038, .035, vHullHeight);
      #include <alphahash_fragment>
    `);
  };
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
  const berths = addPier(group, field, glowMat, waterUniforms);
  addUmbrellas(group, field);
  // Six small boats scattered on the water off the town beach: random spots that are water with ~40 m of water
  // round them, kept apart from each other.
  const rnd = (() => { let a = 9127; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })(), small = [];
  const wet = (x, z) => !field.isWater || [[0, 0], [.4, 0], [-.4, 0], [0, .4], [0, -.4]].every(([dx, dz]) => field.isWater(x + dx, z + dz));
  for (let tries = 0; small.length < 6 && tries < 600; tries++) {
    const x = -18 + rnd() * 6, z = -16.6 + rnd() * 2.4;
    if (!wet(x, z) || [...small, ...berths].some(b => Math.hypot(b.x - x, b.z - z) < .55) || SPOTS.some(o => Math.hypot(o.x - x, o.z - z) < 1.2)) continue;
    const i = small.length, g = new THREE.Group(); g.add(smallBoat(SMALL[i], mat, i % 2 === 0)); g.scale.setScalar((1.4 + rnd() * .4) * SHRINK); g.rotation.order = 'YXZ'; group.add(g);
    small.push({ kind: 'small', hull: '#f3f1ea', x, z, g, heading: rnd() * 6.28, phase: rnd() * 6.28 });
  }
  boats.push(...small);
  berths.forEach(({ x, z, heading }, i) => {
    const g = new THREE.Group();
    g.add(smallBoat(SMALL[i % SMALL.length], mat, i % 2 === 0));
    g.scale.setScalar((1.55 + (i % 2) * .15) * SHRINK);
    g.rotation.order = 'YXZ';
    group.add(g);
    boats.push({ kind: 'small', hull: '#f3f1ea', x, z, g, heading, phase: i * 1.7, moored: true });
  });
  const footprints = waterUniforms.boatReflectionFootprints.value;
  const tints = waterUniforms.boatReflectionTints.value, poses = waterUniforms.boatReflectionPose.value;
  // Recalculate the shader's drawing bounds when the boats are placed.
  const bounds = waterUniforms.boatReflectionBounds.value;
  bounds.set(Infinity, Infinity, -Infinity, -Infinity);
  boats.forEach((boat, i) => {
    const hull = new THREE.Color(boat.hull);
    const hullLength = { motor: .9, sail: .62, small: .22 }[boat.kind];
    footprints[i].set(boat.x, boat.z, boat.heading, hullLength * boat.g.scale.x * .5);
    const padding = footprints[i].w * 3.5;
    bounds.x = Math.min(bounds.x, boat.x - padding);
    bounds.y = Math.min(bounds.y, boat.z - padding);
    bounds.z = Math.max(bounds.z, boat.x + padding);
    bounds.w = Math.max(bounds.w, boat.z + padding);
    const beam = { motor: .17, sail: .13, small: .075 }[boat.kind] * boat.g.scale.x;
    tints[i].set(hull.r, hull.g, hull.b, beam * .5);
    boat.reflectHeight = { motor: .26, sail: .2, small: .07 }[boat.kind] * boat.g.scale.x;  // height of the visible hull and decks
  });
  waterUniforms.boatReflectionCount.value = boats.length;
  const beacon = berths.beacon;
  function update(t, night = 0) {
    glowMat.emissiveIntensity = night * 1.6;
    if (beacon) { beacon.beam.rotation.y = -t * 1.1; beacon.beamMat.opacity = .1 + night * .75; beacon.lampMat.emissiveIntensity = .5 + night * 2.5 + Math.max(0, Math.cos(t * 1.1 * 2)) ** 8 * 1.5;
      const flash = Math.max(0, Math.cos(t * 1.1 * 2)) ** 8; for (const sp of beacon.spots) sp.intensity = night * 16; beacon.flareMat.opacity = night * (.65 + .35 * flash); beacon.flare.scale.setScalar(.4 + .15 * flash);
      if (waterUniforms?.beaconLight) { waterUniforms.beaconLight.value = night * (.75 + .25 * flash); const r = beacon.beam.rotation.y; waterUniforms.beaconDir.value.set(Math.cos(r), -Math.sin(r)); } }
    for (const [i, b] of boats.entries()) {
      // Always moving on the water: the swell (~11 s) lifts and drops it, quick short waves (~2.5–4 s) rock it —
      // a noticeable roll and pitch, more for the small boats, a touch less for the big motor yachts.
      const drift = b.moored ? .18 : 1;
      const k = b.kind === 'small' ? 1.8 : b.kind === 'sail' ? 1.25 : 1, sw = 2 * Math.PI * t * .09 + b.phase + b.x * .7;
      const r1 = t * 2.3 + b.phase, r2 = t * 1.55 + b.phase * 1.7, p1 = t * 1.9 + b.phase * .6;
      b.g.position.set(b.x, .012 + Math.cos(sw) * .014 + (Math.sin(r1) * .004 + Math.sin(p1 * 1.3) * .003) * k, b.z);
      b.g.rotation.set(Math.sin(sw) * .03 + (Math.sin(p1) * .03 + Math.sin(r2 * 1.4) * .012) * k,
        b.heading + (Math.sin(t * .05 + b.phase) * .08 + Math.sin(t * .4 + b.phase) * .015 * k) * drift,
        (Math.sin(r1) * .05 + Math.sin(r2) * .025) * k);
      footprints[i].z = b.g.rotation.y; poses[i].set(b.reflectHeight, b.g.rotation.z, b.g.rotation.x, 0);
    }
  }
  update(0);
  return { update, setVisible(on){for(const b of boats)b.g.visible=on;waterUniforms.boatReflectionCount.value=on?boats.length:0;} };
}
