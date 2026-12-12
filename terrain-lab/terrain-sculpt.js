// Terrain brush (2026-12-12): raise, lower or flatten the map's ground inside a circle drawn on the mesh.
// Every dab of the brush is kept as an edit { m: 'raise'|'lower'|'flat', x, z, r, a, h? } (world units, 1 = 100 m)
// and replayed, in order, on top of the heightfield whenever the world is built (world.js makeField), so the shape
// survives every rebuild. The list is saved in this browser and, with "Kaydet", to data/terrain-edits.json, which
// the app's map loads too (the newer of the two wins, like houses.json).
import * as THREE from 'three';

const STORE_KEY = 'akyaka:terrain-edits:v1';
let edits = [];

export async function loadSculpt() {
  let bundled = {}, local = {};
  try { const r = await fetch(new URL('./data/terrain-edits.json', import.meta.url), { cache: 'no-store' }); if (r.ok) bundled = await r.json(); } catch {}
  try { local = JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch {}
  const pick = local.savedAt && (!bundled.savedAt || local.savedAt >= bundled.savedAt) ? local : bundled;
  edits = Array.isArray(pick.edits) ? pick.edits.filter(e => e && Number.isFinite(e.x) && Number.isFinite(e.z) && e.r > 0) : [];
}
const payload = () => ({ version: 1, savedAt: new Date().toISOString(), edits: edits.map(e => ({ m: e.m, x: +e.x.toFixed(4), z: +e.z.toFixed(4), r: +e.r.toFixed(3), a: +e.a.toFixed(5), ...(e.m === 'flat' ? { h: +e.h.toFixed(5) } : {}) })) });
const falloff = t => { t = 1 - t; return t <= 0 ? 0 : t * t * (3 - 2 * t); };   // 1 at the centre, 0 at the rim, smooth

// One dab on a heightfield grid (nx × nz cells over the world); returns the touched index range.
function dab(heights, grid, e) {
  const { nx, nz, stride, xAt, zAt, toI, toJ } = grid;
  const i0 = Math.max(0, Math.floor(toI(e.x - e.r))), i1 = Math.min(nx, Math.ceil(toI(e.x + e.r))), j0 = Math.max(0, Math.floor(toJ(e.z - e.r))), j1 = Math.min(nz, Math.ceil(toJ(e.z + e.r)));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const d = Math.hypot(xAt(i) - e.x, zAt(j) - e.z); if (d >= e.r) continue;
    const w = falloff(d / e.r), k = j * stride + i;
    if (e.m === 'raise') heights[k] += e.a * w; else if (e.m === 'lower') heights[k] -= e.a * w; else heights[k] += (e.h - heights[k]) * Math.min(1, e.a * w);
  }
  return [i0, i1, j0, j1];
}
// world.js: replay every edit on a freshly built heightfield.
export function applySculpt(heights, nx, nz, stride, xAt, zAt, width, depth) {
  if (!edits.length) return;
  const grid = { nx, nz, stride, xAt, zAt, toI: x => (x / width + .5) * nx, toJ: z => (z / depth + .5) * nz };
  for (const e of edits) dab(heights, grid, e);
}

export function createSculptEditor({ camera, controls, root, getField, getTerrain, width, depth, onCommit }) {
  const $ = id => document.getElementById(id);
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let mode = 'raise', painting = null, commitTimer = 0, last = 0;
  const strokes = [];   // dabs per stroke, for undo
  const radius = $('sculpt-radius'), strength = $('sculpt-strength');
  const status = t => { $('sculpt-status').textContent = t; };
  const count = () => { $('sculpt-count').textContent = edits.length ? `${edits.length} fırça darbesi` : 'Düzenleme yok'; };
  const store = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(payload())); } catch {} };
  const open = () => !$('sculpt-panel').hidden;
  const R = () => Number(radius.value) / 100, A = () => Number(strength.value) / 100;

  // Brush ring: a circle laid on the terrain under the pointer.
  const ringGeo = new THREE.BufferGeometry(); ringGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(97 * 3), 3));
  const ring = new THREE.Line(ringGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9, depthTest: false }));
  ring.renderOrder = 999; ring.frustumCulled = false; ring.visible = false;
  let ringParent = null;
  function placeRing(p) {
    const field = getField(), terrain = getTerrain(); if (!field || !terrain || !p) { ring.visible = false; return; }
    if (ringParent !== terrain.parent) { ring.removeFromParent(); terrain.parent.add(ring); ringParent = terrain.parent; }
    const a = ringGeo.attributes.position.array, r = R();
    for (let i = 0; i <= 96; i++) { const t = i / 96 * Math.PI * 2, x = p.x + Math.cos(t) * r, z = p.z + Math.sin(t) * r; a[i * 3] = x; a[i * 3 + 1] = Math.max(field.height(x, z), -.01) + .004; a[i * 3 + 2] = z; }
    ringGeo.attributes.position.needsUpdate = true; ring.material.color.set(mode === 'raise' ? 0xfff2b0 : mode === 'lower' ? 0x9fd8ff : 0xffffff); ring.visible = true;
  }
  function ground(e) {
    const field = getField(); if (!field) return null;
    const r = root.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); camera.updateMatrixWorld(); raycaster.setFromCamera(ndc, camera);
    const { origin: o, direction: dir } = raycaster.ray; if (dir.y > -1e-4) return null;
    const above = t => o.y + dir.y * t - Math.max(-.02, field.height(o.x + dir.x * t, o.z + dir.z * t));
    let t0 = (60 - o.y) / dir.y, t1 = (-1 - o.y) / dir.y, prev = t0; const n = 500, step = (t1 - t0) / n;
    for (let i = 1; i <= n; i++) { const t = t0 + step * i; if (above(t) <= 0) { let a = prev, b = t; for (let j = 0; j < 22; j++) { const m = (a + b) / 2; if (above(m) > 0) a = m; else b = m; } return { x: o.x + dir.x * b, z: o.z + dir.z * b }; } prev = t; }
    return null;
  }
  // A dab goes into the list and straight onto the live field and mesh (normals at the end of the stroke).
  function apply(p, shift) {
    const field = getField(), terrain = getTerrain(); if (!field || !terrain) return;
    const m = shift ? (mode === 'raise' ? 'lower' : mode === 'lower' ? 'raise' : mode) : mode;
    const e = { m, x: p.x, z: p.z, r: R(), a: m === 'flat' ? .08 + .5 * A() : .003 + .03 * A() };   // ~0.2–2 m (real) a dab at the centre
    if (m === 'flat') e.h = painting.flatH ??= field.height(p.x, p.z);
    edits.push(e);
    const grid = { nx: field.nx, nz: field.nz, stride: field.stride, xAt: field.xAt, zAt: field.zAt, toI: x => (x / width + .5) * field.nx, toJ: z => (z / depth + .5) * field.nz };
    const [i0, i1, j0, j1] = dab(field.heights, grid, e), pos = terrain.geometry.attributes.position, arr = pos.array;
    if (pos.count === field.count) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * field.stride + i; arr[k * 3 + 1] = field.heights[k]; }
    pos.needsUpdate = true; painting.dirty = true;
  }
  root.addEventListener('pointerdown', e => {
    if (!open() || e.button !== 0) return; const p = ground(e); if (!p) return;
    e.stopPropagation(); e.preventDefault(); painting = { pointer: e.pointerId, flatH: null, start: edits.length, dirty: false };
    root.setPointerCapture(e.pointerId); controls.enabled = false; apply(p, e.shiftKey); last = performance.now(); placeRing(p);
    // Holding still keeps working the same spot.
    painting.at = p; painting.shift = e.shiftKey; painting.timer = setInterval(() => { if (painting?.at && performance.now() - last > 80) { last = performance.now(); apply(painting.at, painting.shift); } }, 90);
  }, true);
  root.addEventListener('pointermove', e => {
    if (!open()) return; const p = ground(e); placeRing(p);
    if (!painting || e.pointerId !== painting.pointer || !p) return;
    painting.at = p; painting.shift = e.shiftKey; const now = performance.now(); if (now - last < 45) return; last = now; apply(p, e.shiftKey);
  }, true);
  const end = e => {
    if (!painting || e.pointerId !== painting.pointer) return;
    root.releasePointerCapture(e.pointerId); controls.enabled = true; clearInterval(painting.timer);
    const terrain = getTerrain(); if (painting.dirty && terrain) terrain.geometry.computeVertexNormals();
    strokes.push(edits.length - painting.start); painting = null; store(); count(); status('Kaydedildi (tarayıcıda) · harita yenileniyor');
    clearTimeout(commitTimer); commitTimer = setTimeout(() => { onCommit(); status('Tarayıcıda kayıtlı'); }, 600);
  };
  root.addEventListener('pointerup', end, true); root.addEventListener('pointercancel', end, true);
  root.addEventListener('pointerleave', () => { if (!painting) ring.visible = false; });
  // Alt + wheel: brush size.
  root.addEventListener('wheel', e => {
    if (!open() || !e.altKey) return; e.preventDefault(); e.stopPropagation();
    radius.value = String(Math.max(Number(radius.min), Math.min(Number(radius.max), Number(radius.value) * Math.exp(-(e.deltaY || e.deltaX) * .0015)))); sync();
  }, { capture: true, passive: false });

  function sync() { $('sculpt-radius-value').textContent = `${Math.round(R() * 100)} m`; $('sculpt-strength-value').textContent = `${strength.value}%`; }
  radius.addEventListener('input', sync); strength.addEventListener('input', sync);
  for (const b of document.querySelectorAll('[data-sculpt-mode]')) b.addEventListener('click', () => { mode = b.dataset.sculptMode; for (const o of document.querySelectorAll('[data-sculpt-mode]')) o.setAttribute('aria-pressed', String(o === b)); });
  const undoStroke = () => { if (!edits.length) return; const n = Math.max(1, strokes.pop() ?? 1); edits.splice(-n); store(); count(); status('Geri alındı'); onCommit(); };
  $('sculpt-undo').addEventListener('click', undoStroke);
  $('sculpt-clear').addEventListener('click', () => { if (!edits.length || !confirm('Bütün yükseklik düzenlemeleri silinsin mi?')) return; edits = []; strokes.length = 0; store(); count(); status('Temizlendi'); onCommit(); });
  window.addEventListener('keydown', e => { if (open() && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoStroke(); } });
  $('sculpt-save').addEventListener('click', async () => {
    const text = JSON.stringify(payload(), null, 1) + '\n'; store();
    if (typeof window.showSaveFilePicker === 'function') {
      try { const h = await window.showSaveFilePicker({ suggestedName: 'terrain-edits.json', types: [{ description: 'Akyaka arazi düzenlemeleri', accept: { 'application/json': ['.json'] } }] }); const w = await h.createWritable(); await w.write(text); await w.close(); status('terrain-edits.json kaydedildi'); return; }
      catch (err) { if (err.name === 'AbortError') { status('Tarayıcıda kayıtlı'); return; } }
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = document.createElement('a'); a.href = url; a.download = 'terrain-edits.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
    status('terrain-edits.json indirildi · terrain-lab/data klasörüne taşı');
  });
  function openPanel(o) { $('sculpt-panel').hidden = !o; $('sculpt-tool').setAttribute('aria-expanded', String(o)); if (!o) ring.visible = false; if (o && !$('houses-panel').hidden) $('houses-close').click(); }
  $('sculpt-tool').addEventListener('click', () => openPanel($('sculpt-panel').hidden));
  $('sculpt-close').addEventListener('click', () => openPanel(false));
  $('houses-tool').addEventListener('click', () => { if (open()) openPanel(false); });
  openPanel(false); sync(); count();
}

// The app's map follows the studio live when both run in the same browser.
export function watchSculpt(onChange) {
  window.addEventListener('storage', e => { if (e.key !== STORE_KEY || !e.newValue) return; try { const v = JSON.parse(e.newValue); edits = Array.isArray(v.edits) ? v.edits : []; onChange(); } catch {} });
}
