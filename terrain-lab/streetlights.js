import * as THREE from 'three';
import { toWorld, AVENUE_HIGHWAY } from './geo.js';

// Street lamps (world units: 1 = 100 m). A post at the roadside with a short arm and a lamp head over the road.
// Along the main roads they stand in one row exactly 250 m apart; in the side streets they stand close together where
// the map is built up and grow farther apart away from the settlements. They are ordered so the count slider's first N are always spread evenly over the map. At night the heads flare and their light falls on the ground, trees and houses around them.
const SIDE=/^(residential|living_street|unclassified|service|tertiary|tertiary_link|pedestrian)$/;
const MAIN_LINE=/^(trunk|primary|secondary|motorway)$/;
const CELL=.5,HEIGHT=.2,STEP_SIDE=[.3,4.5],STEP_MAIN=2.5,MAIN_OFF=.13,MAIN_GAP=1.3,ARM=.05,CAP=4000,LIGHT_POWER=.6,CONE_RADIUS=.13;

// How built-up a place is (0 = open country, 1 = the middle of a village): houses per 50 m cell, blurred over the
// cells within ~100 m, so it falls off smoothly over the couple of hundred metres around a settlement.
function settlement(houses){
  const count=new Map(),key=(i,j)=>`${i},${j}`;
  for(const h of houses){const k=key(Math.floor(h.x/CELL),Math.floor(h.z/CELL));count.set(k,(count.get(k)||0)+1);}
  let grid=count;for(let pass=0;pass<1;pass++){const next=new Map();
    for(const [k,v] of grid){const [i,j]=k.split(',').map(Number);for(let dz=-2;dz<=2;dz++)for(let dx=-2;dx<=2;dx++){const w=1/(1+dx*dx+dz*dz),n=key(i+dx,j+dz);next.set(n,(next.get(n)||0)+v*w/6.9);}}
    grid=next;}
  return (x,z)=>{const v=grid.get(key(Math.floor(x/CELL),Math.floor(z/CELL)))||0;const t=Math.max(0,Math.min(1,(v-.06)/.6));return t*t*(3-2*t);};
}

// The kite beach north of Gökçe Sahili (the kite schools placed in the studio's Yerleştir panel): its coast road (a
// track in the map data) and the lanes around it count as lit streets with a little "crowd" of their own, and the
// beach gets four lamps spread along the row of kite schools.
const BEACH=toWorld(28.3301367,37.0323177),BEACH_REACH=.8,BEACH_LAMPS=4;

// The main roads' map pieces joined end to end into continuous lines (pieces meeting within ~1 m are one line).
function mainLines(roads){
  const ways=roads.filter(r=>MAIN_LINE.test(r.kind)&&r.points.length>1).map(r=>r.points.slice()),used=new Set();
  const key=p=>`${Math.round(p[0]*100)},${Math.round(p[1]*100)}`,ends=new Map();
  ways.forEach((w,i)=>{for(const p of [w[0],w.at(-1)]){const k=key(p);if(!ends.has(k))ends.set(k,[]);ends.get(k).push(i);}});
  const take=(p)=>{for(const i of ends.get(key(p))||[])if(!used.has(i)){used.add(i);const w=ways[i];return key(w[0])===key(p)?w:w.slice().reverse();}return null;};
  const lines=[];
  ways.forEach((w,i)=>{if(used.has(i))return;used.add(i);let line=w.slice(),next;
    while((next=take(line.at(-1))))line.push(...next.slice(1));
    while((next=take(line[0])))line=[...next.slice().reverse(),...line.slice(1)];
    lines.push(line);});
  return lines.sort((a,b)=>b.length-a.length);
}

function lampSpots(field,roads,houses){
  const key=(x,z)=>`${Math.floor(x/CELL)},${Math.floor(z/CELL)}`,town=settlement(houses);
  const kites=houses.filter(h=>h.type==='kite'),beach=kites.length?kites:[{x:BEACH[0],z:BEACH[1]}];
  const toBeach=(x,z)=>Math.min(...beach.map(k=>Math.hypot(x-k.x,z-k.z)));
  const crowd=(x,z)=>Math.max(town(x,z),.4*Math.max(0,1-toBeach(x,z)/BEACH_REACH));
  const beachTrack=road=>road.kind==='track'&&road.points.some(([x,z])=>toBeach(x,z)<.5);
  const houseCells=new Map();for(const h of houses){const k=key(h.x,h.z);if(!houseCells.has(k))houseCells.set(k,[]);houseCells.get(k).push(h);}
  const onHouse=(x,z)=>{const i=Math.floor(x/CELL),j=Math.floor(z/CELL);for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)for(const h of houseCells.get(`${i+dx},${j+dz}`)||[])if(Math.hypot(h.x-x,h.z-z)<h.s*.55+.02)return true;return false;};
  // Lamps already placed, in 1-unit cells (wide enough for the longest gap checked).
  const taken=new Map(),tkey=(x,z)=>`${Math.floor(x)},${Math.floor(z)}`,near=(x,z,r)=>{const i=Math.floor(x),j=Math.floor(z);for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)for(const p of taken.get(`${i+dx},${j+dz}`)||[])if(Math.hypot(p.x-x,p.z-z)<r)return true;return false;};
  const spots=[];
  const place=(px,pz,angle,step)=>{const spot={x:px,z:pz,y:Math.max(.014,field.height(px,pz)),angle,step};spots.push(spot);const k=tkey(px,pz);if(!taken.has(k))taken.set(k,[]);taken.get(k).push(spot);};
  // Four lamps spread along the row of kite schools (from the first to the last, north to south), each beside the
  // nearest road or track on its dry side, or else on the nearest dry ground clear of the huts.
  {const row=[...beach].sort((a,b)=>a.z-b.z),A=row[0],B=row.at(-1);
    for(let k=0;k<BEACH_LAMPS;k++){const f=row.length>1?(k+.5)/BEACH_LAMPS:.5,tx=A.x+(B.x-A.x)*f,tz=A.z+(B.z-A.z)*f;let best=null;
      for(const road of roads)for(let i=1;i<road.points.length;i++){const [ax,az]=road.points[i-1],[bx,bz]=road.points[i],l=Math.hypot(bx-ax,bz-az);if(!l||l>12)continue;
        const ux=(bx-ax)/l,uz=(bz-az)/l,t=Math.max(0,Math.min(l,(tx-ax)*ux+(tz-az)*uz)),x=ax+ux*t,z=az+uz*t,d=Math.hypot(x-tx,z-tz);
        if(d<.5&&(!best||d<best.d))best={x,z,ux,uz,d};}
      let spot=null;
      if(best)for(const side of [1,-1]){const px=best.x-best.uz*.077*side,pz=best.z+best.ux*.077*side;if(!field.isWater(px,pz)&&!onHouse(px,pz)){spot=[px,pz,Math.atan2(best.uz*side,-best.ux*side)];break;}}
      for(let r=.04;!spot&&r<.4;r+=.04)for(let a=0;a<12&&!spot;a++){const px=tx+Math.cos(a*Math.PI/6)*r,pz=tz+Math.sin(a*Math.PI/6)*r;if(!field.isWater(px,pz)&&!onHouse(px,pz))spot=[px,pz,a*Math.PI/6];}
      if(spot)place(spot[0],spot[1],spot[2],.36);}}
  // Main roads: one straight row, every lamp on the same side of the road and exactly 250 m apart. The road's map
  // pieces are first joined end to end into continuous lines, so the spacing runs on unbroken across the joins;
  // slip roads get none, and the second carriageway of a divided road is left out (it runs within the row's reach).
  for(const line of mainLines(roads)){let t=STEP_MAIN/2;
    for(let i=1;i<line.length;i++){const [ax,az]=line[i-1],[bx,bz]=line[i],l=Math.hypot(bx-ax,bz-az);if(!l)continue;if(l>12){t=STEP_MAIN/2;continue;}
      const ux=(bx-ax)/l,uz=(bz-az)/l;
      for(;t<l;t+=STEP_MAIN){const x=ax+ux*t,z=az+uz*t,px=x-uz*MAIN_OFF,pz=z+ux*MAIN_OFF;
        if(!field.isWater(px,pz)&&!field.isWater(x,z)&&!onHouse(px,pz)&&!near(px,pz,MAIN_GAP))place(px,pz,Math.atan2(uz,-ux),STEP_MAIN);}
      t-=l;}
  }
  // Ağaçlı Yol: one more lamp past the row's northern end (up-left on the map), at the row's own 250 m spacing.
  {const av=AVENUE_HIGHWAY.map(([lon,lat])=>toWorld(lon,lat)),onAv=sp=>av.some((q,i)=>i>0&&(()=>{const [ax,az]=av[i-1],[bx,bz]=q,l=Math.hypot(bx-ax,bz-az),t=Math.max(0,Math.min(l,((sp.x-ax)*(bx-ax)+(sp.z-az)*(bz-az))/l));return Math.hypot(ax+(bx-ax)*t/l-sp.x,az+(bz-az)*t/l-sp.z)<.3;})());
    const row=spots.filter(sp=>sp.step===STEP_MAIN&&onAv(sp)).sort((a,b)=>a.z-b.z);
    if(row.length>=2){const a=row[0],b=row[1],l=Math.hypot(a.x-b.x,a.z-b.z),px=a.x+(a.x-b.x)/l*STEP_MAIN,pz=a.z+(a.z-b.z)/l*STEP_MAIN;
      if(!field.isWater(px,pz)&&!onHouse(px,pz))place(px,pz,a.angle,STEP_MAIN);}}
  // Side streets follow how built-up the place is: a lamp every ~30 m in a village, thinning out to ~450 m on a
  // lone country lane. Even steps (no dice), skipped where another lamp stands closer than ~3/4 of the local step
  // (crossings, parallel lanes, the main road's row).
  const stepAt=c=>STEP_SIDE[1]+(STEP_SIDE[0]-STEP_SIDE[1])*c;
  for(const road of roads){if(!SIDE.test(road.kind)&&!beachTrack(road))continue;
    const off=.052+.025;let side=1,carry=-1;
    for(let i=1;i<road.points.length;i++){const [ax,az]=road.points[i-1],[bx,bz]=road.points[i],l=Math.hypot(bx-ax,bz-az);if(!l||l>12)continue;
      const ux=(bx-ax)/l,uz=(bz-az)/l;if(carry<0)carry=stepAt(crowd(ax,az))/2;
      let t=carry;while(t<l){const x=ax+ux*t,z=az+uz*t,step=stepAt(crowd(x,z));
        const px=x-uz*off*side,pz=z+ux*off*side;
        if(!field.isWater(px,pz)&&!field.isWater(x,z)&&!onHouse(px,pz)&&!near(px,pz,step*.75)){
          place(px,pz,Math.atan2(uz*side,-ux*side),step);side=-side;}
        t+=step;}
      carry=t-l;}
  }
  // Order for the count slider: each next lamp is the one farthest from those already chosen, measured in its own
  // local spacing, so the first N lamps thin out evenly everywhere while villages stay brighter than the country.
  const order=[],best=new Float32Array(spots.length).fill(Infinity),used=new Uint8Array(spots.length);
  let cur=0;for(let k=0;k<spots.length;k++){used[cur]=1;order.push(spots[cur]);let next=-1,far=-1;
    for(let j=0;j<spots.length;j++){if(used[j])continue;const d=Math.hypot(spots[j].x-spots[cur].x,spots[j].z-spots[cur].z)/spots[j].step;if(d<best[j])best[j]=d;if(best[j]>far){far=best[j];next=j;}}
    if(next<0)break;cur=next;}
  return order.slice(0,CAP);
}

// Lamp flare: a small hot core with thin light streaks (long across and up/down, short on the diagonals), as a
// bright point light looks through the eye or a lens, instead of a round halo.
function glowTexture(){const S=128,h=S/2,c=document.createElement('canvas');c.width=c.height=S;const g=c.getContext('2d');g.globalCompositeOperation='lighter';
  const core=g.createRadialGradient(h,h,0,h,h,h*.16);core.addColorStop(0,'rgba(255,255,255,1)');core.addColorStop(.3,'rgba(255,255,255,.7)');core.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=core;g.fillRect(0,0,S,S);
  const streak=(angle,length,width,alpha)=>{g.save();g.translate(h,h);g.rotate(angle);const l=g.createLinearGradient(-h*length,0,h*length,0);l.addColorStop(0,'rgba(255,255,255,0)');l.addColorStop(.5,`rgba(255,255,255,${alpha})`);l.addColorStop(1,'rgba(255,255,255,0)');
    g.fillStyle=l;g.beginPath();g.moveTo(-h*length,0);g.lineTo(0,-width);g.lineTo(h*length,0);g.lineTo(0,width);g.closePath();g.fill();g.restore();};
  streak(0,1,2.6,.9);streak(Math.PI/2,.75,2.2,.75);streak(Math.PI/4,.4,1.6,.4);streak(-Math.PI/4,.4,1.6,.4);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.NoColorSpace;return t;}

// Lamp light on the scene, at the cost of one texture read per pixel: every lamp's light is painted once into a
// top-down light map (R = how much lamp light reaches that spot, G = the height of the lamps lighting it), and the
// scene's own materials (terrain, trees, houses: MeshStandard and friends, through onBeforeCompile like the cloud
// shadows) add it to their emissive light, tinted by their own colour. Surfaces above the lamp heads (tree tops,
// hillsides above a road) get less of it, so the light falls mostly onto the ground around each lamp.
// No three.js light objects: a scene light is evaluated for every pixel of every material and changing their number
// recompiles every shader, which is far too costly for hundreds of lamps.
export const lampUniforms={lampMap:{value:null},lampBox:{value:new THREE.Vector4(0,0,1,1)},lampStrength:{value:0},lampTint:{value:new THREE.Color('#ffb35a')}};
const LAMP_Y=6;  // lamp heights are stored as y / LAMP_Y in 0..1
export function installLampLight(material){
  if(material.isShaderMaterial||material.userData.lampLight)return;
  if(!(material.isMeshStandardMaterial||material.isMeshLambertMaterial||material.isMeshPhongMaterial))return;
  material.userData.lampLight=true;
  const previous=material.onBeforeCompile,cacheKey=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>`${cacheKey}|lamp-light-v1`;
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    if(!shader.vertexShader.includes('#include <worldpos_vertex>')||!shader.fragmentShader.includes('#include <emissivemap_fragment>'))return;
    Object.assign(shader.uniforms,lampUniforms);
    shader.vertexShader='varying vec3 vLampPos;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
      vec4 lampPos=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        lampPos=instanceMatrix*lampPos;
      #endif
      vLampPos=(modelMatrix*lampPos).xyz;`);
    shader.fragmentShader='uniform sampler2D lampMap;uniform vec4 lampBox;uniform float lampStrength;uniform vec3 lampTint;varying vec3 vLampPos;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      if(lampStrength>0.){vec2 luv=(vLampPos.xz-lampBox.xy)/lampBox.zw;
        if(luv.x>0.&&luv.y>0.&&luv.x<1.&&luv.y<1.){vec4 l=texture2D(lampMap,luv);
          // Full light below the lamp heads; tree crowns and walls above them still catch some of it (never under 35 %),
          // in the lamp's own warm colour as well as their own.
          float above=vLampPos.y-l.g*${LAMP_Y.toFixed(1)};float fall=mix(.35,1.,clamp(1.-above/.3,0.,1.));
          totalEmissiveRadiance+=lampTint*mix(diffuseColor.rgb,vec3(.42),.3)*l.r*fall*lampStrength;}}`);
  };
  material.needsUpdate=true;
}

// Paints the lamps' light into the light map (texels of 6 m over the area the lamps cover).
const TEXEL=.06,REACH=.75;
function paintLampMap(spots,count){
  let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;for(let i=0;i<count;i++){const s=spots[i];x0=Math.min(x0,s.hx);z0=Math.min(z0,s.hz);x1=Math.max(x1,s.hx);z1=Math.max(z1,s.hz);}
  if(!count){x0=z0=0;x1=z1=1;}x0-=REACH;z0-=REACH;x1+=REACH;z1+=REACH;
  const w=Math.min(2048,Math.ceil((x1-x0)/TEXEL)),h=Math.min(2048,Math.ceil((z1-z0)/TEXEL)),sx=(x1-x0)/w,sz=(z1-z0)/h;
  const light=new Float32Array(w*h),height=new Float32Array(w*h),r=Math.ceil(REACH/Math.min(sx,sz));
  for(let i=0;i<count;i++){const s=spots[i],cx=(s.hx-x0)/sx,cz=(s.hz-z0)/sz;
    for(let j=Math.max(0,Math.floor(cz-r));j<=Math.min(h-1,Math.ceil(cz+r));j++)for(let k=Math.max(0,Math.floor(cx-r));k<=Math.min(w-1,Math.ceil(cx+r));k++){
      const d=Math.hypot((k+.5-cx)*sx,(j+.5-cz)*sz)/REACH;if(d>=1)continue;
      // Bright right under the lamp, a soft, wide falloff out to ~75 m.
      const f=Math.pow(1-d,1.6),o=j*w+k;light[o]+=f;height[o]+=f*s.top;}}
  const data=new Uint8Array(w*h*4);
  for(let o=0;o<w*h;o++){const l=light[o];if(!l)continue;data[o*4]=Math.min(255,Math.round(255*(1-Math.exp(-l*1.3))));data[o*4+1]=Math.min(255,Math.round(255*height[o]/l/LAMP_Y));}
  const tex=new THREE.DataTexture(data,w,h,THREE.RGBAFormat,THREE.UnsignedByteType);tex.magFilter=tex.minFilter=THREE.LinearFilter;tex.needsUpdate=true;
  return {tex,box:[x0,z0,x1-x0,z1-z0]};
}

export function addStreetLights(scene,field,roads,houses){
  const spots=lampSpots(field,roads,houses),n=spots.length;
  const none={max:0,reservations:[],setCount(){},setIntensity(){},update(){}};if(!n)return none;
  const post=new THREE.InstancedMesh(new THREE.CylinderGeometry(.0045,.006,1,6),new THREE.MeshStandardMaterial({color:'#3d4245',roughness:.7}),n);
  const arm=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),post.material,n);
  const headMaterial=new THREE.MeshStandardMaterial({color:'#e9e2cc',emissive:'#ffc66e',emissiveIntensity:0,roughness:.5});
  const head=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),headMaterial,n);
  // Flare on each lamp head: points sized in world units, so they keep their size relative to the map at any zoom.
  const glowPositions=new Float32Array(n*3);
  const glowMaterial=new THREE.ShaderMaterial({uniforms:{strength:{value:0},size:{value:.32},viewport:{value:800},map:{value:glowTexture()},tint:{value:new THREE.Color('#ffc978')}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`uniform float size,viewport;void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(size*projectionMatrix[1][1]*viewport*.5/gl_Position.w,2.,96.);}`,
    fragmentShader:`uniform float strength;uniform vec3 tint;uniform sampler2D map;void main(){float a=texture2D(map,gl_PointCoord).a*strength;if(a<.004)discard;gl_FragColor=vec4(tint*a,a);}`});
  // Light cone under each head: an open cone, narrow at the lamp and widening to the ground, drawn additively and
  // brightest along its axis and near the lamp, so it reads as a soft beam of light falling on the road.
  const coneMaterial=new THREE.ShaderMaterial({uniforms:{strength:{value:0},tint:{value:new THREE.Color('#ffc36e')}},transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
    vertexShader:`varying float vUp;varying vec3 vNormalV,vViewV;void main(){vUp=uv.y;vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.);vViewV=-mv.xyz;vNormalV=normalize(normalMatrix*mat3(instanceMatrix)*normal);gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`uniform float strength;uniform vec3 tint;varying float vUp;varying vec3 vNormalV,vViewV;void main(){
      float facing=abs(dot(normalize(vNormalV),normalize(vViewV)));float a=strength*.6*pow(facing,1.2)*mix(.25,1.,smoothstep(0.,1.,vUp))*smoothstep(1.,.9,vUp);
      if(a<.003)discard;gl_FragColor=vec4(tint*a,a);}`});
  const coneGeo=new THREE.CylinderGeometry(.006,CONE_RADIUS,1,18,1,true);
  const cone=new THREE.InstancedMesh(coneGeo,coneMaterial,n);cone.renderOrder=7;cone.frustumCulled=false;cone.name='Street lamp light cones';
  const d=new THREE.Object3D();
  spots.forEach((s,i)=>{const top=s.y+HEIGHT,dx=Math.sin(s.angle),dz=Math.cos(s.angle);
    d.position.set(s.x,s.y+HEIGHT/2,s.z);d.rotation.set(0,0,0);d.scale.set(1,HEIGHT,1);d.updateMatrix();post.setMatrixAt(i,d.matrix);
    d.position.set(s.x+dx*ARM/2,top,s.z+dz*ARM/2);d.rotation.set(0,s.angle,0);d.scale.set(.006,.006,ARM);d.updateMatrix();arm.setMatrixAt(i,d.matrix);
    const hx=s.x+dx*ARM,hz=s.z+dz*ARM;
    d.position.set(hx,top-.006,hz);d.scale.set(.02,.009,.03);d.updateMatrix();head.setMatrixAt(i,d.matrix);
    const ground=Math.max(.014,field.height(hx,hz)),drop=top-.012-ground;
    d.position.set(hx,ground+drop/2,hz);d.rotation.set(0,0,0);d.scale.set(1,drop,1);d.updateMatrix();cone.setMatrixAt(i,d.matrix);
    s.hx=hx;s.hz=hz;s.top=top;glowPositions.set([hx,top-.014,hz],i*3);});
  for(const m of [post,arm,head,cone]){m.instanceMatrix.needsUpdate=true;m.frustumCulled=false;}
  post.castShadow=arm.castShadow=head.castShadow=true;post.name='Street lamp posts';arm.name='Street lamp arms';head.name='Street lamp heads';
  const glowGeo=new THREE.BufferGeometry();glowGeo.setAttribute('position',new THREE.BufferAttribute(glowPositions,3));
  const glow=new THREE.Points(glowGeo,glowMaterial);glow.frustumCulled=false;glow.renderOrder=8;glow.name='Street lamp glow';
  scene.add(post,arm,head,cone,glow);
  let count=n,intensity=1,night=0,painted=-1;
  const repaint=()=>{if(painted===count)return;painted=count;const old=lampUniforms.lampMap.value,{tex,box}=paintLampMap(spots,count);lampUniforms.lampMap.value=tex;lampUniforms.lampBox.value.set(...box);old?.dispose();};
  const apply=()=>{for(const m of [post,arm,head,cone])m.count=count;glowGeo.setDrawRange(0,count);const on=night*intensity;
    headMaterial.emissiveIntensity=on*2.2;glowMaterial.uniforms.strength.value=on*.5;glow.visible=cone.visible=on>.005&&count>0;coneMaterial.uniforms.strength.value=on;lampUniforms.lampStrength.value=count?on*LIGHT_POWER:0;};
  repaint();apply();
  // The slider repaints the light map once it rests, not on every step of a drag.
  let paintTimer=0;
  return {max:n,reservations:spots.map(s=>({x:s.x,z:s.z,r:.05})),
    setCount(v){count=Math.max(0,Math.min(n,Math.round(v)));apply();clearTimeout(paintTimer);paintTimer=setTimeout(repaint,120);},
    setIntensity(v){intensity=Math.max(0,v/100);apply();},
    update(nightMix,viewportHeight){glowMaterial.uniforms.viewport.value=viewportHeight;if(Math.abs(nightMix-night)>.002){night=nightMix;apply();}}};
}
