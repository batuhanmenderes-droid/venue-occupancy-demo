import * as THREE from 'three';

// The app's heat clouds (crowd blobs), drawn inside the 3D map since 2026-12-21. They used to be a second WebGL
// canvas in the app, laid over this iframe with a CSS blend and fed the venues' screen spots by message, so they
// trailed the map by a frame or more and cost a second full-screen composite. Now the app sends the clouds once
// (colours, lobes, size in metres) and the map draws them in the same frame as the terrain: each cloud sits on its
// venue's ground spot, projected with this frame's camera, so it never slides.
// The look is the app's heat renderer (react-app/src/map/heat-renderer.ts): instanced lobes orbiting the venue with
// thin trails, at low resolution into their own layer (higher crowd levels first wipe part of the lower ones'
// glow), then laid over the finished frame — added ('lighter') or blended normally.
const TRAIL = 20, TRAIL_SPAN = .18, STRIDE = 18;

const VERTEX = `
#define TRAIL_SPAN ${TRAIL_SPAN.toFixed(3)}
attribute vec3 cloud;attribute vec4 lobe;attribute vec4 timing;attribute vec3 color;attribute vec3 alt;attribute float trail;
uniform vec2 viewport;uniform float time,blur,texel;uniform bool wipe;
varying vec2 vUv;varying vec3 tint;varying vec2 opacity;
void main(){
  vec2 corner=position.xy;
  float cycle=fract(time*lobe.w*.16+timing.x/6.2831853-trail*TRAIL_SPAN);
  float flight=smoothstep(0.,.28,cycle)*(1.-smoothstep(.70,1.,cycle));
  float turn=smoothstep(.20,.78,cycle);
  float a=lobe.x+turn*4.712389,dist=lobe.y*flight*1.28;
  float swell=sin(cycle*6.2831853)*.30;
  vec2 center=cloud.xy+vec2(cos(a),sin(a))*dist*cloud.z;
  float r=cloud.z*lobe.z*(1.+swell*.22);
  if(trail>0.)r=max(cloud.z*lobe.z*mix(.16,.05,trail),texel*mix(1.6,.9,trail));
  if(wipe){center=cloud.xy;r=cloud.z;}
  if(trail==0.)r+=blur*.8;
  vec2 p=center+corner*r;
  gl_Position=vec4(p.x/viewport.x*2.-1.,1.-p.y/viewport.y*2.,0.,1.);
  vUv=corner;tint=mix(color,alt,(sin(time*.45+timing.x*2.3)+1.)*.5);
  opacity=timing.zw*(wipe||lobe.y==0.?1.:mix(.42,1.,flight));
  if(trail>0.)opacity=vec2(timing.z*(1.-trail)*.6*flight);
}`;
const FRAGMENT = `
uniform bool wipe;varying vec2 vUv;varying vec3 tint;varying vec2 opacity;
void main(){
  float d=length(vUv);
  if(d>=1.)discard;
  float mid=wipe?.55:.38;
  float a=d<mid?mix(opacity.x,opacity.y,smoothstep(0.,mid,d)):opacity.y*(1.-smoothstep(mid,1.,d));
  vec3 c=clamp(mix(vec3(dot(tint,vec3(.2126,.7152,.0722))),tint,1.15),0.,1.);
  gl_FragColor=vec4(c*a,a);
}`;

const rgb = hex => { const n = parseInt(String(hex || '#000000').slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const grey = hex => { if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return false; const c = rgb(hex).map(v => v * 255); return Math.max(...c) - Math.min(...c) <= 24; };

export function createHeatLayer(renderer) {
  const scene = new THREE.Scene(), cam = new THREE.Camera();
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  let data = new Float32Array(1024 * STRIDE), buffer = null;
  function attach() {
    buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE); buffer.setUsage(THREE.DynamicDrawUsage);
    let o = 0; for (const [name, size] of [['cloud', 3], ['lobe', 4], ['timing', 4], ['color', 3], ['alt', 3], ['trail', 1]]) { geo.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, o)); o += size; }
  }
  attach();
  const uniforms = { viewport: { value: new THREE.Vector2(1, 1) }, time: { value: 0 }, blur: { value: 0 }, texel: { value: 1 }, wipe: { value: false } };
  const material = wipe => new THREE.ShaderMaterial({
    uniforms: { ...uniforms, wipe: { value: wipe } }, vertexShader: VERTEX, fragmentShader: FRAGMENT,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,  // the y flip to screen pixels turns the quads round
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: wipe ? THREE.ZeroFactor : THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: wipe ? THREE.ZeroFactor : THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const drawMat = material(false), wipeMat = material(true);
  const mesh = new THREE.Mesh(geo, drawMat); mesh.frustumCulled = false; scene.add(mesh);
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
  // laying the layer over the finished frame (premultiplied colour): added, or blended normally
  const over = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { layer: { value: target.texture } }, depthTest: false, depthWrite: false, transparent: true,
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: 'uniform sampler2D layer;varying vec2 vUv;void main(){gl_FragColor=texture2D(layer,vUv);}',
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  }));
  over.frustumCulled = false; const overScene = new THREE.Scene(); overScene.add(over);

  const frameClouds = [], groups = new Map();
  let blobs = [], style = { res: .25, core: 1, edge: .08, blur: 0, speed: 1, blend: 'lighter', scale: 1 }, shifts = {}, shown = false;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  function fill(items, erase, trails) {
    let count = 0;
    const need = items.reduce((n, b) => n + (erase ? 1 : b.lobes.length * (trails ? TRAIL + 1 : 1)), 0);
    if (data.length < need * STRIDE) { data = new Float32Array(need * STRIDE * 2); attach(); }
    for (const b of items) {
      const c = erase ? [0, 0, 0] : b.rgb, a = erase ? c : b.altRgb;
      const lobes = erase ? [{ ang: 0, dist: 0, size: 1, speed: 0, phase: 0, wave: 0 }] : b.lobes;
      for (const l of lobes) {
        const weight = b.strength * (1 - l.dist * .5), steps = trails && !erase && l.dist > 0 ? TRAIL : 0;
        const core = erase ? b.override : Math.min(1, style.core * 2.6 * weight), edge = erase ? b.override * .5 : Math.min(1, style.edge * 1.5 * weight);
        for (let k = steps; k >= 0; k--) {   // written in place: no temporary arrays per instance
          const o = count++ * STRIDE;
          data[o] = b.x; data[o + 1] = b.y; data[o + 2] = b.radius; data[o + 3] = l.ang; data[o + 4] = l.dist; data[o + 5] = l.size;
          data[o + 6] = l.speed; data[o + 7] = l.phase; data[o + 8] = l.wave; data[o + 9] = core; data[o + 10] = edge;
          data[o + 11] = c[0]; data[o + 12] = c[1]; data[o + 13] = c[2]; data[o + 14] = a[0]; data[o + 15] = a[1]; data[o + 16] = a[2]; data[o + 17] = k / TRAIL;
        }
      }
    }
    buffer.needsUpdate = true; buffer.updateRanges?.splice?.(0); geo.instanceCount = count;
    return count;
  }

  return {
    // from the app: the clouds (id, lat, lon, colours, lobes, strength, size in metres) and the heat style
    set(next) {
      // per cloud, once: its colours and how far its lobes reach (in radii), so a frame allocates nothing for them
      if (Array.isArray(next.blobs)) blobs = next.blobs.filter(b => !grey(b.color)).map(b => ({ ...b, rgb: rgb(b.color), altRgb: rgb(grey(b.alt) || !b.alt ? b.color : b.alt),
        reachK: 1.28 * Math.max(0, ...b.lobes.map(l => l.dist)) + 1.22 * Math.max(.75, ...b.lobes.map(l => l.size)), x: 0, y: 0, radius: 0 }));
      if (next.style) style = { ...style, ...next.style };
      if (next.shifts) shifts = next.shifts;
      if ('shown' in next) shown = !!next.shown;
    },
    get active() { return shown && blobs.length > 0; },
    // after the frame is rendered: spot(b) → [x, y] in CSS pixels or null; ppm: pixels per metre
    render(w, h, spot, ppm) {
      if (!shown || !blobs.length || w <= 0 || h <= 0) return;
      const res = Math.max(.25, Math.min(2, style.res || .5)), cw = Math.max(1, Math.round(w * res)), ch = Math.max(1, Math.round(h * res));
      if (target.width !== cw || target.height !== ch) target.setSize(cw, ch);
      const responsive = Math.min(1, Math.max(.28, w / 1000)), clouds = frameClouds; clouds.length = 0;
      for (const b of blobs) {
        const p = spot(b); if (!p) continue;
        let radius = Math.max(b.meters * ppm, b.minPx * responsive) * (style.scale || 1);
        if (w < 640) radius = Math.min(radius, w * .19) * 1.3;
        if (radius < .5) continue;
        const d = shifts[b.id], x = p[0] + (d?.x || 0), y = p[1] + (d?.y || 0), reach = radius * b.reachK + (style.blur || 0);
        if (x + reach < 0 || y + reach < 0 || x - reach > w || y - reach > h) continue;
        b.x = x; b.y = y; b.radius = radius; clouds.push(b);
      }
      const trails = !still.matches;
      uniforms.viewport.value.set(w, h); uniforms.time.value = still.matches ? 0 : performance.now() / 1000 * (style.speed ?? 1);
      uniforms.blur.value = style.blur || 0; uniforms.texel.value = w / cw;
      const keepTarget = renderer.getRenderTarget(), keepClear = renderer.autoClear, keepColor = renderer.getClearColor(new THREE.Color()), keepAlpha = renderer.getClearAlpha();
      renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false); renderer.autoClear = false;
      // higher crowd levels first wipe part of the lower levels' glow, then draw their own lobes
      groups.clear(); for (const c of clouds) { let g = groups.get(c.override); if (!g) groups.set(c.override, g = []); g.push(c); }
      for (const [priority, group] of [...groups].sort((a, b) => a[0] - b[0])) {
        if (priority > 0 && fill(group, true, false)) { mesh.material = wipeMat; renderer.render(scene, cam); }
        if (fill(group, false, trails)) { mesh.material = drawMat; renderer.render(scene, cam); }
      }
      renderer.setRenderTarget(keepTarget);
      const add = (style.blend || 'lighter') === 'lighter', m = over.material;
      m.blendDst = add ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor; m.blendDstAlpha = m.blendDst;
      if (clouds.length) renderer.render(overScene, cam);
      renderer.autoClear = keepClear; renderer.setClearColor(keepColor, keepAlpha);
    },
  };
}
