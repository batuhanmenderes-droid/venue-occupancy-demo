import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { installWind, windDepthMaterial } from './wind.js';
import { TREE_HEIGHT, TREE_WIDTH } from './world.js';

// Hand-placed houses and trees. The studio's "Yerleştir" panel drags three house types, five trees (pine, olive,
// cypress, eucalyptus, bitter orange) and the kite school
// onto the map; each placed house or tree can be
// moved, turned, resized and deleted. The list is saved in this browser (localStorage) and, with "Kaydet", to
// data/houses.json, which the app's map loads too. A house is { id, type, x, z, s, r }: world position
// (1 unit ≈ 100 m), scale (world units per model unit) and rotation in radians. The door faces +z.

const STORE_KEY = 'akyaka:houses:v1';
export const MIN_SCALE = .15, MAX_SCALE = 2;

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
// Hipped (or gabled) terracotta roof with a broad eave: base at y = 0, about 1.14 × 1.18 at the eaves.
function roofGeometry(gabled = false) {
  const ridge = gabled ? .59 : .32, peak = gabled ? .47 : .40, p = [[-.57, 0, -.59], [.57, 0, -.59], [.57, 0, .59], [-.57, 0, .59], [0, peak, -ridge], [0, peak, ridge]];
  const faces = [[0, 4, 1], [1, 4, 5], [1, 5, 2], [2, 5, 3], [3, 5, 4], [3, 4, 0]], v = [];
  for (const tri of faces) for (const i of tri) v.push(...p[i]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
}
const HIPPED = roofGeometry(false);

// Collects coloured parts into two merged geometries: the body and the windows (which glow at night).
class Kit {
  constructor() { this.body = []; this.glass = []; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); }
  add(geo, color, [x, y, z], [sx, sy, sz] = [1, 1, 1], ry = 0, glass = false) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    g.applyMatrix4(this.m.compose(new THREE.Vector3(x, y, z), this.q.setFromEuler(this.e.set(0, ry, 0)), new THREE.Vector3(sx, sy, sz)));
    const c = new THREE.Color(color), n = g.attributes.position.count, colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    // Keep entire walls, roofs and foundations at every detail level.
    // Fine railings, shutters and trim can disappear once subpixel.
    const sides = [sx, sy, sz].sort((a,b) => b-a);
    g.userData.faceArea = sides[0]*sides[1];
    (glass ? this.glass : this.body).push(g);
  }
  box(x, y, z, sx, sy, sz, color, ry = 0) { this.add(UNIT_BOX, color, [x, y, z], [sx, sy, sz], ry); }
  win(x, y, z, sx, sy, sz) { this.add(UNIT_BOX, '#66828a', [x, y, z], [sx, sy, sz], 0, true); }
  build() {
    const body = mergeGeometries(this.body);
    // Store index spans only. Simplified buffers are created on first use.
    let start = 0;
    body.userData.parts = this.body.map(g => {
      const count = g.attributes.position.count;
      const part = { start, count, area: g.userData.faceArea };
      start += count;
      return part;
    });
    return { body, glass: this.glass.length ? mergeGeometries(this.glass) : null };
  }
}

// A buried plinth under every house so it never floats on a slope.
const plinth = (k, w, d, color = '#b5a389') => k.box(0, -.25, 0, w, .7, d, color);

// 1 · Köy evi: the single-storey Akyaka village house (timber frame, shutters, hipped tile roof, chimney).
function villageHouse() {
  const k = new Kit(); plinth(k, 1.05, 1.06);
  k.box(0, .25, 0, .94, .46, .98, '#e9d6ac');
  k.add(HIPPED, '#d17c36', [0, .49, 0]);
  for (const side of [-1, 1]) {
    for (const y of [.11, .37]) k.box(side * .479, y, 0, .035, .055, .99, '#795033');
    for (const z of [-.44, 0, .44]) k.box(side * .479, .245, z, .04, .42, .046, '#825538');
    k.box(0, .13, side * .501, .95, .052, .035, '#936244'); k.box(0, .37, side * .501, .95, .05, .035, '#8a5939');
  }
  for (const x of [-.43, .43]) k.box(x, .25, .501, .055, .38, .04, '#835a3c');
  for (const x of [-.24, .24]) { k.win(x, .29, .523, .15, .16, .025); k.box(x - .105, .29, .532, .045, .18, .028, '#795033'); k.box(x + .105, .29, .532, .045, .18, .028, '#795033'); }
  k.win(-.481, .29, -.2, .025, .15, .16); k.win(.481, .29, -.2, .025, .15, .16); k.win(.2, .29, -.523, .14, .16, .025);
  k.box(0, .145, .521, .15, .23, .025, '#79553e');
  k.box(.26, .75, -.17, .13, .25, .13, '#efe1b8'); k.box(.26, .89, -.17, .17, .055, .17, '#af6a3c');
  return { ...k.build(), foot: 1, chimney: [.26, .94, -.17] };
}

// 2 · Akyaka evi: two storeys in the town's own style: a stone ground floor, a whitewashed timber-framed upper
// floor with dark beams, a front balcony and a wide-eaved hipped roof.
function akyakaHouse() {
  const k = new Kit(); plinth(k, .92, .88, '#a99a80');
  const STONE = '#cbbd9f', WHITE = '#f3ead6', BEAM = '#5e3d2a';
  k.box(0, .2, 0, .86, .38, .82, STONE);
  for (const y of [.08, .2, .32]) k.box(0, y, .412, .862, .012, .004, '#b7a98b');
  k.box(0, .4, 0, .98, .04, .92, BEAM);                     // floor beam, projecting
  k.box(0, .59, 0, .96, .36, .9, WHITE);
  // Timber frame of the upper floor: posts, top and sill beams on every side.
  for (const [x, z, sx, sz] of [[0, .452, .97, .02], [0, -.452, .97, .02], [.482, 0, .02, .91], [-.482, 0, .02, .91]]) { k.box(x, .425, z, sx, .03, sz, BEAM); k.box(x, .76, z, sx, .03, sz, BEAM); }
  for (const x of [-.47, -.16, .16, .47]) for (const z of [.452, -.452]) k.box(x, .59, z, .035, .34, .022, BEAM);
  for (const z of [-.43, 0, .43]) for (const x of [.482, -.482]) k.box(x, .59, z, .022, .34, .035, BEAM);
  // Windows: four across the upper front, two on each side and the back; two below beside the door.
  for (const x of [-.315, 0, .315]) k.win(x, .6, .465, .14, .17, .02);
  for (const z of [-.2, .2]) { k.win(.493, .6, z, .02, .17, .14); k.win(-.493, .6, z, .02, .17, .14); }
  for (const x of [-.2, .2]) k.win(x, .6, -.465, .14, .17, .02);
  for (const x of [-.26, .26]) { k.win(x, .22, .414, .13, .14, .02); k.box(x, .14, .416, .17, .02, .03, '#e7dcc4'); }
  k.box(0, .16, .416, .15, .26, .025, '#6a4630');
  // Balcony on the front of the upper floor.
  k.box(0, .43, .55, .62, .035, .2, BEAM);
  for (const x of [-.3, -.1, .1, .3]) k.box(x, .5, .645, .025, .12, .025, BEAM);
  k.box(0, .565, .645, .64, .025, .03, BEAM); for (const x of [-.3, .3]) k.box(x, .5, .55, .025, .12, .19, BEAM);
  k.add(HIPPED, '#c4643d', [0, .775, 0], [1.13, .95, 1.06]);
  k.box(-.27, 1.03, -.2, .12, .26, .12, '#efe1b8'); k.box(-.27, 1.17, -.2, .16, .05, .16, '#af6a3c');
  return { ...k.build(), foot: 1.05, chimney: [-.27, 1.21, -.2] };
}

// 3 · Villa: a wide, white modern house: an L of two flat-roofed wings, an upper floor, large glazing, a
// pergola terrace and a pool in front.
function villa() {
  const k = new Kit(); plinth(k, 1.62, 1.22, '#cfc5ae');
  const WHITE = '#f4efe4', SLAB = '#ddd6c6', WOOD = '#8d6a4b';
  k.box(0, .005, .02, 1.64, .02, 1.24, '#d9cfb8');            // paved yard
  k.box(-.18, .2, -.22, 1.2, .38, .7, WHITE);               // main wing
  k.box(.52, .2, .2, .5, .38, .64, WHITE);                  // side wing, forward
  k.box(-.18, .41, -.22, 1.26, .045, .76, SLAB); k.box(.52, .41, .2, .56, .045, .7, SLAB);
  k.box(-.36, .6, -.3, .66, .34, .5, WHITE);                // upper floor
  k.box(-.36, .79, -.3, .72, .045, .56, SLAB);
  // Large glazing.
  for (const x of [-.6, -.3, 0]) k.win(x, .19, .132, .22, .27, .02);
  k.win(.52, .19, .522, .36, .27, .02); k.win(.772, .19, .2, .02, .27, .4);
  k.win(-.36, .6, -.045, .5, .22, .02); k.win(-.695, .6, -.3, .02, .2, .3);
  k.win(-.18, .2, -.572, .7, .2, .02);
  k.box(.27, .16, .45, .02, .3, .12, '#6d5443');            // door, between the wings
  // Upper terrace parapet and a pergola over the front terrace.
  k.box(.2, .465, -.22, .02, .07, .7, SLAB); k.box(.06, .465, .12, .3, .07, .02, SLAB);
  for (const [x, z] of [[-.75, .55], [-.25, .55]]) k.box(x, .19, z, .035, .36, .035, WOOD);
  for (const z of [.2, .32, .44, .55]) k.box(-.5, .375, z, .56, .025, .03, WOOD);
  k.box(-.75, .36, .37, .03, .035, .4, WOOD); k.box(-.25, .36, .37, .03, .035, .4, WOOD);
  // Pool with a stone edge.
  k.box(.35, .025, -.4 + .95, .5, .03, .22, '#e8e0cc'); k.box(.35, .035, .55, .44, .02, .16, '#4fb3c8');
  return { ...k.build(), foot: 1.5, chimney: null };
}

const TRUNK = new THREE.CylinderGeometry(.65, 1, 1, 5), CONE = new THREE.ConeGeometry(1, 1, 7, 1), CROWN = new THREE.IcosahedronGeometry(1, 1), BLOB = new THREE.IcosahedronGeometry(1, 0);
// 4 · Çam: a pine built like the forest's (a trunk and three stacked cones), about 1 model unit tall.
function pine() {
  const k = new Kit();
  k.add(TRUNK, '#795d3b', [0, .17, 0], [.051, .34, .051]);
  k.add(CONE, '#486e55', [0, .36, 0], [.31, .48, .31]); k.add(CONE, '#527a49', [0, .58, 0], [.245, .43, .245], .6); k.add(CONE, '#5c8450', [0, .77, 0], [.16, .35, .16], 1.1);
  return { ...k.build(), foot: .38, chimney: null, tree: true };
}
// 5 · Zeytin: an olive: a short, forked, gnarled trunk and a wide, low crown of silvery grey-green clumps.
function olive() {
  const k = new Kit(), TONES = ['#8f9d6c', '#9fab7c', '#83935f', '#a6b285'];
  k.add(TRUNK, '#6e5a45', [0, .1, 0], [.07, .2, .07]);
  k.add(TRUNK, '#6e5a45', [-.06, .26, .02], [.045, .2, .045]); k.add(TRUNK, '#735e48', [.07, .25, -.03], [.04, .18, .04]);
  k.add(CROWN, TONES[0], [0, .42, 0], [.34, .2, .32]);
  [[.22, .37, .08, .2], [-.21, .39, -.06, .19], [.05, .4, -.22, .18], [-.06, .36, .22, .18], [.02, .52, .02, .2]].forEach(([x, y, z, r], i) => k.add(BLOB, TONES[(i + 1) % 4], [x, y, z], [r, r * .7, r], i));
  return { ...k.build(), foot: .45, chimney: null, tree: true };
}

// 6 · Selvi: a cypress: a tall, narrow, dark green spire on a short trunk.
function cypress() {
  const k = new Kit();
  k.add(TRUNK, '#6a5238', [0, .05, 0], [.035, .1, .035]);
  k.add(CROWN, '#3d5c3f', [0, .48, 0], [.12, .42, .12]); k.add(BLOB, '#456847', [.02, .36, .02], [.13, .24, .13], .7);
  k.add(BLOB, '#4b6f4a', [-.01, .62, -.01], [.105, .22, .105], 1.6); k.add(BLOB, '#527651', [0, .86, 0], [.07, .16, .07], 2.4);
  return { ...k.build(), foot: .16, chimney: null, tree: true };
}
// 7 · Okaliptüs: a eucalyptus, Akyaka's roadside giant: a tall pale trunk and a loose, blue-green crown.
function eucalyptus() {
  const k = new Kit(), TONES = ['#7f9c88', '#8daa95', '#6f8c78', '#93ad99'];
  k.add(TRUNK, '#cfc5ae', [0, .3, 0], [.05, .6, .05]); k.add(TRUNK, '#c4b99f', [.07, .58, .02], [.025, .22, .025], 1);
  [[0, .8, 0, .26, .2], [.18, .68, .05, .17, .15], [-.17, .72, -.04, .18, .15], [.05, .95, -.08, .16, .13], [-.06, .62, .16, .14, .12], [.1, .84, .14, .14, .12]]
    .forEach(([x, y, z, r, h], i) => k.add(i ? BLOB : CROWN, TONES[i % 4], [x, y, z], [r, h, r], i));
  return { ...k.build(), foot: .4, chimney: null, tree: true };
}
// 8 · Turunç: a small bitter-orange tree: a short trunk, a dense dark round crown and orange fruit.
function bitterOrange() {
  const k = new Kit();
  k.add(TRUNK, '#6b553e', [0, .08, 0], [.04, .16, .04]);
  k.add(CROWN, '#3f6e3a', [0, .3, 0], [.22, .18, .22]); k.add(BLOB, '#4a7a42', [.08, .38, -.05], [.13, .1, .13], .5); k.add(BLOB, '#467541', [-.09, .35, .07], [.12, .1, .12], 1.3);
  for (let i = 0; i < 9; i++) { const a = i * 2.4, y = .24 + (i % 3) * .06, r = Math.sqrt(1 - ((y - .3) / .19) ** 2) * .215; k.add(BLOB, '#f0a030', [Math.sin(a) * r, y, Math.cos(a) * r], [.024, .024, .024]); }
  return { ...k.build(), foot: .24, chimney: null, tree: true };
}

// 9 · Kite okulu: a beach kite school: a painted timber hut on a wooden deck, a flat roof with a sign, a flag, and
// kites and boards laid out on the sand in front (+z faces the sea).
function kiteSchool() {
  const k = new Kit(), WOOD = '#c9a877', DECK = '#b48f5f', PAINT = '#eef3f2', BLUE = '#2f7fb8';
  k.box(0, -.2, 0, 1.0, .5, .7, '#d9c49a');                              // buried sand plinth
  k.box(0, .04, -.05, 1.0, .05, .7, DECK);
  for (const x of [-.45, -.15, .15, .45]) k.box(x, .068, -.05, .01, .006, .7, '#9c7a4f');
  k.box(-.12, .22, -.18, .62, .32, .38, PAINT);
  for (const x of [-.43, .19]) k.box(x, .22, -.18, .03, .32, .39, BLUE);
  k.box(-.12, .08, .012, .63, .03, .01, BLUE);
  k.box(-.12, .4, -.13, .82, .035, .6, WOOD);                          // flat roof, shading the deck
  k.box(-.12, .48, .14, .5, .12, .02, BLUE); k.box(-.12, .48, .151, .42, .07, .004, '#f6c650');   // sign
  k.win(-.3, .25, .012, .16, .13, .01); k.win(.06, .25, .012, .16, .13, .01);
  k.box(-.12, .17, .012, .1, .2, .012, '#7b5a3c');
  for (const [x, z] of [[-.5, .16], [.26, .16]]) k.box(x, .21, z, .03, .34, .03, WOOD);  // roof posts
  // Flag pole and flag.
  k.box(.42, .36, -.3, .02, .7, .02, '#d8d8d2'); k.box(.5, .64, -.3, .16, .1, .008, '#dd5362');
  // Two kites on the sand: curved canopies of short segments, and three boards.
  const kite = (cx, cz, color, ry) => { for (let i = 0; i < 6; i++) { const a = (i - 2.5) / 2.5, x = cx + Math.cos(ry) * a * .2, z = cz - Math.sin(ry) * a * .2; k.box(x, .035 + (1 - a * a) * .07, z, .075, .018, .11, color, ry); } };
  kite(-.2, .42, '#dd5362', .15); kite(.28, .45, '#f6c650', -.2);
  for (const [x, z, c] of [[.5, .05, '#74d2e7'], [.56, .14, '#f0eee6'], [.62, .02, '#e8a848']]) k.box(x, .03, z, .08, .012, .26, c, .3);
  return { ...k.build(), foot: 1.05, chimney: null, fence: false };
}

export const HOUSE_TYPES = {
  koy: { name: 'Köy evi', note: 'Tek katlı, ahşap çatkılı köy evi', build: villageHouse, scale: .5 },
  akyaka: { name: 'Akyaka evi', note: 'İki katlı, taş zemin, ahşap cumba', build: akyakaHouse, scale: .5 },
  villa: { name: 'Villa', note: 'Geniş, düz çatılı, havuzlu', build: villa, scale: .5 },
  cam: { name: 'Çam', note: 'Kızılçam, ormandakiler gibi', build: pine, scale: .8, tree: true },
  zeytin: { name: 'Zeytin', note: 'Geniş, gümüşi yeşil taç', build: olive, scale: .7, tree: true },
  selvi: { name: 'Selvi', note: 'İnce, uzun, koyu yeşil', build: cypress, scale: .5, tree: true },
  okaliptus: { name: 'Okaliptüs', note: 'Uzun, açık gövdeli, mavi-yeşil', build: eucalyptus, scale: .55, tree: true },
  turunc: { name: 'Turunç', note: 'Küçük, koyu yeşil, turuncu meyveli', build: bitterOrange, scale: .3, tree: true },
  kite: { name: 'Kite okulu', note: 'Ahşap kulübe, kite ve tahtalar', build: kiteSchool, scale: .45, beach: true },
};

// Saved list: the newer of this browser's copy and the bundled data/houses.json.
export async function loadHouses() {
  let bundled = {}, local = {};
  try { const r = await fetch(new URL('./data/houses.json', import.meta.url), { cache: 'no-store' }); if (r.ok) bundled = await r.json(); } catch {}
  try { local = JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch {}
  const pick = local.savedAt && (!bundled.savedAt || local.savedAt >= bundled.savedAt) ? local : bundled;
  return clean(pick.houses);
}
function clean(list) {
  return (Array.isArray(list) ? list : []).filter(h => h && HOUSE_TYPES[h.type] && [h.x, h.z, h.s, h.r].every(Number.isFinite))
    .map(h => ({ id: h.id || uid(), type: h.type, x: h.x, z: h.z, s: Math.max(MIN_SCALE, Math.min(MAX_SCALE, h.s)), r: h.r }));
}
const uid = () => Math.random().toString(36).slice(2, 9);
const payload = houses => ({ version: 1, savedAt: new Date().toISOString(), houses: houses.map(({ id, type, x, z, s, r }) => ({ id, type, x: +x.toFixed(4), z: +z.toFixed(4), s: +s.toFixed(3), r: +r.toFixed(4) })) });

// The 3D layer: one instanced mesh per type for the bodies and one for the windows, so any number of houses
// costs six draw calls.
export function createHouseLayer(scene, houses = []) {
  const group = new THREE.Group(); group.name = 'Hand-placed houses'; scene.add(group);
  const body = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true, side: THREE.DoubleSide });
  const treeBody = installWind(body.clone());   // yalnızca ağaçlar: her örneği aWind taşır
  const glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, metalness: 0, emissive: '#ffb544', emissiveIntensity: 0 }); glass.userData.nightWindows = true;
  const models = {}, meshes = {};
  for (const [key, type] of Object.entries(HOUSE_TYPES)) { const m = models[key] = type.build(); m.body.computeBoundingBox(); m.height = Math.max(.05, m.body.boundingBox.max.y); }
  let field = null;
  const ring = new THREE.Mesh(new THREE.RingGeometry(.86, 1, 56), new THREE.MeshBasicMaterial({ color: '#d4f08a', transparent: true, opacity: .9, depthTest: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.renderOrder = 999; ring.visible = false; scene.add(ring);
  const d = new THREE.Object3D();
  const yAt = (x, z) => field ? Math.max(.02, field.height(x, z)) : 0;
  // Suyun altında kalan evler/ağaçlar çizilmez (ör. genişletilen Azmak ağzı); kayıtları silinmez, su çekilirse geri gelir.
  const dry = h => !field || !field.isWater(h.x, h.z);
  function mesh(key, n) {
    let m = meshes[key];
    if (m && m.body.instanceMatrix.count >= n) return m;
    const cap = Math.max(32, 2 ** Math.ceil(Math.log2(Math.max(1, n)))), model = models[key];
    if (m) { group.remove(m.body); m.body.dispose(); if (m.body.userData.ownGeometry) m.body.geometry.dispose(); if (m.glass) { group.remove(m.glass); m.glass.dispose(); } }
    const b = new THREE.InstancedMesh(model.body, model.tree ? treeBody : body, cap), g = model.glass ? new THREE.InstancedMesh(model.glass, glass, cap) : null;
    // Ağaçlar rüzgârla eğilir (wind.js): her örneğe zemin yüksekliği, boy ve esneklik; gölgesi de eğilir.
    if (model.tree) {
      b.geometry = model.body.clone(); b.userData.ownGeometry = true;
      b.geometry.setAttribute('aWind', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3));
      b.customDepthMaterial = windDepthMaterial();
    }
    for (const o of [b, g]) if (o) { o.castShadow = o.receiveShadow = true; o.count = 0; o.frustumCulled = false; o.userData.houseType = key; group.add(o); }
    return meshes[key] = { body: b, glass: g, ids: [] };
  }
  function update() {
    const byType = {}; for (const key of Object.keys(HOUSE_TYPES)) byType[key] = [];
    for (const h of houses) if (dry(h)) byType[h.type].push(h);
    for (const [key, list] of Object.entries(byType)) {
      if (!list.length && !meshes[key]) continue;
      const m = mesh(key, list.length); m.ids = list.map(h => h.id);
      const wind = m.body.geometry.getAttribute('aWind'), tall = models[key].height;
      list.forEach((h, i) => { d.position.set(h.x, yAt(h.x, h.z), h.z); d.rotation.set(0, h.r, 0); d.scale.set(h.s * (wind ? TREE_WIDTH : 1), h.s * (wind ? TREE_HEIGHT : 1), h.s * (wind ? TREE_WIDTH : 1)); d.updateMatrix(); m.body.setMatrixAt(i, d.matrix); m.glass?.setMatrixAt(i, d.matrix); if (wind) wind.setXYZ(i, yAt(h.x, h.z), tall * h.s * TREE_HEIGHT, key === 'selvi' ? .45 : key === 'okaliptus' ? .7 : .6); });
      if (wind) wind.needsUpdate = true;
      for (const o of [m.body, m.glass]) if (o) { o.count = list.length; o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    }
  }
  function select(h) {
    ring.visible = !!h; if (!h) return;
    const r = models[h.type].foot * h.s * .82; ring.position.set(h.x, yAt(h.x, h.z) + .04, h.z); ring.scale.set(r, r, 1);
  }
  update();
  return {
    group, ring, houses, models,
    setField(f) { field = f; update(); },
    set(list) { houses.splice(0, houses.length, ...list); update(); },
    update, select,
    // The house under a ray (instanced raycast); null if none.
    pick(raycaster) {
      const hits = raycaster.intersectObjects(group.children, false).filter(h => h.instanceId != null);
      if (!hits.length) return null; const o = hits[0].object, id = meshes[o.userData.houseType]?.ids[hits[0].instanceId];
      return houses.find(h => h.id === id) || null;
    },
    // Placed trees: the forest's own trees and bushes keep this far away from them.
    treeSpots() { return houses.filter(h => models[h.type].tree && dry(h)).map(h => ({ x: h.x, z: h.z, r: models[h.type].foot * h.s + .18 })); },
    // Stand-ins for the world's builders: trees, bushes, grass and paths keep clear of them; fences and smoke follow.
    footprints() {
      return houses.filter(h => !models[h.type].tree && dry(h)).map(h => { const m = models[h.type], s = h.s * m.foot; return { type: h.type, x: h.x, z: h.z, y: yAt(h.x, h.z), r: h.r, s, fence: m.fence !== false, chimney: m.chimney ? m.chimney.map(v => v / m.foot) : null }; });
    },
  };
}

// The studio editor: the panel, drag and drop from it onto the map, selecting, moving, turning, resizing,
// deleting, and saving. Not used in the app (embedded), which only shows the houses.
export function createHouseEditor({ layer, camera, controls, root, getField, onChange, onCommit }) {
  const $ = id => document.getElementById(id), houses = layer.houses;
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let selected = null, dragType = null, ghost = null, moving = null, down = null, commitTimer = 0;
  const status = text => { $('houses-status').textContent = text; };
  const signature = () => JSON.stringify([layer.footprints(), layer.treeSpots()]);
  let lastSig = signature();
  // The world is rebuilt after an edit so fences, smoke and the forest make room for the houses and trees.
  const rebuild = () => { const sig = signature(); if (sig !== lastSig) { lastSig = sig; onCommit(); } };
  const store = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(payload(houses))); } catch {} };
  function changed(commit = true) {
    layer.update(); layer.select(selected); refreshPanel(); onChange();
    if (commit) { store(); clearTimeout(commitTimer); commitTimer = setTimeout(rebuild, 700); }
  }
  function ray(e) { const r = root.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); camera.updateMatrixWorld(); raycaster.setFromCamera(ndc, camera); return raycaster.ray; }
  // Where a screen point meets the terrain: march down the view ray, then refine.
  function ground(e) {
    const field = getField(); if (!field) return null; const { origin: o, direction: dir } = ray(e); if (dir.y > -1e-4) return null;
    const above = t => { const x = o.x + dir.x * t, z = o.z + dir.z * t; return o.y + dir.y * t - Math.max(.02, field.height(x, z)); };
    let t0 = (60 - o.y) / dir.y, t1 = (-1 - o.y) / dir.y; const n = 600, step = (t1 - t0) / n; let prev = t0;
    for (let i = 1; i <= n; i++) { const t = t0 + step * i; if (above(t) <= 0) { let a = prev, b = t; for (let j = 0; j < 22; j++) { const m = (a + b) / 2; if (above(m) > 0) a = m; else b = m; } const x = o.x + dir.x * b, z = o.z + dir.z * b; return { x, z, water: field.isWater(x, z) }; } prev = t; }
    return null;
  }
  // Panel
  for (const [key, type] of Object.entries(HOUSE_TYPES)) {
    const list = $(type.tree ? 'tree-types' : type.beach ? 'beach-types' : 'house-types');
    const card = document.createElement('div'); card.className = 'house-card'; card.draggable = true; card.dataset.type = key; card.tabIndex = 0;
    card.innerHTML = `<span class="house-icon house-icon-${key}" aria-hidden="true"></span><span><b></b><small></small></span>`;
    card.querySelector('b').textContent = type.name; card.querySelector('small').textContent = type.note;
    card.title = 'Haritaya sürükle bırak';
    card.addEventListener('dragstart', e => { dragType = key; e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('text/plain', key); const img = new Image(); img.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='; e.dataTransfer.setDragImage(img, 0, 0); });
    card.addEventListener('dragend', () => { dragType = null; dropGhost(); });
    list.append(card);
  }
  const size = $('house-size'), turn = $('house-turn');
  function refreshPanel() {
    const trees = houses.filter(h => HOUSE_TYPES[h.type].tree).length, homes = houses.length - trees;
    $('houses-count').textContent = houses.length ? [homes && `${homes} ev`, trees && `${trees} ağaç`].filter(Boolean).join(' · ') : 'Henüz bir şey yok';
    const box = $('house-selected'); box.hidden = !selected; if (!selected) return;
    $('house-selected-name').textContent = HOUSE_TYPES[selected.type].name;
    const def = HOUSE_TYPES[selected.type].scale; size.min = String(Math.round(MIN_SCALE / def * 100)); size.max = String(Math.round(MAX_SCALE / def * 100));
    size.value = String(Math.round(selected.s / def * 100)); $('house-size-value').textContent = `${size.value}%`;
    const deg = Math.round(((selected.r * 180 / Math.PI + 540) % 360) - 180); turn.value = String(deg); $('house-turn-value').textContent = `${deg}°`;
  }
  function choose(h) { selected = h; layer.select(h); refreshPanel(); onChange(); }
  size.addEventListener('input', () => { if (!selected) return; selected.s = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number(size.value) / 100 * HOUSE_TYPES[selected.type].scale)); changed(); });
  turn.addEventListener('input', () => { if (!selected) return; selected.r = Number(turn.value) * Math.PI / 180; changed(); });
  $('house-delete').addEventListener('click', remove);
  function remove() { if (!selected) return; houses.splice(houses.indexOf(selected), 1); const name = HOUSE_TYPES[selected.type].name; selected = null; changed(); status(`${name} silindi`); }
  $('houses-save').addEventListener('click', async () => {
    const text = JSON.stringify(payload(houses), null, 2) + '\n'; store();
    if (typeof window.showSaveFilePicker === 'function') {
      try { const handle = await window.showSaveFilePicker({ suggestedName: 'houses.json', types: [{ description: 'Akyaka evleri', accept: { 'application/json': ['.json'] } }] }); const w = await handle.createWritable(); await w.write(text); await w.close(); status('houses.json kaydedildi'); return; }
      catch (e) { if (e.name === 'AbortError') { status('Tarayıcıda kayıtlı'); return; } }
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = document.createElement('a'); a.href = url; a.download = 'houses.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
    status('houses.json indirildi · terrain-lab/data klasörüne taşı');
  });
  function openPanel(open) { $('houses-panel').hidden = !open; $('houses-tool').setAttribute('aria-expanded', String(open)); if (!open) choose(null); }
  $('houses-tool').addEventListener('click', () => openPanel($('houses-panel').hidden));
  $('houses-close').addEventListener('click', () => openPanel(false));
  openPanel(false); refreshPanel();
  // Drag from the panel onto the map: a real house follows the pointer and stays where it is dropped.
  function dropGhost() { if (!ghost) return; houses.splice(houses.indexOf(ghost), 1); ghost = null; changed(false); }
  root.addEventListener('dragover', e => {
    if (!dragType) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; const p = ground(e);
    if (!p || p.water) { if (ghost) dropGhost(); return; }
    if (!ghost) { ghost = { id: uid(), type: dragType, x: p.x, z: p.z, s: HOUSE_TYPES[dragType].scale, r: HOUSE_TYPES[dragType].tree ? Math.random() * Math.PI * 2 : 0 }; houses.push(ghost); selected = ghost; }
    ghost.x = p.x; ghost.z = p.z; changed(false);
  });
  root.addEventListener('dragleave', e => { if (dragType && !root.contains(e.relatedTarget)) dropGhost(); });
  root.addEventListener('drop', e => {
    if (!dragType) return; e.preventDefault(); const p = ground(e);
    if (!ghost || !p || p.water) { dropGhost(); status(p?.water ? 'Suya konamaz' : 'Haritanın dışında kaldı'); return; }
    ghost.x = p.x; ghost.z = p.z; const h = ghost; ghost = null; dragType = null; choose(h); changed(); status(`${HOUSE_TYPES[h.type].name} eklendi`);
  });
  // Click a house to select it; drag it to move it; Shift + wheel resizes it, Alt + wheel turns it.
  root.addEventListener('pointerdown', e => {
    if ($('houses-panel').hidden || e.button !== 0) return;
    ray(e); const h = layer.pick(raycaster); down = { x: e.clientX, y: e.clientY };
    if (!h) return;
    e.stopPropagation(); e.preventDefault(); choose(h);
    const p = ground(e); moving = { h, dx: p ? h.x - p.x : 0, dz: p ? h.z - p.z : 0, pointer: e.pointerId, moved: false };
    root.setPointerCapture(e.pointerId); controls.enabled = false;
  }, true);
  root.addEventListener('pointermove', e => {
    if (!moving || e.pointerId !== moving.pointer) return; const p = ground(e);
    if (p && !p.water) { moving.h.x = p.x + moving.dx; moving.h.z = p.z + moving.dz; moving.moved = true; changed(false); }
  }, true);
  const end = e => {
    if (moving && e.pointerId === moving.pointer) { root.releasePointerCapture(e.pointerId); controls.enabled = true; if (moving.moved) changed(); moving = null; return; }
    if (down && !$('houses-panel').hidden && e.type === 'pointerup' && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4 && selected) choose(null);
    down = null;
  };
  root.addEventListener('pointerup', end, true); root.addEventListener('pointercancel', end, true);
  root.addEventListener('wheel', e => {
    if (!selected || $('houses-panel').hidden || !(e.shiftKey || e.altKey)) return;
    e.preventDefault(); e.stopPropagation(); const delta = e.deltaY || e.deltaX;
    if (e.altKey) selected.r -= Math.sign(delta) * Math.PI / 24;
    else selected.s = Math.max(MIN_SCALE, Math.min(MAX_SCALE, selected.s * Math.exp(-delta * .0015)));
    changed();
  }, { capture: true, passive: false });
  window.addEventListener('keydown', e => {
    if (!selected || $('houses-panel').hidden || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
    else if (e.key === 'Escape') choose(null);
    else if (e.key === 'r' || e.key === 'R') { selected.r += (e.shiftKey ? -1 : 1) * Math.PI / 12; changed(); }
    else if (e.key === '+' || e.key === '=') { selected.s = Math.min(MAX_SCALE, selected.s * 1.1); changed(); }
    else if (e.key === '-' || e.key === '_') { selected.s = Math.max(MIN_SCALE, selected.s / 1.1); changed(); }
  });
  return { refresh: () => { layer.select(selected); refreshPanel(); } };
}

// The app's map follows the studio live when both run in the same browser.
export function watchHouses(onHouses) {
  window.addEventListener('storage', e => { if (e.key !== STORE_KEY || !e.newValue) return; try { onHouses(clean(JSON.parse(e.newValue).houses)); } catch {} });
}
