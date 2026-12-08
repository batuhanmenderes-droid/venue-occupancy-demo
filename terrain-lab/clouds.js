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
};

export const CLOUD_GLSL=`
  uniform float uTime,uCloudOpacity,uCloudSpeed,uCloudScale,uCloudCover;uniform vec2 uCloudDir,uCloudOffset;
  float cloudHash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float cloudNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(cloudHash(i),cloudHash(i+vec2(1,0)),f.x),mix(cloudHash(i+vec2(0,1)),cloudHash(i+vec2(1,1)),f.x),f.y);}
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

const DIRECT=`getDirectionalLightInfo( directionalLight, directLight );`;

// MeshStandard / Lambert / Phong materyallerine bulut gölgesi ekler (edge-fade.js ile aynı zincirleme yöntem).
export function installCloudShadows(material){
  if(material.isShaderMaterial||material.userData.cloudShadows)return;
  if(!(material.isMeshStandardMaterial||material.isMeshLambertMaterial||material.isMeshPhongMaterial))return;
  material.userData.cloudShadows=true;
  const previous=material.onBeforeCompile,cacheKey=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>`${cacheKey}|cloud-shadows-v1`;
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    const chunk=THREE.ShaderChunk.lights_fragment_begin;
    if(!shader.vertexShader.includes('#include <worldpos_vertex>')||!shader.fragmentShader.includes('#include <lights_fragment_begin>')||!chunk.includes(DIRECT))return;
    Object.assign(shader.uniforms,cloudUniforms);
    shader.vertexShader='varying vec2 vCloudXZ;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
      vec4 cloudPos=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        cloudPos=instanceMatrix*cloudPos;
      #endif
      vCloudXZ=(modelMatrix*cloudPos).xz;`);
    shader.fragmentShader='varying vec2 vCloudXZ;\n'+CLOUD_GLSL+shader.fragmentShader.replace('#include <lights_fragment_begin>',
      'float cloudShade=cloudShadeAt(vCloudXZ);\n'+chunk.replace(DIRECT,DIRECT+'\n\t\tdirectLight.color *= cloudShade;  // bulut yalnızca doğrudan ışığı keser'));
  };
  material.needsUpdate=true;
}
