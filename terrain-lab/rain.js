import * as THREE from 'three';
import { cloudUniforms } from './clouds.js';

// Rain for the cloudy, rainy day theme (2026-12-21): thin streaks with a little wind slant, in a box that follows the
// view (sized to what the camera shows), drawn only while the rainy mode is on and fading in and out.
// The drops come from the clouds already drifting over the map: each one starts where the moving cloud field (the
// same field the cloud shadows are drawn from, clouds.js) is thick, and drifts on with it, so the rain falls in
// patches under the clouds and the gaps between them stay dry.
const DROPS = 1400;  // a light drizzle

// The cloud field of clouds.js (CLOUD_GLSL) on the CPU, from the same lattice texture.
const N = 256;
function lattice(data, x, y) { x = ((x % N) + N) % N; y = ((y % N) + N) % N; return data[(y * N + x) * 4] / 255; }
function noise(data, px, py) {
  const ix = Math.floor(px), iy = Math.floor(py); let fx = px - ix, fy = py - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = lattice(data, ix, iy), b = lattice(data, ix + 1, iy), c = lattice(data, ix, iy + 1), d = lattice(data, ix + 1, iy + 1);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
}
function cloudDensity(x, z) {
  const u = cloudUniforms, data = u.uCloudNoise.value?.image?.data; if (!data) return 1;
  const s = Math.max(u.uCloudScale.value, .01), dir = u.uCloudDir.value, t = u.uTime.value * .02;
  let px = (x - u.uCloudOffset.value.x) / s, py = (z - u.uCloudOffset.value.y) / s, v = 0, a = .5;
  for (let i = 0; i < 4; i++) { v += a * noise(data, px, py); const rx = .8 * px + .6 * py, ry = -.6 * px + .8 * py; px = rx * 2.03 + dir.x * t; py = ry * 2.03 + dir.y * t; a *= .5; }
  const edge = 1 - u.uCloudCover.value, k = Math.min(1, Math.max(0, (v - (edge - .12)) / .24));
  return k * k * (3 - 2 * k);
}

export function addRain(scene, clipPlanes = []) {
  const pos = new Float32Array(DROPS * 6), drop = new Float32Array(DROPS * 5);  // x, z, phase, speed, cycle
  for (let i = 0; i < DROPS; i++) { drop[i * 5 + 2] = Math.random(); drop[i * 5 + 3] = .7 + Math.random() * .6; drop[i * 5 + 4] = -1; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: '#dfe6ea', transparent: true, opacity: 0, depthWrite: false, fog: false, clippingPlanes: clipPlanes });
  const lines = new THREE.LineSegments(geo, mat); lines.frustumCulled = false; lines.renderOrder = 9; lines.visible = false; lines.name = 'Rain';
  scene.add(lines);
  let amount = 0, clock = 0; const lastOffset = new THREE.Vector2().copy(cloudUniforms.uCloudOffset.value), drift = new THREE.Vector2();
  return {
    // on: 0..1 target; centre: the view's ground target; span: the visible width in world units
    update(dt, on, centre, span) {
      amount += (on - amount) * Math.min(1, dt * 1.5);
      drift.subVectors(cloudUniforms.uCloudOffset.value, lastOffset); lastOffset.copy(cloudUniforms.uCloudOffset.value);
      lines.visible = amount > .01; if (!lines.visible) return;
      mat.opacity = .22 * amount; clock += dt;
      const half = span * .62, height = span * .45, fall = height * 1.1, len = span * .008, wind = .12;
      for (let i = 0; i < DROPS; i++) {
        const s = i * 5, k = i * 6, t = drop[s + 2] + clock * fall * drop[s + 3] / height, cycle = Math.floor(t), y = height * (1 - (t - cycle));
        if (cycle !== drop[s + 4] || Math.abs(drop[s] - centre.x) > half * 1.2 || Math.abs(drop[s + 1] - centre.z) > half * 1.2) {
          // a new drop: from under a thick part of the clouds, or none this time round
          drop[s + 4] = cycle; drop[s] = NaN;
          for (let tries = 0; tries < 6; tries++) {
            const x = centre.x + (Math.random() * 2 - 1) * half, z = centre.z + (Math.random() * 2 - 1) * half, d = cloudDensity(x, z);
            if (d > .35 && Math.random() < d) { drop[s] = x; drop[s + 1] = z; break; }
          }
        } else if (drop[s] === drop[s]) { drop[s] += drift.x; drop[s + 1] += drift.y; }  // drifting on with the clouds
        if (drop[s] !== drop[s]) { pos.fill(0, k, k + 6); pos[k + 1] = pos[k + 4] = -50; continue; }
        const x = drop[s] + wind * (height - y) * .3, z = drop[s + 1];
        pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
        pos[k + 3] = x - wind * len; pos[k + 4] = y + len * 2.6; pos[k + 5] = z;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}
