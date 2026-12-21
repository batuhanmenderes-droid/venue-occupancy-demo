// Hareketli bulut gölgeleri: doku dosyası yok, dünya koordinatında (xz) prosedürel fBm gürültüsü rüzgârla kayar.
// Yalnızca doğrudan ışığı (güneş / ay) keser: lights_fragment_begin içinde her yönlü ışığın rengi bulutla çarpılır, gölge
// haritası da aynı renge uygulandığı için bina/ağaç gölgesindeki yerler ikinci kez kararmaz; ortam ışığına dokunulmaz.
// Su kendi shader'ını kullanır: aynı fonksiyon (CLOUD_GLSL) orada güneş ışığını keser, bulutlar körfezin üstünden de geçer.
import * as THREE from 'three';

export const cloudUniforms={
  uTime:{value:0},           // saniye; kare döngüsü ilerletir
  uCloudOpacity:{value:.5},  // 0 = gölge yok, 1 = bulut altında doğrudan ışık tamamen kesilir
  uCloudSpeed:{value:.12},   // dünya birimi / sn (1 birim ≈ 100 m)
  uCloudScale:{value:7},     // bir bulut kümesinin boyu, dünya birimi
  uCloudCover:{value:.45},   // gökyüzünün ne kadarı bulutlu (0–1)
  uCloudDir:{value:new THREE.Vector2(.94,.34)},  // rüzgârın gittiği yön (xz, birim vektör)
  uCloudOffset:{value:new THREE.Vector2()},      // bulutların kat ettiği yol; wind.js her karede rüzgâr + hamleyle ilerletir
  uCloudNoise:{value:null},  // aşağıdaki kafes doku (cloudNoiseTexture)
};

// Gürültünün kafes değerleri bir kez dokuya yazılır (256², tekrarlı): her piksel bir oktav için 4 hash yerine tek doku
// okuması yapar. Doku, ara değerleri smoothstep ağırlıklı okur (aşağıda "i+f+.5" hilesi), yani aynı değer gürültüsü.
function cloudNoiseTexture(){
  const N=256,data=new Uint8Array(N*N*4),fract=v=>v-Math.floor(v);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){let px=fract(x*123.34),py=fract(y*456.21);const d=px*(px+45.32)+py*(py+45.32);px+=d;py+=d;const v=fract(px*py),k=(y*N+x)*4;data[k]=data[k+1]=data[k+2]=Math.round(v*255);data[k+3]=255;}
  const tex=new THREE.DataTexture(data,N,N);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.magFilter=tex.minFilter=THREE.LinearFilter;tex.generateMipmaps=false;tex.needsUpdate=true;return tex;
}
cloudUniforms.uCloudNoise.value=cloudNoiseTexture();

export const CLOUD_GLSL=`
  uniform float uTime,uCloudOpacity,uCloudSpeed,uCloudScale,uCloudCover;uniform vec2 uCloudDir,uCloudOffset;
  uniform sampler2D uCloudNoise;
  float cloudNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return texture2D(uCloudNoise,(i+f+.5)/256.).r;}
  // 4 oktav fBm; her oktav biraz daha hızlı kayar, kenarlar canlı kalır
  float cloudFbm(vec2 p){float v=0.,a=.5;mat2 r=mat2(.8,-.6,.6,.8);for(int i=0;i<4;i++){v+=a*cloudNoise(p);p=r*p*2.03+uCloudDir*uTime*.02;a*=.5;}return v;}
  // 1 = açık gökyüzü, (1 - opaklık) = bulutun tam altı
  float cloudShadeAt(vec2 xz){
    if(uCloudOpacity<=0.)return 1.;
    vec2 q=(xz-uCloudOffset)/max(uCloudScale,.01);
    float n=cloudFbm(q),edge=1.-uCloudCover;
    return 1.-uCloudOpacity*smoothstep(edge-.12,edge+.12,n);
  }
`;

const shaftLighting = {
  shaftFootprints: {value:null},
  shaftExtent: {value:new THREE.Vector2(1, 1)},
  shaftNight: {value:0}
};

const DIRECT=`getDirectionalLightInfo( directionalLight, directLight );`;

// The ground and the airborne ribbons use the same opening in the cloud field.
const shaftStrength = `
  float shaftAt(vec4 foot) {
    float edge = cloudFbm((foot.xz - uCloudOffset) / max(.01, uCloudScale)) - (1. - uCloudCover);
    return foot.w * (1. - smoothstep(.04, .24, abs(edge))) *
           smoothstep(0., .18, uCloudCover) * (1. - smoothstep(.86, 1., uCloudCover));
  }`;

// MeshStandard / Lambert / Phong materyallerine bulut gölgesi ekler (edge-fade.js ile aynı zincirleme yöntem).
export function installCloudShadows(material){
  if(material.isShaderMaterial||material.userData.cloudShadows)return;
  if(!(material.isMeshStandardMaterial||material.isMeshLambertMaterial||material.isMeshPhongMaterial))return;
  material.userData.cloudShadows=true;
  const previous=material.onBeforeCompile,cacheKey=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>`${cacheKey}|cloud-shadows-shafts-v3`;
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    const chunk=THREE.ShaderChunk.lights_fragment_begin;
    if(!shader.vertexShader.includes('#include <worldpos_vertex>')||!shader.fragmentShader.includes('#include <lights_fragment_begin>')||!chunk.includes(DIRECT))return;
    Object.assign(shader.uniforms,cloudUniforms,shaftLighting);
    shader.vertexShader='varying vec2 vCloudXZ;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
      vec4 cloudPos=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        cloudPos=instanceMatrix*cloudPos;
      #endif
      vCloudXZ=(modelMatrix*cloudPos).xz;`);
    shader.fragmentShader = 'varying vec2 vCloudXZ; uniform sampler2D shaftFootprints; uniform vec2 shaftExtent; uniform float shaftNight;\n'
      + CLOUD_GLSL + shader.fragmentShader.replace('#include <lights_fragment_begin>',
        `float cloudShade = cloudShadeAt(vCloudXZ);
         float shaft = texture2D(shaftFootprints, vCloudXZ / shaftExtent + .5).r;
         ` + chunk.replace(DIRECT, DIRECT + `
           directLight.color *= cloudShade;
           if (UNROLLED_LOOP_INDEX == 0) directLight.color *= 1. + shaft * mix(.80, .55, shaftNight);`));

  };
  material.needsUpdate=true;
}

// Soft light shafts share the moving shadow field. Each shaft is a single
// tapered ribbon, with its foot just inside the terrain so depth testing trims it.
export function addCloudRays(group, field, width, depth, direction, renderer, terrainMaterial) {
  const columns = 3, rows = 2, count = columns * rows;
  const beamScale = {value:4};
  const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
  const feet = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
  feet.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('foot', feet);
  geometry.instanceCount = count;
  const material = new THREE.ShaderMaterial({
    uniforms: { ...cloudUniforms, beamScale, lightDir: {value: direction}, night: {value: 0} },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: CLOUD_GLSL + shaftStrength + `
      attribute vec4 foot;
      uniform vec3 lightDir;
      uniform float beamScale;
      varying vec2 beamUV;
      varying float strength;
      void main() {
        beamUV = uv;
        float t = uv.y;
        vec3 p = foot.xyz + lightDir * (t * 10.0 * beamScale / max(lightDir.y, .35));
        vec3 across = normalize(vec3(lightDir.z, 0., -lightDir.x));
        p += across * ((uv.x - .5) * mix(8., 4.5, t) * beamScale);
        strength = shaftAt(foot);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `
      uniform float night;
      varying vec2 beamUV;
      varying float strength;
      void main() {
        float sides = 1. - smoothstep(.04, .5, abs(beamUV.x - .5));
        float ends = smoothstep(.20, .55, beamUV.y) * (1. - smoothstep(.55, 1., beamUV.y));
        vec3 tint = mix(vec3(1., .84, .63), vec3(.62, .76, 1.), night);
        gl_FragColor = vec4(tint, strength * sides * ends * mix(.012, .005, night));
      }`
  });
  material.forceSinglePass = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Cloud light shafts';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  group.add(mesh);
  // Stamp the moving beam feet into one small world-space light map. Sampling it
  // on the actual terrain keeps the light on slopes, rocks and sand at every zoom.
  const lightMap = new THREE.WebGLRenderTarget(512, 512, {depthBuffer:false, stencilBuffer:false});
  const extent = shaftLighting.shaftExtent.value.set(width, depth);
  shaftLighting.shaftFootprints.value = lightMap.texture;
  const stamps = new THREE.Scene(), stampCamera = new THREE.Camera();
  const stampMaterial = new THREE.ShaderMaterial({
    uniforms: {...material.uniforms, extent:{value:extent}},
    transparent:true, depthTest:false, depthWrite:false, blending:THREE.AdditiveBlending,
    side:THREE.DoubleSide,
    vertexShader: CLOUD_GLSL + shaftStrength + `
      attribute vec4 foot;
      uniform vec2 extent;
      uniform vec3 lightDir;
      uniform float beamScale;
      varying vec2 spotUV;
      varying float beam;
      void main() {
        vec2 axis = -lightDir.xz / max(length(lightDir.xz), .001);
        vec2 side = vec2(-axis.y, axis.x);
        float reach = mix(5., 9., 1. - lightDir.y) * beamScale;
        vec2 ground = foot.xz + axis * ((uv.y - .38) * reach)
                     + side * ((uv.x - .5) * 8. * beamScale);
        gl_Position = vec4(2. * ground / extent, 0., 1.);
        spotUV = uv;
        beam = shaftAt(foot);
      }`,
    fragmentShader: `
      varying vec2 spotUV;
      varying float beam;
      void main() {
        float t = spotUV.y;
        float center = .46 + .13 * t * t;
        float width = mix(.13, .48, t);
        float across = 1. - smoothstep(.08, 1., abs(spotUV.x - center) / width);
        float along = smoothstep(0., .22, t) * (1. - smoothstep(.60, 1., t));
        gl_FragColor = vec4(vec3(beam * across * along), 1.);
      }`
  });
  stampMaterial.forceSinglePass = true;
  const stampMesh = new THREE.Mesh(geometry, stampMaterial);
  stampMesh.frustumCulled = false;
  stamps.add(stampMesh);
  const clearColor = new THREE.Color();
  let nextStamp = -Infinity;
  terrainMaterial.addEventListener('dispose', () => { lightMap.dispose(); stampMaterial.dispose(); });
  const wrap = (n, span) => THREE.MathUtils.euclideanModulo(n, span) - span / 2;
  const seeds = Array.from({length: count}, (_, i) => ({
    x: (i % columns + .5 + .3 * Math.sin(i * 17)) * width / columns,
    z: (Math.floor(i / columns) + .5 + .3 * Math.cos(i * 11)) * depth / rows
  }));
  return night => {
    const {x: dx, y: dz} = cloudUniforms.uCloudOffset.value;
    material.uniforms.night.value = shaftLighting.shaftNight.value = night;
    seeds.forEach((seed, i) => {
      const x = wrap(seed.x + dx, width), z = wrap(seed.z + dz, depth);
      const border = Math.min(width / 2 - Math.abs(x), depth / 2 - Math.abs(z));
      const fade = THREE.MathUtils.smoothstep(Math.min(border, field.shoreDistance(x, z)), 0, 3);
      feet.setXYZW(i, x, field.height(x, z) - .15, z, fade);
    });
    feet.needsUpdate = true;
    const now = performance.now();
    if (now < nextStamp) return;
    nextStamp = now + 65;
    const previous = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
    renderer.getClearColor(clearColor);
    renderer.setRenderTarget(lightMap);
    renderer.setClearColor(0, 0);
    renderer.render(stamps, stampCamera);
    renderer.setRenderTarget(previous);
    renderer.setClearColor(clearColor, alpha);
  };
}
