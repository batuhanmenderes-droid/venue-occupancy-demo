// Rüzgâr sistemi: bulut gölgeleri, ağaçlar, çalılar, sazlar ve çimler aynı rüzgârla hareket eder.
// Yön ve hız, ayarlardaki "Wind towards" / "Wind speed" (clouds.js'deki uCloudDir / uCloudSpeed) değerleridir;
// hamleler (gust) CPU'da birkaç sinüsün toplamıyla üretilir, bulut kayması da bu hamlelerle hızlanıp yavaşlar.
// Bitkiler: her örneğin (instance) aWind = (zemin y, bitki boyu, esneklik) özelliği vardır. Dünya uzayında
// zeminden yükseldikçe eğilme h² ile artar (kök sabit, uç en çok eğilir); faz dünya konumundan gelir, böylece
// rüzgâr ormanın üstünden dalga gibi geçer ve üst üste dizilmiş koni/küreler (çamın katları) birlikte eğilir.
import * as THREE from 'three';
import { cloudUniforms } from './clouds.js';

export const windUniforms={
  uWindTime:{value:0},
  uWindDir:cloudUniforms.uCloudDir,         // bulutlarla aynı yön (aynı nesne)
  uWindStrength:{value:1},                  // 0 = durgun, 1 = varsayılan esinti, 5 = fırtına
  uWindGust:{value:0},                      // anlık hamle (0–1), CPU'da hesaplanır
  uWindSway:{value:1},                      // bitkilerin genel esnekliği (ayar)
};
const settings={gust:1};
const CLOUD_DRIFT=6;   // bulut gölgeleri rüzgârın 6 katı hızla kayar (bitkilerin eğilmesi değişmez)

export const WIND_GLSL=`
  uniform float uWindTime,uWindStrength,uWindGust,uWindSway;uniform vec2 uWindDir;
  attribute vec3 aWind;
  // Dünya konumunda rüzgâr itişi (xz). h: 0 kökte, 1 uçta. flex: bitki türünün esnekliği.
  vec2 windPush(vec2 xz,float h,float flex,float size){
    float along=dot(xz,uWindDir);
    // Hamle dalgası rüzgâr yönünde ilerler; yan yana ağaçlar arka arkaya eğilir.
    float wave=.5+.5*sin(along*.9-uWindTime*1.7)*sin(along*.37+dot(xz,vec2(-uWindDir.y,uWindDir.x))*.21-uWindTime*.6);
    float phase=dot(xz,vec2(1.7,2.3));
    float sway=sin(uWindTime*1.9+phase)*.55+sin(uWindTime*3.1+phase*1.3)*.25;   // salınım
    float flutter=sin(uWindTime*11.+phase*7.)*.07;                                 // uçlarda titreme
    float push=uWindStrength*(.35+.65*uWindGust*wave)+uWindStrength*.4*sway;       // sürekli itiş + salınım
    vec2 side=vec2(-uWindDir.y,uWindDir.x);
    return (uWindDir*push+side*(flutter+sway*.12)*uWindStrength)*h*h*flex*uWindSway*size*.08;
  }
`;

const DEPTH_PATCH='wind-v1';
// MeshStandard / Lambert / Depth materyallerine rüzgâr ekler; aWind olmayan örnekler (boyu 0) hiç kıpırdamaz.
export function installWind(material){
  if(material.userData.wind)return material;
  material.userData.wind=true;
  const previous=material.onBeforeCompile,cacheKey=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>`${cacheKey}|${DEPTH_PATCH}`;
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    if(!shader.vertexShader.includes('#include <project_vertex>'))return;
    Object.assign(shader.uniforms,windUniforms);
    shader.vertexShader=WIND_GLSL+shader.vertexShader.replace('#include <project_vertex>',`
      vec4 windPos=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        windPos=instanceMatrix*windPos;
      #endif
      windPos=modelMatrix*windPos;
      if(aWind.y>0.){
        float wh=clamp((windPos.y-aWind.x)/aWind.y,0.,1.);
        vec2 push=windPush(windPos.xz,wh,aWind.z,aWind.y);
        windPos.xz+=push;
        windPos.y-=dot(push,push)/max(aWind.y,.001)*.5;   // eğilen uç biraz alçalır, boy uzamaz
      }
      vec4 mvPosition=viewMatrix*windPos;
      gl_Position=projectionMatrix*mvPosition;`);
  };
  material.needsUpdate=true;
  return material;
}

// Gölgeler de eğilsin: ağaç örneklerine aynı rüzgârlı derinlik materyali.
let depthMat=null;
export function windDepthMaterial(){
  return depthMat||(depthMat=installWind(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking})));
}

// Örnek listesindeki w = [zemin y, boy, esneklik] değerlerinden aWind özelliğini yazar.
export function setWindAttribute(mesh,items){
  if(!items.some(p=>p.w))return;
  const a=new Float32Array(items.length*3);
  items.forEach((p,i)=>{if(p.w){a[i*3]=p.w[0];a[i*3+1]=p.w[1];a[i*3+2]=p.w[2];}});
  mesh.geometry=mesh.geometry.clone();mesh.userData.ownGeometry=true;   // paylaşılan geometriye örneğe özel özellik yazılmaz
  mesh.geometry.setAttribute('aWind',new THREE.InstancedBufferAttribute(a,3));
}

export function setWindSetting(key,value){
  if(key==='windSway')windUniforms.uWindSway.value=value/100;
  if(key==='windGust')settings.gust=value/100;
}

// Her karede: zaman, hamle, bulutların rüzgârla kayması.
let t=0;
export function updateWind(dt){
  t+=dt;windUniforms.uWindTime.value=t;
  const strength=cloudUniforms.uCloudSpeed.value/.12;   // "Wind speed" %100 = 1
  windUniforms.uWindStrength.value=Math.min(strength,5);
  const raw=.5+.5*(Math.sin(t*.31)*.5+Math.sin(t*.73+1.3)*.3+Math.sin(t*1.9+.4)*.2);
  const gust=Math.min(1,Math.pow(raw,2.2)*1.6*settings.gust);
  windUniforms.uWindGust.value=gust;
  // Bulutlar hamlede hızlanır: konum integralle ilerler, sıçrama olmaz.
  cloudUniforms.uCloudOffset.value.addScaledVector(cloudUniforms.uCloudDir.value,cloudUniforms.uCloudSpeed.value*CLOUD_DRIFT*(.75+.5*gust*settings.gust)*dt);
}
