import * as THREE from 'three';
import { randomSeed, toWorld } from './geo.js';
import { CAR_SCALE } from './traffic.js';
import { surfaceHeight } from './world.js';

// Parked cars behind the kite beach: rows of cars nose-in beside the beach road (OSM 122867879, from the kite
// schools along the river bank), on its landward side, built like the traffic's cars and at their size on a side
// road. World units: 1 = 100 m.
const START=toWorld(28.32989,37.03768);   // the road's end at the kite schools
const SIZE=1.3;                           // the parked cars at 1.3x the traffic's side-road cars
const LENGTH=2.2,PITCH=.098*SIZE;         // the parking strip along the road, one car every ~13 m
const ROWS=[.15,.31,.53,.69,.91].map(d=>d*SIZE);         // rows' distance from the road's middle line: pairs back to back with an aisle between (2026-12-12: two more rows)
const PALETTE=['#e7c279','#e2e4dc','#c75b43','#538b9d','#a2b65c','#aab1be','#df9560','#30343a','#f4f1ea'];
const PARTS=[  // the traffic car (traffic.js), part by part
  {m:'tire',x:0,y:.038,z:.072,sx:.146,sy:.055,sz:.057},{m:'tire',x:0,y:.038,z:-.081,sx:.146,sy:.055,sz:.057},
  {m:'body',x:0,y:.071,z:0,sx:.144,sy:.072,sz:.302},{m:'glass',x:0,y:.132,z:-.016,sx:.117,sy:.061,sz:.153},
  {m:'body',x:0,y:.155,z:-.025,sx:.114,sy:.018,sz:.114},
  {m:'light',x:-.041,y:.08,z:.153,sx:.035,sy:.021,sz:.012},{m:'light',x:.041,y:.08,z:.153,sx:.035,sy:.021,sz:.012},
];

export function addParkedCars(scene,field,roads,houses){
  const road=roads.find(r=>r.kind==='unclassified'&&Math.hypot(r.points[0][0]-START[0],r.points[0][1]-START[1])<.05)
    ??roads.find(r=>r.kind==='unclassified'&&Math.hypot(r.points.at(-1)[0]-START[0],r.points.at(-1)[1]-START[1])<.05);
  if(!road)return {reservations:[]};
  const pts=Math.hypot(road.points[0][0]-START[0],road.points[0][1]-START[1])<.05?road.points:road.points.slice().reverse();
  const rand=randomSeed(77031),cars=[],reservations=[];
  const onHouse=(x,z)=>houses.some(h=>Math.hypot(h.x-x,h.z-z)<(h.s||.3)*.6+.09);
  let walked=0,next=PITCH/2;
  for(let i=1;i<pts.length&&walked<LENGTH;i++){const [ax,az]=pts[i-1],[bx,bz]=pts[i],l=Math.hypot(bx-ax,bz-az);if(!l)continue;
    const ux=(bx-ax)/l,uz=(bz-az)/l;
    // The landward side: the side farther from the shore.
    const mx=(ax+bx)/2,mz=(az+bz)/2,side=field.distance(mx-uz*.4,mz+ux*.4)>=field.distance(mx+uz*.4,mz-ux*.4)?1:-1,nx=-uz*side,nz=ux*side;
    for(;next<walked+l&&next<LENGTH;next+=PITCH){const t=next-walked,x0=ax+ux*t,z0=az+uz*t;
      ROWS.forEach((d,row)=>{const x=x0+nx*d,z=z0+nz*d;
        if(rand()<.14||field.isWater(x,z)||onHouse(x,z))return;
        // Nose-in, backed-in, nose-in, … : each back-to-back pair faces its own aisle.
        const face=Math.atan2(-nx,-nz)+(row%2===1?Math.PI:0)+(rand()-.5)*.12,s=(.84+rand()*.2)*CAR_SCALE*.8*SIZE;
        cars.push({x,z,y:surfaceHeight(field,x,z)+.004,a:face,s,c:PALETTE[Math.floor(rand()*PALETTE.length)]});reservations.push({x,z,r:.09*SIZE});});}
    walked+=l;}
  if(!cars.length)return {reservations};
  const geo=new THREE.BoxGeometry(1,1,1),mats={body:new THREE.MeshStandardMaterial({color:0xffffff,roughness:.78}),glass:new THREE.MeshStandardMaterial({color:'#385369',roughness:.45}),
    tire:new THREE.MeshStandardMaterial({color:'#23312c',roughness:1}),light:new THREE.MeshStandardMaterial({color:'#f7e8ae',roughness:.5})};
  const dummy=new THREE.Object3D(),color=new THREE.Color();
  PARTS.forEach(part=>{const m=new THREE.InstancedMesh(geo,mats[part.m],cars.length);m.name='Parked cars';m.castShadow=true;m.receiveShadow=true;
    cars.forEach((car,i)=>{const cos=Math.cos(car.a),sin=Math.sin(car.a),s=car.s;
      dummy.position.set(car.x+(part.x*cos+part.z*sin)*s,car.y+part.y*s,car.z+(-part.x*sin+part.z*cos)*s);dummy.rotation.set(0,car.a,0);dummy.scale.set(part.sx*s,part.sy*s,part.sz*s);dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);
      if(part.m==='body')m.setColorAt(i,color.set(car.c));});
    scene.add(m);});
  return {reservations};
}
