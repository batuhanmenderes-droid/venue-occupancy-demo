import * as THREE from 'three';
// Stylised isometric lighting for the map (the toon.html lab, applied to every lit material on the map).
// It works on the map's own lighting, so shadows, sun, moon and night windows still drive it:
// - three cel bands: the lighting is measured as a fraction of full light (all scene lights added up) and snapped to
//   shadow / mid / highlight levels with crisp, anti-aliased steps; the shadow band leans to a cool shadow colour;
// - warm sky / cool ground hemisphere fill, so shadows stay colourful;
// - altitude tint: low ground (valleys, water edges) darker and tinted, high ground a little brighter;
// - fresnel rim light (orthographic camera: the view direction is +Z in view space).
// "Strength" blends between the map's normal lighting (0) and the stylised one (1).
export const toonUniforms={
  toonStrength:{value:1},toonMid:{value:.3},toonHigh:{value:.55},toonHighLevel:{value:.7},toonMidLevel:{value:.46},toonShadowLevel:{value:.24},toonSoftness:{value:.02},
  toonLight:{value:new THREE.Color('#fff4e2')},toonShadow:{value:new THREE.Color('#7f8fc4')},
  toonSky:{value:new THREE.Color('#ffe2b8')},toonGround:{value:new THREE.Color('#7f9fc4')},toonHemi:{value:.06},
  toonHeight:{value:.4},toonLow:{value:new THREE.Color('#3e5a66')},toonHeightMax:{value:3},
  toonRim:{value:.2},toonRimPower:{value:3.2},toonRimColor:{value:new THREE.Color('#fff6e0')},
};
const decl='uniform float toonStrength,toonMid,toonHigh,toonHighLevel,toonMidLevel,toonShadowLevel,toonSoftness,toonHemi,toonHeight,toonHeightMax,toonRim,toonRimPower;uniform vec3 toonLight,toonShadow,toonSky,toonGround,toonLow,toonRimColor;varying float vToonY;\n';
export function installToon(material){
  if(material.isShaderMaterial||material.userData.toonInstalled)return;
  if(!(material.isMeshStandardMaterial||material.isMeshLambertMaterial||material.isMeshPhongMaterial))return;
  material.userData.toonInstalled=true;
  const previous=material.onBeforeCompile,cacheKey=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>`${cacheKey}|toon-v1`;
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    if(!shader.vertexShader.includes('#include <worldpos_vertex>')||!shader.fragmentShader.includes('#include <opaque_fragment>'))return;
    Object.assign(shader.uniforms,toonUniforms);
    shader.vertexShader='varying float vToonY;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
      vec4 toonPos=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        toonPos=instanceMatrix*toonPos;
      #endif
      vToonY=(modelMatrix*toonPos).y;`);
    shader.fragmentShader=decl+shader.fragmentShader.replace('#include <opaque_fragment>',`{
      // Full light = every light in the scene at full strength on a surface facing it.
      vec3 toonRef=ambientLightColor;
      #if NUM_DIR_LIGHTS>0
        for(int i=0;i<NUM_DIR_LIGHTS;i++)toonRef+=directionalLights[i].color;
      #endif
      #if NUM_HEMI_LIGHTS>0
        for(int i=0;i<NUM_HEMI_LIGHTS;i++)toonRef+=hemisphereLights[i].skyColor;
      #endif
      toonRef*=RECIPROCAL_PI;
      const vec3 W=vec3(.2126,.7152,.0722);
      vec3 albedo=diffuseColor.rgb,lit=outgoingLight-totalEmissiveRadiance;
      float L=dot(lit,W)/max(dot(albedo*toonRef,W),1e-4);
      // 1. three bands
      float toMid=smoothstep(toonMid-toonSoftness,toonMid+toonSoftness,L),toHigh=smoothstep(toonHigh-toonSoftness,toonHigh+toonSoftness,L);
      float band=mix(mix(toonShadowLevel,toonMidLevel,toMid),toonHighLevel,toHigh);  // levels are fractions of full light, like L
      vec3 toon=albedo*toonRef*band*mix(toonShadow,toonLight,toMid);
      // 2. hemisphere fill (world-space normal from the view-space one)
      vec3 nW=normalize((vec4(normal,0.)*viewMatrix).xyz);
      toon+=albedo*dot(toonRef,W)*mix(toonGround,toonSky,nW.y*.5+.5)*toonHemi;
      // 3. altitude tint
      float th=clamp(vToonY/max(toonHeightMax,1e-3),0.,1.);
      toon=mix(toon*toonLow*1.6,toon,mix(1.-toonHeight,1.,smoothstep(0.,.45,th)));toon*=1.+toonHeight*.18*smoothstep(.5,1.,th);
      // 4. rim light
      float rim=pow(1.-clamp(abs(normalize(normal).z),0.,1.),toonRimPower);
      toon+=toonRimColor*rim*toonRim*dot(albedo*toonRef,W)*(.35+.65*toMid);
      outgoingLight=mix(outgoingLight,toon+totalEmissiveRadiance,toonStrength);}
      #include <opaque_fragment>`);
  };
  material.needsUpdate=true;
}
