import * as THREE from 'three';
import { cloudUniforms, CLOUD_GLSL } from './clouds.js';
import { WIDTH, DEPTH } from './geo.js';

// Rain (2026-12-21), drawn wholly on the GPU, in every light mode (day, rain, night).
// · The source is the cloud-shadow field itself (clouds.js CLOUD_GLSL): a drop exists only where that field is thick,
//   so rain falls in uneven, drifting cells under the darker clouds and the clear gaps between them stay dry.
// · Drops are real 3D streaks falling straight down in world space (with the cloud wind's slant), so in the tilted
//   isometric view they fall onto the land at the view's own angle. A small height map of the terrain tells each drop
//   where the ground is: it stops there and flashes a little splash ring of light on the spot it hit.
// · Under the thickest cloud, soft rain curtains hang from the cloud base to the ground, and the ground at each
//   curtain's foot glows where it lands.
// The drop field is anchored to the world and carried by the cloud drift, so moving the camera never slides the rain.
const DROPS = 20000, VEILS_PER_CLOUD = 2, GW = 256, GD = Math.round(256 * DEPTH / WIDTH);

const SOURCE_GLSL = CLOUD_GLSL + `
  uniform vec2 uCenter;uniform float uPx,uSpan,uTop,uRainTime,uAmount,uNight,uGroundScale;uniform sampler2D uGround;
  float rainSource(vec2 xz){
    float n=cloudFbm((xz-uCloudOffset)/max(uCloudScale,.01)),edge=1.-uCloudCover;
    return smoothstep(edge-.02,edge+.22,n);
  }
  float groundAt(vec2 xz){return texture2D(uGround,vec2(xz.x/${WIDTH.toFixed(2)}+.5,xz.y/${DEPTH.toFixed(3)}+.5)).r*uGroundScale;}
  vec2 rainSpot(vec2 seed,float L){return uCenter+mod(seed*L+uCloudOffset*.85-uCenter+L*.5,L)-L*.5;}
  bool rainOutside(vec2 xz){return abs(xz.x)>${(WIDTH / 2).toFixed(2)}||xz.y<${(-DEPTH / 2 + 7).toFixed(2)}||xz.y>${(DEPTH / 2).toFixed(2)};}
  vec3 camRight(){vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);r.y=0.;return normalize(r);}
  vec3 camAway(){vec3 r=camRight();return vec3(-r.z,0.,r.x);}
`;

function quad(count) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
  geo.instanceCount = count;
  return geo;
}
const material = (shared, vertexShader, fragmentShader) => new THREE.ShaderMaterial({
  uniforms: shared, vertexShader: SOURCE_GLSL + vertexShader, fragmentShader,
  transparent: true, depthWrite: false, depthTest: true, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,  // drops and splashes face away from the camera
});
const HIDE = 'gl_Position=vec4(2.,2.,2.,1.);vAlpha=0.;return;';

// Drops: 82 % of each cycle falling, then a short splash ring lying on the ground where it hit.
const streaks = shared => material(shared, `
  attribute vec4 seed;
  varying vec2 vUv;varying float vAlpha,vSplash;
  void main(){
    vUv=position.xy;vSplash=0.;
    vec2 xz=rainSpot(seed.xy,uSpan*1.5);
    float src=rainSource(xz);
    if(seed.z>smoothstep(.05,.55,src)*uAmount||rainOutside(xz)){${HIDE}}
    float t=fract(seed.w+uRainTime*mix(.45,.65,fract(seed.w*7.3)));
    vec3 fall=normalize(vec3(uCloudDir.x*.2,-1.,uCloudDir.y*.2));
    float ground=groundAt(xz),drop=uTop;
    vec3 hit=vec3(xz.x,ground,xz.y);
    vec3 p;
    if(t<.82){
      float f=t/.82;
      vec3 head=hit-fall*drop*(1.-f);
      float len=uSpan*mix(.0055,.0095,fract(seed.w*13.1));
      vec3 across=normalize(cross(fall,vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2])))*max(uSpan*.000275,uPx*1.1);   // a quarter of the old width, but never under a pixel
      p=head-fall*len*position.y+across*(position.x-.5);
      vAlpha=uAmount*mix(.4,1.,src)*smoothstep(0.,.1,f);
    }else{
      float s=(t-.82)/.18;vSplash=s;
      float r=max(uSpan*mix(.0002,.0008,s),uPx*mix(.8,2.,s));   // small splash
      p=hit+vec3(0.,.02,0.)+(camRight()*(position.x-.5)+camAway()*(position.y-.5))*r*2.;
      vAlpha=uAmount*mix(.4,1.,src);
    }
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`, `
  uniform float uNight;varying vec2 vUv;varying float vAlpha,vSplash;
  void main(){
    vec3 col=mix(vec3(.78,.83,.87),vec3(.5,.65,.95),uNight);
    float a;
    if(vSplash>0.){
      float d=length(vUv-.5)*2.;
      float ring=smoothstep(.55,.85,d)*(1.-smoothstep(.85,1.,d));
      float flash=(1.-smoothstep(0.,.35,d))*(1.-smoothstep(0.,.35,vSplash))*1.4;   // the spot it hit lights up, then the ring spreads
      a=vAlpha*(ring*(1.-vSplash)+flash)*.27;
    }else{
      a=vAlpha*(1.-abs(vUv.x*2.-1.))*pow(1.-vUv.y,1.4)*.25;   // bright head, motion-blurred tail
    }
    if(a<.003)discard;
    gl_FragColor=vec4(col*a,1.);
  }`);

// Rain curtains hang from the clouds of the settings' "Cloud density" (the cloud sprites, world.js addClouds): two
// veils under each visible cloud, from its base down to the ground, moving with it; the ground at their foot glows.
const VEIL_GLSL = `
  attribute vec4 seed;attribute vec4 cloud;   // cloud: x, base y, z, size (0 = hidden)
  varying vec2 vUv;varying float vAlpha,vSeed;
  bool veil(out vec2 xz,out float w,out float top){
    if(cloud.w<=0.)return false;
    xz=cloud.xz+(seed.xy-.5)*vec2(.55,.3)*cloud.w;
    w=cloud.w*mix(.22,.36,seed.z);top=cloud.y;
    return true;
  }`;
const curtains = shared => material(shared, VEIL_GLSL + `
  void main(){
    vUv=position.xy;vSeed=seed.w;
    vec2 xz;float w,top;
    if(!veil(xz,w,top)){${HIDE}}
    float ground=groundAt(clamp(xz,vec2(${(-WIDTH / 2).toFixed(2)},${(-DEPTH / 2).toFixed(2)}),vec2(${(WIDTH / 2).toFixed(2)},${(DEPTH / 2).toFixed(2)})));
    float h=max(.5,top-ground);
    vec3 slant=vec3(uCloudDir.x,0.,uCloudDir.y)*.18*h;
    vec3 p=vec3(xz.x,ground,xz.y)+camRight()*(position.x-.5)*w+(vec3(0.,h,0.)-slant)*position.y;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    vAlpha=uAmount;
  }`, `
  uniform float uRainTime,uNight;varying vec2 vUv;varying float vAlpha,vSeed;
  float h1(float x){return fract(sin(x*127.1)*43758.5);}
  float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}
  void main(){
    float edge=smoothstep(0.,.35,vUv.x)*smoothstep(1.,.65,vUv.x);
    float body=smoothstep(1.,.7,vUv.y)*mix(1.3,1.,smoothstep(0.,.2,vUv.y));   // from the cloud base, strongest at the ground
    float lines=.55+.45*n1(vUv.x*38.+vSeed*50.)*n1(vUv.x*11.-vSeed*9.);
    float flow=.7+.3*n1(vUv.y*6.+uRainTime*2.2+vSeed*20.);
    float a=vAlpha*edge*body*lines*flow*.07;
    if(a<.002)discard;
    gl_FragColor=vec4(mix(vec3(.85,.9,.95),vec3(.5,.62,.9),uNight)*a,1.);
  }`);

const pools = shared => material(shared, VEIL_GLSL + `
  void main(){
    vUv=position.xy;vSeed=seed.w;
    vec2 xz;float w,top;
    if(!veil(xz,w,top)){${HIDE}}
    float ground=groundAt(clamp(xz,vec2(${(-WIDTH / 2).toFixed(2)},${(-DEPTH / 2).toFixed(2)}),vec2(${(WIDTH / 2).toFixed(2)},${(DEPTH / 2).toFixed(2)})));
    vec3 p=vec3(xz.x,ground+.03,xz.y)+(camRight()*(position.x-.5)+camAway()*(position.y-.5)*.7)*w*1.5;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    vAlpha=uAmount;
  }`, `
  uniform float uRainTime,uNight;varying vec2 vUv;varying float vAlpha,vSeed;
  void main(){
    float d=length(vUv-.5)*2.;
    float a=vAlpha*pow(max(0.,1.-d),2.)*(.85+.15*sin(uRainTime*3.+vSeed*40.))*.24;
    if(a<.002)discard;
    gl_FragColor=vec4(mix(vec3(.9,.94,.97),vec3(.5,.65,.95),uNight)*a,1.);
  }`);

function groundTexture(field) {
  const data = new Uint8Array(GW * GD), h = new Float32Array(GW * GD); let max = .1;
  for (let j = 0; j < GD; j++) for (let i = 0; i < GW; i++) {
    const x = ((i + .5) / GW - .5) * WIDTH, z = ((j + .5) / GD - .5) * DEPTH, y = Math.max(.02, field.height(x, z));
    h[j * GW + i] = y; if (y > max) max = y;
  }
  for (let k = 0; k < h.length; k++) data[k] = Math.round(h[k] / max * 255);
  const tex = new THREE.DataTexture(data, GW, GD, THREE.RedFormat); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return { tex, scale: max };
}

export function addRain(scene) {
  const own = { uCenter: { value: new THREE.Vector2() }, uPx: { value: .05 }, uSpan: { value: 30 }, uTop: { value: 8 }, uRainTime: { value: 0 }, uAmount: { value: 0 }, uNight: { value: 0 }, uGround: { value: null }, uGroundScale: { value: 0 } };
  const shared = { ...cloudUniforms, ...own };
  const group = new THREE.Group(); group.name = 'Rain'; group.visible = false; scene.add(group);
  const streakMesh = new THREE.Mesh(quad(DROPS), streaks(shared)); streakMesh.frustumCulled = false; streakMesh.renderOrder = 9; group.add(streakMesh);
  let veils = null;   // built once the cloud sprites are known
  function buildVeils(clouds) {
    const n = clouds.length * VEILS_PER_CLOUD, geo = quad(n), attr = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    attr.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('cloud', attr);
    veils = { attr, clouds, meshes: [[pools, 7], [curtains, 8]].map(([make, order]) => { const m = new THREE.Mesh(geo, make(shared)); m.frustumCulled = false; m.renderOrder = order; group.add(m); return m; }) };
  }
  let amount = 0, groundOf = null;
  return {
    // on: 0..1 target; centre: the view's ground target; span: the visible width in world units
    update(dt, on, centre, span, field, night = 0, clouds = null) {
      // the terrain height map (~50,000 height samples) is built only once it is going to rain, not at every start
      if (field && field !== groundOf && (on > 0 || amount > .01)) { groundOf = field; own.uGround.value?.dispose(); const g = groundTexture(field); own.uGround.value = g.tex; own.uGroundScale.value = g.scale; }
      amount += (on - amount) * Math.min(1, dt * 1.2);
      group.visible = amount > .01 && !!own.uGround.value; if (!group.visible) return;
      if (clouds?.length && !veils) buildVeils(clouds);
      if (veils) {   // each visible cloud's base and size, every frame (the clouds drift)
        const a = veils.attr.array;
        veils.clouds.forEach((c, i) => { const s = c.sprite, on = s.visible && s.material.opacity > .05;
          for (let k = 0; k < VEILS_PER_CLOUD; k++) { const o = (i * VEILS_PER_CLOUD + k) * 4; a[o] = s.position.x; a[o + 1] = s.position.y - s.scale.y * .25; a[o + 2] = s.position.z; a[o + 3] = on ? s.scale.x : 0; } });
        veils.attr.needsUpdate = true;
      }
      own.uAmount.value = amount; own.uRainTime.value += dt; own.uNight.value = night;
      own.uCenter.value.set(centre.x, centre.z); own.uSpan.value = span; own.uPx.value = span / Math.max(1, innerWidth); own.uTop.value = Math.max(4, span * .4);
    },
  };
}
