// Pines leaning out over the sea along Akyaka's rocky west coast (2026-12-12): on the rock-textured bank and in the
// strips of land left between the coast road and the water, Turkish pines grow bent toward the gulf, as they do on
// the real coast. A trunk tilted seaward under stacked cones, like the map's other pines. They sway with the wind.
import * as THREE from 'three';
import { installWind, setWindAttribute, windDepthMaterial } from './wind.js';

const X0=-12.6,X1=-34,Z0=-24.5,Z1=-13.5,MOY=[-35,-17.2];

export function addCoastalPines(scene,field,roadMask,houses=[]){
  let seed=20261212;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
  const nearRoad=(x,z,r)=>{if(roadMask(x,z))return true;for(let i=0;i<8;i++){const a=i*Math.PI/4;if(roadMask(x+Math.cos(a)*r,z+Math.sin(a)*r))return true;}return false;};
  const nearHouse=(x,z)=>houses.some(h=>Math.hypot(h.x-x,h.z-z)<.12+(h.s||.1)*.9);
  const trees=[],step=.15;
  for(let z=Z0;z<Z1;z+=step)for(let x=X1;x<X0;x+=step){
    const px=x+(rnd()-.5)*step*.9,pz=z+(rnd()-.5)*step*.9;
    if(field.isWater(px,pz))continue;
    const d=field.shoreDistance(px,pz);if(d<.05||d>.85)continue;
    if(((px-MOY[0])/2.8)**2+((pz-MOY[1])/1.9)**2<1)continue;                 // not on Moy Beach's sand
    if(rnd()>.62-.4*(d/.85))continue;                                          // thicker at the water, thinning inland
    if(nearRoad(px,pz,.07)||nearHouse(px,pz))continue;
    if(trees.some(t=>Math.hypot(t.x-px,t.z-pz)<.22))continue;
    // Seaward: down the shore-distance slope.
    const e=.05,gx=field.shoreDistance(px+e,pz)-field.shoreDistance(px-e,pz),gz=field.shoreDistance(px,pz+e)-field.shoreDistance(px,pz-e),gl=Math.hypot(gx,gz)||1;
    const sx=-gx/gl,sz=-gz/gl,tilt=(.28+.32*(1-d/.85))*(.8+.4*rnd());
    trees.push({x:px,z:pz,y:field.height(px,pz),sx,sz,tilt,h:.62+rnd()*.28,c:rnd()});
  }
  if(!trees.length)return [];
  const d=new THREE.Object3D(),up=new THREE.Vector3(),q=new THREE.Quaternion(),axis=new THREE.Vector3();
  const lean=t=>{axis.set(t.sz,0,-t.sx).normalize();q.setFromAxisAngle(axis,t.tilt);return q;};  // tips the top toward (sx,sz)
  const trunkGeo=new THREE.CylinderGeometry(.35,.6,1,5);trunkGeo.translate(0,.5,0);
  const crownGeo=new THREE.ConeGeometry(1,1,7);crownGeo.translate(0,.5,0);
  const trunkMat=new THREE.MeshStandardMaterial({color:'#7a5a3e',roughness:.95,flatShading:true});
  const crownMat=new THREE.MeshStandardMaterial({color:'#4c6b33',roughness:.9,flatShading:true});
  const trunks=[],crowns=[];
  for(const t of trees){
    const qq=lean(t).clone();up.set(0,1,0).applyQuaternion(qq);
    trunks.push({x:t.x,y:t.y-.005,z:t.z,q:qq,sx:.038,sy:t.h,sz:.038,w:[t.y,t.h,.5]});
    // Pine crown: three stacked cones along the leaning trunk, widest at the bottom, like the map's other pines.
    for(const [f,r,ch] of [[.42,.15,.3],[.6,.12,.26],[.78,.085,.22]]){const L=t.h*f;
      crowns.push({x:t.x+up.x*L,y:t.y+up.y*L,z:t.z+up.z*L,q:qq,sx:r,sy:ch,sz:r,w:[t.y,t.h+.1,.5],shade:t.c});}
  }
  const build=(geo,mat,list,name)=>{const m=new THREE.InstancedMesh(geo,mat,list.length);
    list.forEach((p,i)=>{d.position.set(p.x,p.y,p.z);d.quaternion.copy(p.q);d.scale.set(p.sx,p.sy,p.sz);d.updateMatrix();m.setMatrixAt(i,d.matrix);
      if(p.shade!=null)m.setColorAt(i,new THREE.Color('#3f6a35').lerp(new THREE.Color('#577f3e'),p.shade));});
    setWindAttribute(m,list);installWind(mat);m.customDepthMaterial=windDepthMaterial();
    m.name=name;m.castShadow=true;m.receiveShadow=true;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;m.computeBoundingSphere();scene.add(m);};
  crownMat.color.set('#ffffff');
  build(trunkGeo,trunkMat,trunks,'Coastal pine trunks');build(crownGeo,crownMat,crowns,'Coastal pine crowns');
  return trees.map(t=>({x:t.x,z:t.z,r:.16}));  // the scattered trees and bushes keep clear of them
}
