import * as THREE from 'three';

// The website hero's opening (index.html?embedded=1&build=1). The world stays hidden until the page posts
// 'venue-map:build' (or a few seconds pass), then, in about a second and a half, each step opened by a circle growing
// from the view's centre (a cheap mask: fragments outside it are discarded):
//   1. the terrain is drawn as a dense wire mesh coloured by height (the sea floor deep blue, the plain green, the
//      mountains yellow to white), its relief rising out of sea level as the circle passes,
//   2. once the mesh is complete, the map itself opens over it the same way, water included,
//   3. houses and trees grow up out of the ground as that circle passes them,
//   4. the sun/moon comes up and with it the lighting, the shadows, the lit windows and the place names.
// Standard materials get a small shader patch (the mask, chained after the other patches), and so do plain shader
// meshes such as the water; what cannot be patched (particles, sprites) is shown with the lights.
const PHASE = { mesh: [0, .6], color: [.62, 1.15], things: [.8, 1.35], light: [1.05, 1.55] };
const END = 1.6, AUTO_START_MS = 6000;
const ramp = (t, [a, b]) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const easeOut = t => 1 - Math.pow(1 - t, 3);

export function createBuildIntro({ scene, camera, controls, clouds = [], hideClouds = false, labels, houseGroup, lights, onDone }) {
  const terrainR = { value: -1 }, thingsR = { value: -1 }, centre = { value: new THREE.Vector2() }, band = { value: 8 };
  const glow = { value: new THREE.Color('#0ed9dd') };
  const wireR = { value: -1 }, wireFade = { value: 1 }, wireExag = { value: 2.4 };
  let state = 'waiting', startAsked = false, t0 = 0, reach = 120, prepared = false, autoTimer = 0;
  let world = null, terrain = null, wire = null, hidden = [], saved = null, mapParts = [], thingParts = [];
  const patched = new WeakSet();
  if (houseGroup) houseGroup.visible = false;
  if (labels) labels.style.opacity = '0';
  for (const c of clouds) c.sprite.visible = false;

  // Radial reveal for a standard material: fragments beyond the sweep are discarded, a thin cyan front glows,
  // and instanced things (trees, houses) scale up from their base as the front passes them.
  function patch(material, radius) {
    if (patched.has(material) || material.isShaderMaterial || !material.isMaterial) return false;
    patched.add(material);
    const previous = material.onBeforeCompile, cacheKey = material.customProgramCacheKey();
    material.customProgramCacheKey = () => `${cacheKey}|build-intro-v2`;
    material.onBeforeCompile = function (shader, renderer) {
      previous.call(this, shader, renderer);
      const vMain = /void\s+main\s*\(\s*\)/, fMain = shader.fragmentShader.search(vMain);
      if (!vMain.test(shader.vertexShader) || fMain < 0) return;
      Object.assign(shader.uniforms, { uBuildR: radius, uBuildC: centre, uBuildBand: band, uBuildGlow: glow });
      const head = 'uniform float uBuildR, uBuildBand; uniform vec2 uBuildC; uniform vec3 uBuildGlow; varying vec2 vBuildXZ;\n';
      // the growth of instanced things needs the begin_vertex chunk; the mask itself works on any vertex shader
      // (other patches may already have expanded the chunks), its world position taken at the end of main()
      let vs = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec2 buildBase = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xz;
            float buildGrow = smoothstep(0., uBuildBand * 1.6, uBuildR - length(buildBase - uBuildC));
            transformed *= buildGrow + sin(buildGrow * 3.14159) * .22;
          #endif`);
      const local = /\btransformed\b/.test(vs) ? 'transformed' : 'position';
      vs = vs.replace(/}\s*$/, `  vec4 buildPos = vec4(${local}, 1.);
          #ifdef USE_INSTANCING
            buildPos = instanceMatrix * buildPos;
          #endif
          vBuildXZ = (modelMatrix * buildPos).xz;\n}`);
      shader.vertexShader = head + vs;
      const open = shader.fragmentShader.indexOf('{', fMain) + 1;
      shader.fragmentShader = head + shader.fragmentShader.slice(0, open)
        + '\n  float buildD = length(vBuildXZ - uBuildC); if (buildD > uBuildR) discard;\n'
        + shader.fragmentShader.slice(open);
      shader.fragmentShader = shader.fragmentShader.replace(/}\s*$/, `  gl_FragColor.rgb += uBuildGlow * (1. - smoothstep(0., uBuildBand, uBuildR - buildD)) * .55;\n}`);
    };
    material.needsUpdate = true;
    return true;
  }
  // The same mask for a plain ShaderMaterial (the water): its world position is taken from its own vertices.
  function patchShader(material, radius) {
    if (patched.has(material) || material.isRawShaderMaterial || !material.isShaderMaterial) return false;
    const vs = material.vertexShader, fs = material.fragmentShader;
    if (!/void\s+main\s*\(\s*\)/.test(vs) || !/void\s+main\s*\(\s*\)/.test(fs)) return false;
    patched.add(material);
    Object.assign(material.uniforms, { uBuildR: radius, uBuildC: centre });
    const head = 'uniform float uBuildR; uniform vec2 uBuildC; varying vec2 vBuildXZ;\n';
    material.vertexShader = head + vs.replace(/}\s*$/, '  vBuildXZ = (modelMatrix * vec4(position, 1.)).xz;\n}');
    const main = material.fragmentShader.search(/void\s+main\s*\(\s*\)/), open = material.fragmentShader.indexOf('{', main) + 1;
    material.fragmentShader = head + fs.slice(0, open) + '\n  if (length(vBuildXZ - uBuildC) > uBuildR) discard;\n' + fs.slice(open);
    material.needsUpdate = true;
    return true;
  }
  const materialsOf = o => o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];

  // A dense wire mesh over the terrain's own height field, coloured by height and lifted a hair above it.
  // As the circle passes, each vertex rises (or, under the sea, sinks) from sea level to its real height.
  function makeWire(mesh) {
    const pos = mesh.geometry.attributes.position, n = pos.count;
    let nx = 1; while (nx < n && pos.getX(nx) > pos.getX(nx - 1)) nx++;
    const nz = Math.floor(n / nx), step = Math.max(2, Math.round(Math.max(nx, nz) / 150)), points = [];
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) { const y = pos.getY(i); if (y < lo) lo = y; if (y > hi) hi = y; }
    const at = (x, z) => { const i = z * nx + x; return [pos.getX(i), pos.getY(i) + .12, pos.getZ(i)]; };
    for (let z = 0; z < nz; z += step) for (let x = 0; x + step < nx; x += step) points.push(...at(x, z), ...at(x + step, z));
    for (let x = 0; x < nx; x += step) for (let z = 0; z + step < nz; z += step) points.push(...at(x, z), ...at(x, z + step));
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, fog: false, blending: THREE.AdditiveBlending,
      uniforms: { uR: wireR, uMap: terrainR, uC: centre, uBand: band, uFade: wireFade, uExag: wireExag, uHi: { value: Math.max(hi, 1) } },
      // relief exaggerated while the mesh draws (sea floor down, peaks up), easing back to true height as the map opens
      vertexShader: `uniform float uR, uBand, uExag; uniform vec2 uC; varying vec2 vXZ; varying float vH;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.); vXZ = w.xz; vH = w.y - .12;
          float grow = smoothstep(0., uBand * 3., uR - length(w.xz - uC));
          w.y *= grow * uExag; gl_Position = projectionMatrix * viewMatrix * w; }`,
      // the app's palette by height: sea floor blue, shore cyan, plain green, hills yellow, mountains orange to pink, peaks white
      fragmentShader: `uniform float uR, uMap, uBand, uFade, uHi; uniform vec2 uC; varying vec2 vXZ; varying float vH;
        vec3 heightColor(float h){
          if (h < -.3) return vec3(.17, .36, 1.);
          float k = h / uHi;
          vec3 c = mix(vec3(.05, .85, .87), vec3(.09, .79, .39), smoothstep(.0, .06, k));
          c = mix(c, vec3(1., .78, 0.), smoothstep(.12, .3, k));
          c = mix(c, vec3(.87, .37, .15), smoothstep(.35, .55, k));
          c = mix(c, vec3(.88, .05, .45), smoothstep(.6, .78, k));
          return mix(c, vec3(1.), smoothstep(.82, 1., k)); }
        void main(){ float d = length(vXZ - uC); if (d > uR || d < uMap - uBand * .4) discard;
          float front = 1. - smoothstep(0., uBand * 2.5, uR - d);
          vec3 c = pow(heightColor(vH), vec3(2.2));
          gl_FragColor = vec4(mix(c, vec3(1.), front * .5) * (.9 + front * 1.6) * uFade, 1.); }`,
    });
    const lines = new THREE.LineSegments(geometry, material); lines.frustumCulled = false; lines.renderOrder = 5;
    lines.position.copy(mesh.position); lines.quaternion.copy(mesh.quaternion); lines.scale.copy(mesh.scale);
    return lines;
  }

  function prepare({ world: group, houses, terrain: terrainMesh }) {
    if (state === 'done') return;
    if (wire) { wire.removeFromParent(); wire.geometry.dispose(); wire.material.dispose(); }
    world = group; terrain = terrainMesh; hidden = [];
    for (const part of [group, houses]) part?.traverse(o => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
      const mats = materialsOf(o);
      const ok = o.isMesh && mats.length && mats.every(m => !m.isShaderMaterial);
      if (ok) { for (const m of mats) patch(m, o === terrainMesh ? terrainR : thingsR); (o === terrainMesh ? mapParts : thingParts).push(o); }
      else if (o.isMesh && mats.length && mats.every(m => patched.has(m) || patchShader(m, terrainR))) mapParts.push(o);
      else if (o.visible) { hidden.push(o); o.visible = false; }
    });
    if (houseGroup) houseGroup.visible = true;
    wire = makeWire(terrainMesh); group.add(wire);
    prepared = true;
    if (startAsked) begin(); else { clearTimeout(autoTimer); autoTimer = setTimeout(start, AUTO_START_MS); }
  }
  function begin() {
    if (state !== 'waiting' || !prepared) return;
    clearTimeout(autoTimer);
    // the sweep starts at the view's centre and reaches past the corners of what the camera sees
    const halfW = (camera.right - camera.left) / (2 * camera.zoom), halfH = (camera.top - camera.bottom) / (2 * camera.zoom);
    reach = Math.hypot(halfW, halfH) * 1.9; band.value = Math.max(2, reach * .07);
    centre.value.set(controls.target.x, controls.target.z);
    state = 'run'; t0 = performance.now();
    // Efficiency: nothing is drawn before its circle starts (the scene rendered fully masked while waiting, so
    // every shader is already compiled and showing it later costs no hitch).
    for (const o of [...mapParts, ...thingParts]) if (o.visible) { o.userData.buildShow = true; o.visible = false; }
  }
  function start() { startAsked = true; begin(); }

  const sky = new THREE.Color(), fog = new THREE.Color(), black = new THREE.Color(0, 0, 0);
  let skySaved = false, shownWater = false, shownRest = false, labelsOn = false, mapOn = false, thingsOn = false, shadowsOn = false;
  function before() {
    if (state === 'done') return;
    const t = state === 'run' ? (performance.now() - t0) / 1000 : 0;
    wireR.value = state === 'run' ? easeOut(ramp(t, PHASE.mesh)) * reach : -1;
    wireFade.value = 1 - ramp(t, [PHASE.color[1] - .05, PHASE.color[1] + .25]);
    wireExag.value = 1 + 1.4 * (1 - easeOut(ramp(t, [PHASE.color[0] - .15, PHASE.color[0] + .5])));
    terrainR.value = state === 'run' && t > PHASE.color[0] ? easeOut(ramp(t, PHASE.color)) * reach : -1;
    thingsR.value = state === 'run' && t > PHASE.things[0] ? easeOut(ramp(t, PHASE.things)) * reach : -1;
    if (state === 'run' && !mapOn && t > PHASE.color[0]) { mapOn = true; for (const o of mapParts) if (o.userData.buildShow) o.visible = true; }
    if (state === 'run' && !thingsOn && t > PHASE.things[0]) { thingsOn = true; for (const o of thingParts) if (o.userData.buildShow) o.visible = true; }
    if (state === 'run' && !shownWater && t > PHASE.color[1]) { shownWater = true; for (const o of hidden) if (o.isMesh) o.visible = true; }
    if (state === 'run' && !shownRest && t > PHASE.light[0]) { shownRest = true; for (const o of hidden) o.visible = true; if (!hideClouds) for (const c of clouds) c.sprite.visible = true; }
    if (state === 'run' && !labelsOn && t > PHASE.light[0] + .3 && labels) { labelsOn = true; labels.style.transition = 'opacity .6s'; labels.style.opacity = '1'; }
    // lights: flat fill while the mesh and colours come in, then the key light (sun or moon) rises with its shadows
    // the sky and fog stay black until the map's colours open (the mesh draws on black)
    const C = state === 'run' ? easeOut(ramp(t, PHASE.color)) : 0;
    if (scene?.background?.isColor) { sky.copy(scene.background); fog.copy(scene.fog?.color ?? sky); skySaved = true;
      scene.background.lerpColors(black, sky, C); scene.fog?.color.lerpColors(black, fog, C); }
    const L = state === 'run' ? easeOut(ramp(t, PHASE.light)) : 0, l = lights;
    saved = [l.sun.intensity, l.moon.intensity, l.bounce.intensity, l.hemisphere.intensity, l.ambient.intensity];
    l.sun.intensity *= L; l.moon.intensity *= L; l.bounce.intensity *= L;
    l.hemisphere.intensity *= 1.9 - .9 * L; l.ambient.intensity *= 1.9 - .9 * L;
    for (const m of l.windows()) m.emissiveIntensity *= L;
    if (state === 'run' && t > END) finish();
  }
  function after() {
    if (skySaved) { scene.background.copy(sky); scene.fog?.color.copy(fog); skySaved = false; }
    if (!saved) return;
    const l = lights;
    [l.sun.intensity, l.moon.intensity, l.bounce.intensity, l.hemisphere.intensity, l.ambient.intensity] = saved;
    saved = null;
  }
  function finish() {
    state = 'done'; terrainR.value = thingsR.value = 1e7; glow.value.setRGB(0, 0, 0);
    for (const o of [...mapParts, ...thingParts]) if (o.userData.buildShow) { o.visible = true; delete o.userData.buildShow; }
    for (const o of hidden) o.visible = true; if (!hideClouds) for (const c of clouds) c.sprite.visible = true;
    if (labels) labels.style.opacity = '1';
    if (wire) { wire.removeFromParent(); wire.geometry.dispose(); wire.material.dispose(); wire = null; }
    onDone?.();
  }
  return { prepare, start, before, after, get running() { return state !== 'done'; } };
}
