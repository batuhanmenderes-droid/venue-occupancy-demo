import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toWorld, randomSeed } from './geo.js';
import { LANDMARK_DEFAULTS } from './render-settings.js';

// Two historic landmarks of ancient Idyma, built as low-poly dioramas that sit in the
// terrain at their real coordinates (1 map unit ≈ 100 m, sizes exaggerated like the houses):
//  - İnişdibi rock tombs (Carian, 4th c. BC): temple-fronted chamber tombs cut into the cliff
//    beside the Akyaka–Gökova road (Google Maps "Kaya Mezarları", vici.org #67933).
//  - Idyma castle (Google Maps "IDYMA Antik Kenti", İnişdibi Cd.), the Byzantine fortress of Idyma's harbour quarter (vici.org #87091):
//    crenellated curtain walls, round and square towers, an arched gate and a small chapel.
// Each landmark is one merged, vertex-coloured mesh (one draw call) so the map keeps its frame rate.
export const LANDMARKS = {
  tombs: { name: 'Kaya Mezarları', lat: 37.0524578, lon: 28.3527021 },
  castle: { name: 'İdyma Kalesi', lat: 37.0554792, lon: 28.3403412 },
};

const ROCK = ['#bdb2a2', '#ada393', '#c8bca9', '#a69b8b', '#b8aa95', '#cdc3b1'];
const SAND = ['#dcc293', '#d2b583', '#e4cd9f', '#cfae7c'];
const WALL = ['#d6c8aa', '#cbbb9b', '#dcd0b4', '#c4b496'];
const GREEN = ['#6f8f45', '#7d9a4c', '#65843f', '#86a052', '#5f7d3d'];
const DRY = ['#c9a54c', '#d4b15a', '#b9953f'];
const BRICK = '#b35b3f', TILE = ['#c4643d', '#b9583a', '#cf7146'], DARK = '#3f332b', TRUNK = '#7a5b3c';

const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

class Kit {
  constructor(seed) { this.parts = []; this.rand = randomSeed(seed); this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.c = new THREE.Color(); }
  pick(list) { return list[Math.floor(this.rand() * list.length)]; }
  // Adds a geometry with a transform. Every triangle gets its own slightly varied tone,
  // which gives the faceted, hand-painted low-poly look of the reference dioramas.
  add(geo, color, [x, y, z], [rx, ry, rz] = [0, 0, 0], [sx, sy, sz] = [1, 1, 1], vary = .05) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    this.m.compose(new THREE.Vector3(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(this.m);
    const n = g.attributes.position.count, colors = new Float32Array(n * 3), base = this.c.set(color).clone();
    for (let t = 0; t < n; t += 3) { const k = 1 + (this.rand() - .5) * vary * 2; for (let v = 0; v < 3 && t + v < n; v++) { colors[(t + v) * 3] = base.r * k; colors[(t + v) * 3 + 1] = base.g * k; colors[(t + v) * 3 + 2] = base.b * k; } }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(g); return g;
  }
  box(x, y, z, sx, sy, sz, color, ry = 0, vary = .035) { return this.add(UNIT_BOX, color, [x, y, z], [0, ry, 0], [sx, sy, sz], vary); }
  cyl(x, y, z, r, h, seg, color, rTop = r, ry = 0) { return this.add(new THREE.CylinderGeometry(rTop, r, h, seg, 1), color, [x, y, z], [0, ry, 0], [1, 1, 1], .03); }
  // Triangular prism: base at y, apex at y+h; width w along x, depth d along z.
  prism(x, y, z, w, h, d, color, ry = 0) { return this.add(PRISM, color, [x, y + h / 3, z], [0, ry, 0], [w / 1.732, h / 1.5, d], .03); }
  // Faceted rock: an icosahedron whose shared vertices are displaced by a stable hash.
  rock(x, y, z, sx, sy, sz, color = this.pick(ROCK), detail = 1, ry = this.rand() * 6.28) {
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = .78 + hash(Math.round(a * 50), Math.round(b * 50), Math.round(c * 50) + x * 7) * .4; p.setXYZ(i, a * k, Math.max(b * k, -.55), c * k); }
    return this.add(g, color, [x, y, z], [0, ry, 0], [sx, sy, sz], .07);
  }
  // Cliff slab: a faceted block whose front face stays planar (the dressed face the tombs are cut into);
  // back, sides and crest are broken up into crags.
  slab(x, y, z, sx, sy, sz, color = this.pick(ROCK), ry = 0) {
    const g = new THREE.BoxGeometry(1, 1, 1, 5, 4, 2).toNonIndexed(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i), b = p.getY(i), c = p.getZ(i), h1 = hash(Math.round(a * 40) + x * 3, Math.round(b * 40), Math.round(c * 40)), h2 = hash(Math.round(c * 40), Math.round(a * 40) + y * 5, Math.round(b * 40)), h3 = hash(Math.round(b * 40), Math.round(c * 40), Math.round(a * 40) + z);
      const front = c > .49, edge = Math.abs(a) > .49 || b > .49;
      const up = b > .49 ? (h1 - .35) * .35 : 0;
      p.setXYZ(i, a + (front && !edge ? 0 : (h2 - .5) * .12), b + up + (front && !edge ? 0 : (h3 - .5) * .1), front ? c : c + (h1 - .5) * .3);
    }
    return this.add(g, color, [x, y, z], [0, ry, 0], [sx, sy, sz], .06);
  }
  bush(x, y, z, s) { const c = this.pick(GREEN); this.add(BUSH, c, [x, y + s * .45, z], [0, this.rand() * 6, 0], [s, s * .75, s * .9], .09); if (this.rand() < .7) this.add(BUSH, this.pick(GREEN), [x + s * .55, y + s * .3, z + s * .25], [0, this.rand() * 6, 0], [s * .65, s * .55, s * .6], .09); }
  tuft(x, y, z, s) { const c = this.pick(DRY); for (let i = 0; i < 4; i++) { const a = i * 1.57 + this.rand(); this.add(BLADE, c, [x + Math.cos(a) * s * .12, y + s * .4, z + Math.sin(a) * s * .12], [Math.cos(a) * .35, 0, Math.sin(a) * .35], [s * .1, s * .8, s * .1], .08); } }
  cypress(x, y, z, s) { this.cyl(x, y + s * .08, z, s * .03, s * .16, 5, TRUNK); this.add(CONE, '#3f6a3a', [x, y + s * .62, z], [0, this.rand() * 6, 0], [s * .13, s * 1.05, s * .13], .07); }
  pine(x, y, z, s) {
    const lean = (this.rand() - .5) * .25; this.add(TRUNK_GEO, TRUNK, [x, y + s * .38, z], [0, 0, lean], [s * .045, s * .76, s * .045], .04);
    const top = [x - Math.sin(lean) * s * .7, y + s * .78, z];
    this.add(CANOPY, this.pick(GREEN), [top[0], top[1], top[2]], [0, this.rand() * 6, 0], [s * .42, s * .14, s * .38], .08);
    this.add(CANOPY, this.pick(GREEN), [top[0] + s * .2, top[1] - s * .06, top[2] + s * .1], [0, this.rand() * 6, 0], [s * .26, s * .1, s * .26], .08);
    this.add(CANOPY, this.pick(GREEN), [top[0] - s * .18, top[1] - s * .03, top[2] - s * .12], [0, this.rand() * 6, 0], [s * .24, s * .1, s * .24], .08);
  }
  // A straight wall run from a to b (in xz), with a brick band and crenellations on top.
  wall(a, b, y, h, t, crenel = true) {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), ry = Math.atan2(dx, dz), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    // Courses of masonry: stacked boxes with small tone shifts read as individual stones.
    const courses = 4; for (let i = 0; i < courses; i++) this.box(mx, y + h * (i + .5) / courses, mz, t, h / courses, len, this.pick(WALL), ry, .045);
    this.box(mx, y + h * .66, mz, t * 1.07, h * .07, len * .995, BRICK, ry); this.box(mx, y + h * .36, mz, t * 1.07, h * .045, len * .99, BRICK, ry);
    if (!crenel) return;
    const n = Math.max(2, Math.round(len / .1)), nx = dz / len, nz = -dx / len;
    for (let i = 0; i < n; i++) { const k = (i + .5) / n, px = a[0] + dx * k, pz = a[1] + dz * k; this.box(px + nx * t * .25, y + h + .028, pz + nz * t * .25, t * .55, .056, len / n * .55, this.pick(WALL), ry); }
  }
  tower(x, z, y, w, h, round) {
    if (round) {
      this.add(new THREE.CylinderGeometry(w, w * 1.08, h, 12, 4), this.pick(WALL), [x, y + h / 2, z], [0, 0, 0], [1, 1, 1], .045);
      this.cyl(x, y + h * .7, z, w * 1.015, h * .06, 12, BRICK);
      this.cyl(x, y + h + .004, z, w * .98, .01, 12, '#b8aa8d');
      for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; this.box(x + Math.cos(a) * w * .86, y + h + .035, z + Math.sin(a) * w * .86, w * .27, .07, w * .2, this.pick(WALL), -a + Math.PI / 2); }
      for (const a of [.6, 2.4]) this.box(x + Math.cos(a) * w * 1.02, y + h * .55, z + Math.sin(a) * w * 1.02, .03, .07, .025, DARK, -a);
    } else {
      this.box(x, y + h / 2, z, w * 2, h, w * 2, this.pick(WALL), 0, .045);
      this.box(x, y + h * .7, z, w * 2.03, h * .06, w * 2.03, BRICK);
      for (let side = 0; side < 4; side++) for (let i = 0; i < 3; i++) { const t = (i - 1) * w * .66, ox = side < 2 ? t : (side === 2 ? -1 : 1) * w * .86, oz = side < 2 ? (side ? -1 : 1) * w * .86 : t; this.box(x + ox, y + h + .035, z + oz, w * .3, .07, w * .3, this.pick(WALL)); }
      this.box(x, y + h * .55, z + w * 1.003, .03, .07, .01, DARK); this.box(x + w * 1.003, y + h * .55, z, .01, .07, .03, DARK);
    }
  }
  build(name) {
    const geometry = mergeGeometries(this.parts, false); this.parts.forEach(g => g.dispose());
    geometry.computeVertexNormals(); geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, metalness: 0, flatShading: true }));
    mesh.name = name; mesh.castShadow = mesh.receiveShadow = true; return mesh;
  }
}
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const PRISM = new THREE.CylinderGeometry(1, 1, 1, 3, 1).rotateX(-Math.PI / 2);
const BUSH = new THREE.IcosahedronGeometry(1, 0), CANOPY = new THREE.IcosahedronGeometry(1, 1), CONE = new THREE.ConeGeometry(1, 1, 7, 1);
const BLADE = new THREE.ConeGeometry(1, 1, 3, 1), TRUNK_GEO = new THREE.CylinderGeometry(.7, 1, 1, 5);

// ---- Rock tombs ---------------------------------------------------------------------------------
// Ionic temple façade "in antis": stepped podium, two columns between pilasters, architrave with
// dentils, pediment with acroteria, and a panelled false door, as at Kaunos and Telmessos.
function templeTomb(k, cx, by, z0, w, h, columns = 2) {
  k.box(cx, by + h * .52, z0 - .012, w * 1.22, h * 1.16, .03, '#cdb58f');                  // dressed rock niche
  k.box(cx, by + h * .4, z0 + .006, w * .9, h * .62, .024, '#b99d74');                      // recessed pronaos wall
  const dw = w * .24, dh = h * .36;
  k.box(cx, by + .06 + dh / 2 + h * .04, z0 + .02, dw * 1.35, dh * 1.12, .016, k.pick(SAND)); // door frame
  k.box(cx, by + .06 + dh / 2 + h * .04, z0 + .03, dw, dh, .012, DARK);                       // opening
  for (let i = 0; i < 3; i++) k.box(cx, by + i * .022 + .011, z0 + .1 - i * .028, w * (1.06 - i * .05), .022, .12, k.pick(SAND)); // podium steps
  const colH = h * .56, colY = by + .066, depth = .065;
  for (const side of [-1, 1]) k.box(cx + side * w * .44, colY + colH / 2, z0 + depth * .6, w * .1, colH, depth * 1.2, k.pick(SAND)); // antae
  for (let i = 0; i < columns; i++) {
    const x = cx + (columns === 1 ? 0 : (i / (columns - 1) - .5) * w * .42);
    k.cyl(x, colY + .01, z0 + depth, w * .055, .02, 8, '#e6d2a8');
    k.add(new THREE.CylinderGeometry(w * .036, w * .042, colH - .04, 8, 1), '#e2cc9f', [x, colY + colH / 2, z0 + depth], [0, 0, 0], [1, 1, 1], .02);
    k.box(x, colY + colH - .012, z0 + depth, w * .13, .024, w * .07, '#e8d6ae');            // Ionic capital
  }
  const top = colY + colH;
  k.box(cx, top + .022, z0 + depth * .7, w * .98, .044, depth * 1.7, k.pick(SAND));          // architrave
  for (let i = 0; i < 11; i++) k.box(cx + (i / 10 - .5) * w * .9, top + .056, z0 + depth * 1.4, w * .04, .022, .025, '#e4cfa4'); // dentils
  k.box(cx, top + .075, z0 + depth * .8, w * 1.06, .022, depth * 2, '#dcc497');              // cornice
  k.prism(cx, top + .086, z0 + depth * .72, w * 1.04, h * .26, depth * 1.6, k.pick(SAND));   // pediment
  k.box(cx, top + .095, z0 + depth * 1.55, w * .62, .01, .012, '#c9ad7f');                  // tympanum shadow line
  for (const s of [-1, 0, 1]) k.box(cx + s * w * .5, top + .1 + (s ? 0 : h * .26), z0 + depth * .8, .028, .04, .028, '#e8d6ae'); // acroteria
}
// Smaller "house type" tomb: pilastered frame, flat roof beam and a door, common in Caria and Lycia.
function houseTomb(k, cx, by, z0, w, h) {
  k.box(cx, by + h * .52, z0 - .012, w * 1.25, h * 1.2, .03, '#cdb58f');
  k.box(cx, by + h * .45, z0 + .004, w * .92, h * .82, .022, k.pick(SAND));
  for (const s of [-1, 1]) k.box(cx + s * w * .43, by + h * .45, z0 + .02, w * .11, h * .86, .035, '#e2cc9f');
  k.box(cx, by + h * .9, z0 + .025, w * 1.04, h * .1, .05, '#e2cc9f');
  k.box(cx, by + h * .98, z0 + .022, w * .9, h * .07, .04, k.pick(SAND));
  k.box(cx, by + h * .34, z0 + .022, w * .38, h * .52, .012, DARK);
  k.box(cx, by + .012, z0 + .045, w * 1.08, .024, .08, k.pick(SAND));
}

function buildTombs(seed) {
  const k = new Kit(seed);
  // Cliff: a stepped limestone outcrop that rises from the road edge into the hillside.
  k.slab(-.05, .1, -.22, 2.5, 1.6, .5, '#bcb09d');
  k.slab(.15, .95, -.5, 1.8, .9, .5, '#b2a693');
  k.slab(-.2, 1.35, -.8, 1.4, .6, .45, '#c1b5a2');
  for (const [x, y, z, sx, sy, sz] of [[-1.25, .35, -.25, .45, .75, .5], [1.25, .3, -.2, .42, .65, .5], [-.9, 1.0, -.35, .55, .4, .5], [.85, 1.05, -.4, .6, .42, .48], [-.1, 1.25, -.55, .9, .35, .45],
    [.3, 1.4, -.75, .55, .32, .4], [-.55, 1.2, -.7, .5, .3, .4], [1.3, .75, -.55, .45, .45, .45], [-1.35, .8, -.55, .5, .4, .45], [0, .8, -.9, 1.3, .55, .5], [1.05, -.05, .1, .32, .3, .32], [-1.15, -.05, .12, .35, .3, .3]])
    k.rock(x, y, z, sx * .35, sy * .38, sz * .35);  // small boulders on the outcrop
  // Ledge before the main tomb.
  k.slab(.25, .1, .1, 1.0, .42, .46, '#c3b6a1');
  k.rock(.85, .05, .3, .17, .13, .14); k.rock(-.3, .03, .32, .16, .12, .14);
  templeTomb(k, .25, .31, .0, .62, .62, 2);
  templeTomb(k, -.62, .72, -.0, .34, .36, 2);
  houseTomb(k, -.85, -.02, .0, .34, .38);
  houseTomb(k, .95, .02, .0, .26, .27);
  houseTomb(k, .78, .78, -.02, .22, .22);
  // Vegetation: stone pines on the crest, cypresses at the foot, maquis on ledges.
  k.pine(.75, 1.25, -.62, 1.0); k.pine(-1.1, 1.0, -.5, .85);
  k.cypress(-.25, -.02, .42, .95); k.cypress(1.25, .3, -.15, .8); k.cypress(1.38, .3, -.0, .62);
  for (const [x, y, z, s] of [[-.4, .9, -.32, .12], [.0, 1.4, -.6, .11], [-1.3, .55, .0, .13], [1.15, .65, -.25, .1], [.65, .27, .3, .09], [-.6, .02, .4, .11], [1.15, .02, .3, .12], [-1.0, 1.15, -.65, .1], [.4, 1.53, -.7, .09], [-.15, .35, .25, .07]])
    k.bush(x, y, z, s);
  for (const [x, y, z] of [[-.05, .32, .3], [.6, .32, .28], [-.45, .0, .5], [.9, .0, .45], [-1.0, .0, .35], [.1, -.02, .7], [.75, .0, .65]]) k.tuft(x, y, z, .12);
  return k.build('Landmark: İnişdibi rock tombs');
}

// ---- Castle -----------------------------------------------------------------------------------
// Boulder spots round the castle crown (local diorama units), filled by buildCastle.
const CASTLE_ROCKS = [];
function buildCastle(seed) {
  CASTLE_ROCKS.length = 0;
  const k = new Kit(seed);
  const corners = [[-1.05, -.62], [1.0, -.72], [1.12, .5], [-.95, .62]]; // NW, NE, SE, SW (front = south = +z)
  const gate = [.25, .56];
  // The enceinte stands on a grassy bailey; the drop to the lower ground round it is filled with small boulders
  // (addLandmarks) instead of a solid plinth. The plinth's colour draws are still taken, so every other part keeps
  // exactly the tones it had.
  const shape = new THREE.Shape(corners.map(([x, z]) => new THREE.Vector2(x * 1.07, -z * 1.07)));
  { const n = new THREE.ExtrudeGeometry(shape, { depth: 1.4, bevelEnabled: false }).toNonIndexed().attributes.position.count; for (let t = 0; t < n; t += 3) k.rand(); }
  k.add(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), '#8f9b55', [0, .022, 0], [0, 0, 0], [1, 1, 1], .06);
  for (let i = 0; i < 26; i++) {
    const t = i / 26, side = Math.floor(t * 4), f = t * 4 - side, a = corners[side], b = corners[(side + 1) % 4];
    // Boulders round the hill crown: placed later on the real ground (addLandmarks), so here only their spots
    // are kept. The random draws stay as they were, so the rest of the castle is unchanged.
    const x = (a[0] + (b[0] - a[0]) * f) * 1.06, z = (a[1] + (b[1] - a[1]) * f) * 1.06, s = .07 + k.rand() * .06;
    k.rand(); const color = k.pick(ROCK), ry = k.rand() * 6.28;
    CASTLE_ROCKS.push({ x, z, s: s * .6, color, ry });
  }
  // Many more small boulders all round (a fixed hash, so the castle's own random draws are untouched).
  for (let i = 0; i < 110; i++) {
    const t = (i + hash(i, 1, 7) * .7) / 110, side = Math.floor(t * 4) % 4, f = t * 4 - Math.floor(t * 4), a = corners[side], b = corners[(side + 1) % 4], out = 1.02 + hash(i, 2, 7) * .07;  // right at the foot of the walls
    CASTLE_ROCKS.push({ x: (a[0] + (b[0] - a[0]) * f) * out, z: (a[1] + (b[1] - a[1]) * f) * out, s: (.08 + hash(i, 3, 7) * .07) * .6, color: ROCK[Math.floor(hash(i, 4, 7) * ROCK.length)], ry: hash(i, 5, 7) * 6.28 });
  }
  // Curtain walls with crenellations, and the towers: a round keep, square flankers, a round bastion.
  const wallH = .28, t = .075;
  k.wall(corners[0], corners[1], 0, wallH, t); k.wall(corners[1], corners[2], 0, wallH, t);
  k.wall(corners[3], corners[0], 0, wallH, t);
  k.wall(corners[2], [gate[0] + .17, gate[1] + .01], 0, wallH, t); k.wall([gate[0] - .17, gate[1] + .01], corners[3], 0, wallH, t);
  k.tower(corners[0][0], corners[0][1], 0, .17, .58, true);
  k.tower(corners[1][0], corners[1][1], 0, .12, .44, false);
  k.tower(corners[2][0], corners[2][1], 0, .14, .46, true);
  k.tower(corners[3][0], corners[3][1], 0, .12, .42, false);
  k.tower(-1.0, 0, 0, .1, .4, false);
  // Gatehouse with a round arch of alternating brick and stone voussoirs.
  const [gx, gz] = gate;
  k.box(gx, .21, gz, .36, .42, .2, k.pick(WALL), -.04, .045);
  k.box(gx, .3, gz + .002, .366, .025, .204, BRICK, -.04); k.box(gx, .37, gz + .002, .366, .018, .204, BRICK, -.04);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) k.box(gx + (i - 2) * .072 + s * .0, .445, gz + s * .075, .04, .05, .04, k.pick(WALL), -.04);
  k.box(gx, .1, gz + .095, .1, .2, .03, DARK, -.04);
  for (let i = 0; i <= 8; i++) { const a = Math.PI * i / 8, r = .07; k.box(gx + Math.cos(a) * r, .2 + Math.sin(a) * r, gz + .105, .026, .03, .03, i % 2 ? BRICK : '#e0d3b6', -.04 + 0); }
  k.box(gx - .1, .3, gz + .106, .02, .05, .01, DARK); k.box(gx + .1, .3, gz + .106, .02, .05, .01, DARK);
  // Byzantine chapel: cross-in-square, drum and tiled dome, apse to the east, gabled arms.
  const cx = -.08, cz = -.12;
  k.box(cx, .14, cz, .3, .24, .24, '#d8c8a6');
  k.box(cx, .2, cz, .304, .02, .244, BRICK); k.box(cx, .1, cz, .304, .015, .244, BRICK);
  k.prism(cx, .26, cz, .26, .1, .32, TILE[0], Math.PI / 2); k.prism(cx, .26, cz, .26, .1, .32, TILE[1]);
  k.cyl(cx, .37, cz, .075, .1, 10, '#d8c8a6'); k.cyl(cx, .36, cz, .077, .015, 10, BRICK);
  k.add(new THREE.SphereGeometry(.082, 10, 4, 0, 6.283, 0, Math.PI / 2), TILE[2], [cx, .42, cz]);
  k.box(cx, .53, cz, .008, .06, .008, '#d9cfbf'); k.box(cx, .545, cz, .035, .008, .008, '#d9cfbf');
  k.add(new THREE.CylinderGeometry(.08, .08, .2, 8, 1, false, 0, Math.PI), '#d8c8a6', [cx + .15, .12, cz]);
  k.add(new THREE.SphereGeometry(.082, 8, 3, 0, Math.PI, 0, Math.PI / 2), TILE[1], [cx + .15, .22, cz]);
  k.box(cx, .09, cz + .121, .05, .1, .01, DARK); k.box(cx - .151, .17, cz, .01, .06, .03, DARK);
  // Two tiled houses and ruins of an older building (column stubs, wall footings).
  for (const [x, z, w, d, r] of [[-.6, .3, .26, .18, .1], [.6, -.25, .28, .18, -.05]]) {
    k.box(x, .1, z, w, .18, d, k.pick(WALL), r); k.prism(x, .19, z, d * 1.12, .1, w * 1.08, k.pick(TILE), r + Math.PI / 2);
    k.box(x + Math.sin(r) * 0, .07, z + d / 2 + .003, .045, .1, .01, DARK, r);
  }
  for (const [x, z, h] of [[.3, .12, .14], [.42, .12, .09], [.54, .12, .16], [.3, .26, .06]]) k.cyl(x, .025 + h / 2, z, .025, h, 7, '#ddd1b5');
  k.box(.42, .04, .19, .32, .04, .02, '#cfc2a3'); k.box(.6, .04, .25, .02, .04, .18, '#cfc2a3'); k.box(.2, .05, .32, .2, .05, .02, '#cfc2a3');
  // Trees: stone pines, cypresses, maquis inside and around the walls.
  k.pine(-.75, .02, -.35, .62); k.pine(.45, .02, -.5, .55); k.pine(.9, .02, .2, .5); k.pine(-1.25, -.1, .7, .75);
  for (const [x, z, s] of [[-.35, -.35, .7], [-.25, -.4, .62], [.75, .3, .58], [.8, .38, .5], [-.3, .35, .55]]) k.cypress(x, .02, z, s);
  for (const [x, z, s] of [[.05, .25, .08], [-.55, -.1, .08], [.6, .05, .07], [-.1, .4, .07], [.15, -.45, .08], [-1.25, -.2, .12], [1.3, -.1, .12], [1.2, .7, .1], [-.5, .9, .11], [.75, .85, .11], [-1.2, .35, .1]])
    k.bush(x, z > .7 || Math.abs(x) > 1.15 ? -.08 : .02, z, s);
  for (const [x, z] of [[-.4, .1], [.1, .05], [.45, .4], [-.75, .05], [.3, -.25]]) k.tuft(x, .02, z, .1);
  return k.build('Landmark: Akyaka (Idyma) castle');
}

// Tourist places that get a map pin but no model.
const SPOTS = [
  { key: 'azmak', name: 'Kadın Azmağı', lat: 37.0567, lon: 28.3348 },
  { key: 'agacli', name: 'Ağaçlı Yol', lat: 37.0380, lon: 28.3606 },  // just east of the eucalyptus avenue (world.js eucalyptusRows), clear of it
  // The real viewpoint is higher up Sakar, beyond the map; here it sits by the Muğla road's climb, east of the castle.
  { key: 'seyir', name: 'Seyir Terası', lat: 37.0641, lon: 28.3600 },
];
const SITES = [
  { key: 'tombs', build: () => buildTombs(4401), clear: [1.5, 1.05], anchor: 'low', top: 1.7 },
  { key: 'castle', build: () => buildCastle(7703), clear: [1.75, 1.3], anchor: 'high', top: .75 },
];

// Tiny ghosts drifting around the necropolis: a low-poly sheet ghost (rounded head, flared hem with
// points) and two dark eyes, one instanced mesh each (2 draw calls). They float a little above the ground,
// bob, always look at the viewer and fade in and out. Pure decoration; they pass through rock like ghosts do.
const GHOSTS = 6, GHOST_H = .2;
function ghostBody() {
  const r = GHOST_H * .34, pts = [];
  pts.push(new THREE.Vector2(r * 1.18, 0));                              // flared hem
  pts.push(new THREE.Vector2(r * 1.02, GHOST_H * .22));
  pts.push(new THREE.Vector2(r, GHOST_H * .55));
  for (let k = 0; k <= 4; k++) { const a = k / 4 * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * r, GHOST_H * .55 + Math.sin(a) * r * 1.25)); }
  const g = new THREE.LatheGeometry(pts, 8);
  // Points along the hem: every other bottom vertex dips down.
  const a = g.attributes.position; for (let i = 0; i < a.count; i++) if (a.getY(i) < 1e-4) { const ang = Math.atan2(a.getZ(i), a.getX(i)), k = Math.round((ang + Math.PI) / (Math.PI / 4)); if (k % 2) a.setY(i, -GHOST_H * .12); }
  g.computeVertexNormals(); return g;
}
function ghostEyes() {
  const r = GHOST_H * .34, e = new THREE.SphereGeometry(GHOST_H * .065, 5, 4), y = GHOST_H * .78;
  const l = e.clone().translate(-r * .38, y, r * .86), rr = e.clone().translate(r * .38, y, r * .86); e.dispose();
  const g = mergeGeometries([l, rr], false); l.dispose(); rr.dispose(); return g;
}
function makeGhosts(group) {
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#f4f8ff', emissive: '#bcd6ff', emissiveIntensity: .55, roughness: .6, flatShading: true, transparent: true, opacity: .82, depthWrite: false });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#1c2333', transparent: true, opacity: .9, depthWrite: false });
  const body = new THREE.InstancedMesh(ghostBody(), bodyMat, GHOSTS), eyes = new THREE.InstancedMesh(ghostEyes(), eyeMat, GHOSTS);
  for (const m of [body, eyes]) { m.castShadow = m.receiveShadow = false; m.frustumCulled = false; m.renderOrder = 3; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); }
  const rnd = randomSeed(1313), wander = Array.from({ length: GHOSTS }, (_, i) => ({
    rx: .8 + rnd() * .55, rz: .15 + rnd() * .25, cz: 1.2 + rnd() * .3, fly: .1 + rnd() * .55, flySpeed: .25 + rnd() * .3, speed: (.07 + rnd() * .08) * (rnd() < .5 ? -1 : 1), phase: i / GHOSTS * Math.PI * 2 + rnd(),
    wob: 1.6 + rnd() * 1.4, bob: 1.4 + rnd() * 1.2, size: .8 + rnd() * .45, fade: .25 + rnd() * .3,
  }));
  return { body, eyes, wander, colors: [] };
}

// Places both dioramas and returns a controller that moves them live. Houses whose footprint touches a
// landmark are hidden whole (walls, roof, windows, fences, paths, chimney smoke); scattered trees and grass
// inside the footprint are hidden too. Everything is restored when a landmark moves away again.
export function addLandmarks(group, field, houses = [], values = {}, smoke = null) {
  const placed = SITES.map(site => { const mesh = site.build(); mesh.userData.landmark = site.key; group.add(mesh); const [bx, bz] = toWorld(LANDMARKS[site.key].lon, LANDMARKS[site.key].lat); return { ...site, mesh, bx, bz, x: bx, z: bz, y: 0, scale: 1, ry: 0 }; });
  // Instances that a landmark could ever cover (sliders reach ±400 m, size up to 220 %): remember their matrices once.
  const reach = 4 + 2.2 * 1.75 + 1;
  const near = (px, pz) => placed.some(s => Math.hypot(px - s.bx, pz - s.bz) < reach);
  const cache = [], m = new THREE.Matrix4(), p = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  group.traverse(o => {
    if (!o.isInstancedMesh) return; const idx = [];
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); p.setFromMatrixPosition(m); if (near(p.x, p.z)) idx.push(i, p.x, p.z); }
    if (!idx.length) return; const mats = new Float32Array(idx.length / 3 * 16);
    for (let k = 0; k < idx.length; k += 3) { o.getMatrixAt(idx[k], m); m.toArray(mats, k / 3 * 16); }
    cache.push({ o, idx, mats });
  });
  const puffs = []; if (smoke) { const a = smoke.geometry.attributes.position; for (let i = 0; i < a.count; i++) if (near(a.getX(i), a.getZ(i))) puffs.push(i, a.getY(i)); }
  const nearHouses = houses.filter(h => near(h.x, h.z));
  const inside = (px, pz, margin = 0) => placed.some(s => { const c = Math.cos(s.ry), sn = Math.sin(s.ry), dx = px - s.x, dz = pz - s.z, lx = (dx * c - dz * sn) / s.scale, lz = (dx * sn + dz * c) / s.scale, mm = margin / s.scale; return (lx / (s.clear[0] + mm)) ** 2 + (lz / (s.clear[1] + mm)) ** 2 < 1; });
  // The castle's boulders: one instanced mesh. Each spot gets a rock on the terrain, sunk a third into it, and where
  // the ground lies below the castle's floor more rocks are piled on it up to the floor, closing the drop.
  const STACK = 8;
  const rockGeo = new THREE.IcosahedronGeometry(1, 0), rp = rockGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) { const a = rp.getX(i), b = rp.getY(i), c = rp.getZ(i), k = .8 + hash(Math.round(a * 50), Math.round(b * 50), Math.round(c * 50)) * .35; rp.setXYZ(i, a * k, b * k, c * k); }
  rockGeo.computeVertexNormals();
  const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .95, flatShading: true }), CASTLE_ROCKS.length * STACK);
  rocks.castShadow = rocks.receiveShadow = true; rocks.name = 'Landmark: castle boulders'; group.add(rocks);
  const rockColor = new THREE.Color();
  const rm = new THREE.Matrix4(), rq = new THREE.Quaternion(), rv = new THREE.Vector3(), rs = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0);
  function placeRocks() {
    const s = placed.find(p => p.key === 'castle'); if (!s) return;
    const c = Math.cos(s.ry), sn = Math.sin(s.ry);
    let n = 0;
    CASTLE_ROCKS.forEach((r, i) => {
      const x0 = s.x + (r.x * c + r.z * sn) * s.scale, z0 = s.z + (-r.x * sn + r.z * c) * s.scale, sy = r.s * s.scale;
      // A scree slope: the top rock sits at the castle's floor by the wall; each one below steps down and out (away
      // from the castle) until it reaches the ground, so the pile spreads at its foot instead of standing as a column.
      const ox = x0 - s.x, oz = z0 - s.z, ol = Math.hypot(ox, oz) || 1, dx = ox / ol, dz = oz / ol;
      for (let j = 0; j < STACK; j++) {
        const x = x0 + dx * j * sy * .45 + (hash(i, j, 12) - .5) * sy * .7, z = z0 + dz * j * sy * .45 + (hash(i, j, 13) - .5) * sy * .7;
        const ground = Math.max(.02, field.height(x, z)) + sy * .35, y = Math.max(ground, s.y + sy * .2 - j * sy * .95);
        const k = .8 + hash(i, j, 11) * .45;  // each rock a little different
        rv.set(x, y, z); rq.setFromAxisAngle(yAxis, r.ry + s.ry + j * 1.7); rs.set(r.s * 1.3 * s.scale * k, sy * k, r.s * 1.1 * s.scale * k);
        rm.compose(rv, rq, rs); rocks.setMatrixAt(n, rm); rocks.setColorAt(n, rockColor.set(j ? ROCK[Math.floor(hash(i, j, 14) * ROCK.length)] : r.color)); n++;
        if (y <= ground) break;  // reached the ground
      }
    });
    rocks.count = n; rocks.instanceMatrix.needsUpdate = true; if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true; rocks.computeBoundingSphere();
  }
  function update(v = {}) {
    const val = k => Number.isFinite(v[k]) ? v[k] : LANDMARK_DEFAULTS[k];
    for (const s of placed) {
      s.scale = val(`${s.key}Scale`) / 100; s.ry = val(`${s.key}Rotate`) * Math.PI / 180;
      s.x = s.bx + val(`${s.key}East`) / 100; s.z = s.bz - val(`${s.key}North`) / 100;
      // The tomb cliff stands on the lowest ground (its back is buried in the slope); the castle crowns its hill,
      // so it sits on the highest ground and piled boulders close the drop to the lower side.
      let low = Infinity, high = -Infinity; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const h = field.height(s.x + i * .4 * s.scale, s.z + j * .28 * s.scale); low = Math.min(low, h); high = Math.max(high, h); }
      s.y = Math.max(.02, s.anchor === 'high' ? high - .02 : Math.min(field.height(s.x, s.z), low + .08));
      s.mesh.position.set(s.x, s.y, s.z); s.mesh.rotation.y = s.ry; s.mesh.scale.setScalar(s.scale); s.mesh.updateMatrixWorld();
    }
    placeRocks();
    // A house (with its yard fence at ~0.85 s) overlapping a footprint goes entirely.
    const removed = nearHouses.filter(h => inside(h.x, h.z, h.s * .9)), kept = nearHouses.filter(h => !removed.includes(h));
    const ownsHouse = (px, pz) => kept.some(h => Math.abs(h.x - px) < h.s * .62 && Math.abs(h.z - pz) < h.s * .62);
    const nearRemoved = (px, pz) => removed.some(h => Math.hypot(h.x - px, h.z - pz) < h.s * 1.3);
    for (const { o, idx, mats } of cache) {
      for (let k = 0; k < idx.length; k += 3) { const px = idx[k + 1], pz = idx[k + 2], hide = inside(px, pz) || (nearRemoved(px, pz) && !ownsHouse(px, pz)); if (hide) o.setMatrixAt(idx[k], zero); else { m.fromArray(mats, k / 3 * 16); o.setMatrixAt(idx[k], m); } }
      o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere();
    }
    if (smoke) { const a = smoke.geometry.attributes.position; for (let k = 0; k < puffs.length; k += 2) { const i = puffs[k], hide = removed.some(h => Math.hypot(h.x - a.getX(i), h.z - a.getZ(i)) < h.s * .6); a.setY(i, hide ? -60 : puffs[k + 1]); } a.needsUpdate = true; }
  }
  update(values);
  const ghosts = makeGhosts(group), gm = new THREE.Matrix4(), gq = new THREE.Quaternion(), gp = new THREE.Vector3(), gs = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  // Moves the ghosts around the tombs (wherever the tombs are placed) for time t in seconds.
  // Each ghost's base spot on its loop, its scale and heading, then a separation pass so no two overlap
  // on screen (pushed apart across the view, eased over a few frames so they glide instead of jumping).
  const base = Array.from({ length: GHOSTS }, () => new THREE.Vector3()), sep = Array.from({ length: GHOSTS }, () => new THREE.Vector3()), off = Array.from({ length: GHOSTS }, () => new THREE.Vector3());
  const sizes = new Float32Array(GHOSTS), view = new THREE.Vector3(), side = new THREE.Vector3(), diff = new THREE.Vector3();
  function tick(t, night = 0, eye = null) {
    const s = placed.find(p => p.key === 'tombs'); if (!s) return;
    const c = Math.cos(s.ry), sn = Math.sin(s.ry);
    ghosts.body.material.emissiveIntensity = .45 + night * .9;
    ghosts.wander.forEach((w, i) => {
      // Loops out in front of the façades (the cliff fills local z < 0), clear of the tombs.
      const a = w.phase + t * w.speed, lx = Math.cos(a) * w.rx + Math.sin(a * w.wob) * .06, lz = w.cz + Math.sin(a) * w.rz + Math.cos(a * w.wob * .7) * .04;
      const x = s.x + (lx * c + lz * sn) * s.scale, z = s.z + (-lx * sn + lz * c) * s.scale;
      // Fade in and out; a ghost that has faded shrinks away instead of popping.
      const vis = Math.max(0, Math.min(1, .5 + Math.sin(t * w.fade + i * 1.7) * 1.2));
      sizes[i] = vis < .02 ? 0 : w.size * (.35 + .65 * vis) * Math.min(1.6, Math.max(.8, s.scale));
      // Some skim the ground, others rise and swoop slowly (up to ~65 m above it).
      base[i].set(x, Math.max(.03, field.height(x, z)) + .05 + Math.sin(t * w.bob + i) * .025 + w.fly * (.5 + .5 * Math.sin(t * w.flySpeed + i * 2.3)), z);
    });
    // Separation across the screen: only the part of their distance that the camera sees counts.
    view.set(0, 1, 1); if (eye) view.subVectors(eye, base[0]); view.normalize(); side.crossVectors(up, view).normalize();
    for (let i = 0; i < GHOSTS; i++) sep[i].copy(base[i]);
    for (let pass = 0; pass < 4; pass++) for (let i = 0; i < GHOSTS; i++) for (let j = i + 1; j < GHOSTS; j++) {
      if (!sizes[i] || !sizes[j]) continue;
      const need = GHOST_H * 1.4 * (sizes[i] + sizes[j]) / 2;
      diff.subVectors(sep[i], sep[j]); diff.addScaledVector(view, -diff.dot(view));
      let d = diff.length(); if (d < 1e-4) { diff.copy(side).multiplyScalar(i % 2 ? 1 : -1); d = 1; } else diff.multiplyScalar(1 / d);
      if (d >= need) continue; const push = (need - d) / 2;
      sep[i].addScaledVector(diff, push); sep[j].addScaledVector(diff, -push);
    }
    for (let i = 0; i < GHOSTS; i++) {
      diff.subVectors(sep[i], base[i]); off[i].lerp(diff, .18);
      gp.copy(base[i]).add(off[i]); gp.y = Math.max(gp.y, Math.max(.03, field.height(gp.x, gp.z)) + .03);
      // They always look at the viewer (the camera), whichever way they drift.
      const hx = eye ? eye.x - gp.x : 0, hz = eye ? eye.z - gp.z : 1;
      gq.setFromAxisAngle(up, Math.atan2(hx, hz)); gs.setScalar(sizes[i]);
      gm.compose(gp, gq, gs); ghosts.body.setMatrixAt(i, gm); ghosts.eyes.setMatrixAt(i, gm);
    }
    ghosts.body.instanceMatrix.needsUpdate = ghosts.eyes.instanceMatrix.needsUpdate = true;
  }
  tick(0);
  const spots = SPOTS.map(p => { const [x, z] = toWorld(p.lon, p.lat); return { id: `landmark:${p.key}`, key: p.key, name: p.name, x, y: Math.max(.04, field.height(x, z)) + .08, z }; });
  // The model's outline (its footprint ellipse at the base and at the top), so the app can keep venue pins off it.
  const hull = s => { const c = Math.cos(s.ry), sn = Math.sin(s.ry), out = []; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, lx = Math.cos(a) * s.clear[0] * .8, lz = Math.sin(a) * s.clear[1] * .8, x = s.x + (lx * c + lz * sn) * s.scale, z = s.z + (-lx * sn + lz * c) * s.scale; out.push([x, s.y, z], [x, s.y + s.top * s.scale, z]); } return out; };
  // 1 away from the models, easing to 0 on their footprint (cars use it to dissolve before reaching them).
  function fade(px, pz) {
    let f = 1;
    for (const s of placed) {
      const c = Math.cos(s.ry), sn = Math.sin(s.ry), dx = px - s.x, dz = pz - s.z, lx = (dx * c - dz * sn) / s.scale, lz = (dx * sn + dz * c) / s.scale;
      const e = Math.hypot(lx / s.clear[0], lz / s.clear[1]); f = Math.min(f, Math.max(0, Math.min(1, (e - .8) / .5)));
    }
    return f * f * (3 - 2 * f);
  }
  return {
    update,
    tick,
    fade,
    // World-space spot just above each model, for its map pin.
    pins: () => [...placed.map(s => ({ id: `landmark:${s.key}`, key: s.key, name: LANDMARKS[s.key].name, x: s.x, y: s.y + s.top * s.scale, z: s.z, hull: hull(s) })), ...spots],
  };
}
