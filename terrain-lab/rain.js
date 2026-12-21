import * as THREE from 'three';

// Rain for the cloudy, rainy day theme (2026-12-21): thin streaks falling with a little wind slant, in a box that
// follows the view (sized to what the camera shows), drawn only while the rainy mode is on and fading in and out.
const DROPS = 1400;  // a light drizzle (2026-12-21: was a downpour at 7000)

export function addRain(scene, clipPlanes = []) {
  const pos = new Float32Array(DROPS * 6), seed = new Float32Array(DROPS * 4);
  for (let i = 0; i < DROPS; i++) { seed[i * 4] = Math.random(); seed[i * 4 + 1] = Math.random(); seed[i * 4 + 2] = Math.random(); seed[i * 4 + 3] = .7 + Math.random() * .6; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: '#dfe6ea', transparent: true, opacity: 0, depthWrite: false, fog: false, clippingPlanes: clipPlanes });
  const lines = new THREE.LineSegments(geo, mat); lines.frustumCulled = false; lines.renderOrder = 9; lines.visible = false; lines.name = 'Rain';
  scene.add(lines);
  let amount = 0, clock = 0;
  return {
    // on: 0..1 target; centre: the view's ground target; span: the visible width in world units
    update(dt, on, centre, span) {
      amount += (on - amount) * Math.min(1, dt * 1.5);
      lines.visible = amount > .01; if (!lines.visible) return;
      mat.opacity = .22 * amount; clock += dt;
      const half = span * .62, height = span * .45, fall = height * 1.1, len = span * .008, wind = .12;
      for (let i = 0; i < DROPS; i++) {
        const s = i * 4, k = i * 6, sp = seed[s + 3];
        const y = height - ((seed[s + 2] * height + clock * fall * sp) % height);
        const x = centre.x + (seed[s] * 2 - 1) * half + wind * (height - y) * .3, z = centre.z + (seed[s + 1] * 2 - 1) * half;
        pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
        pos[k + 3] = x - wind * len; pos[k + 4] = y + len * 2.6; pos[k + 5] = z;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}
