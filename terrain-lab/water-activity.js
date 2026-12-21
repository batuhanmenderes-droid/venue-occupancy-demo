import { batchActors } from './instance-manager.js';
import * as THREE from 'three';
import { pierLanding } from './yachts.js';
import { toWorld, randomSeed } from './geo.js';

const mat=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.75,...extra});
const box=new THREE.BoxGeometry(1,1,1),sphere=new THREE.SphereGeometry(1,8,6);
function mesh(parent,geometry,material,x,y,z,sx,sy,sz){const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.receiveShadow=true;parent.add(m);return m;}
// Lines are unlit, so they keep their day colour and opacity here and are dimmed by update() at night.

function line(parent,points,color,opacity){const g=new THREE.BufferGeometry().setFromPoints(points.map(p=>new THREE.Vector3(...p)));const m=new THREE.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false});m.userData.day={color:m.color.clone(),opacity};const l=new THREE.LineSegments(g,m);parent.add(l);return l;}
function makeWake(parent,length=.45,width=.10){return line(parent,[[0,.016,-.09],[-width,.016,-length],[0,.016,-.09],[width,.016,-length],[-width*.35,.016,-length*.47],[-width*.65,.016,-length*.78],[width*.35,.016,-length*.47],[width*.65,.016,-length*.78]],'#ddf7ef',.65);}

function routeFrom(points){const cumulative=[0];for(let i=1;i<points.length;i++)cumulative.push(cumulative[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));return {points,cumulative,length:cumulative.at(-1)};}
function along(route,d,out){d=Math.max(0,Math.min(route.length,d));let lo=0,hi=route.cumulative.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(route.cumulative[m]<=d)lo=m;else hi=m;}const a=route.points[lo],b=route.points[hi],t=(d-route.cumulative[lo])/(route.cumulative[hi]-route.cumulative[lo]||1);out[0]=a[0]+(b[0]-a[0])*t;out[1]=a[1]+(b[1]-a[1])*t;return out;}
const before=[0,0],after=[0,0],point=[0,0];
function heading(route,d,dir){const a=along(route,d-.055,before),b=along(route,d+.055,after);return Math.atan2((b[0]-a[0])*dir,(b[1]-a[1])*dir);}
function safeSegment(a,b,field,clearance=.005){const n=Math.max(2,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.035));for(let i=0;i<=n;i++){const t=i/n,x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;if(!field.isWater(x,z)||field.shoreDistance(x,z)>-clearance)return false;}return true;}

// Trace navigable sections from the actual rasterized Azmak water polygon. The
// fallback artist geography uses exactly the same route finder, not invented dry-land routes.
export function findRiverRoutes(field){
  const [left,top]=toWorld(28.3281,37.0577),[right,bottom]=toWorld(28.354,37.0467),step=.065,nx=Math.ceil((right-left)/step)+1,nz=Math.ceil((bottom-top)/step)+1,n=nx*nz;
  const wet=new Uint8Array(n),clearance=new Float32Array(n),seen=new Uint8Array(n);
  const at=id=>[left+(id%nx)*step,top+Math.floor(id/nx)*step];
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const id=j*nx+i,x=left+i*step,z=top+j*step,d=-field.shoreDistance(x,z);if(field.isWater(x,z)&&d>.012&&d<1.2){wet[id]=1;clearance[id]=d;}}
  const neighbors=id=>{const x=id%nx,z=Math.floor(id/nx),list=[];for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){const a=x+dx,b=z+dz;if(a<0||a>=nx||b<0||b>=nz)continue;const next=b*nx+a;if(!wet[next])continue;if(dx&&dz&&!wet[z*nx+a]&&!wet[b*nx+x])continue;list.push(next);}return list;};
  const components=[];for(let start=0;start<n;start++){if(!wet[start]||seen[start])continue;const queue=[start];seen[start]=1;let lo=start,hi=start;
    for(let p=0;p<queue.length;p++){const id=queue[p];if(id%nx<lo%nx)lo=id;if(id%nx>hi%nx)hi=id;for(const next of neighbors(id))if(!seen[next]){seen[next]=1;queue.push(next);}}
    if(queue.length>9&&hi%nx-lo%nx>5)components.push({lo,hi,extent:hi%nx-lo%nx,size:queue.length});
  }
  components.sort((a,b)=>b.extent-a.extent||b.size-a.size);
  const routes=[];for(const component of components.slice(0,4)){
    const parent=new Int32Array(n);parent.fill(-1);const queue=[component.lo];parent[component.lo]=component.lo;
    for(let p=0;p<queue.length&&parent[component.hi]<0;p++){const id=queue[p],adj=neighbors(id).sort((a,b)=>clearance[b]-clearance[a]);for(const next of adj)if(parent[next]===-1){parent[next]=id;queue.push(next);}}
    if(parent[component.hi]<0)continue;
    const path=[];for(let id=component.hi;;id=parent[id]){path.push(at(id));if(id===component.lo)break;}path.reverse();
    const points=[path[0]];for(let i=0;i<path.length-1;){let j=Math.min(i+10,path.length-1);while(j>i+1&&!safeSegment(path[i],path[j],field,.009))j--;points.push(path[j]);i=j;}
    const route=routeFrom(points);if(route.length>.35)routes.push(route);
  }
  return routes;
}

function kiteRoutes(field){
  // Sweep from Gökçe to Akyaka, measuring each lane from the active shoreline.
  const [cx,cz]=toWorld(28.307,37.031);
  const pier=pierLanding(field);
  if(!pier)return [];
  const start=[-7.6, 3.4]; // Gökçe end of the white-crested shoreline in the water shader.
  const routes=[];
  // Six close lanes just inside the surf, then lanes further out in the gulf (2026-12-12), fewer riders the further out.
  const CLEARANCES=[1.72,1.765,1.81,1.855,1.9,1.945];
  for(const clearance of CLEARANCES){const lane=routes.length,points=[];
    // Approach from the Gökçe side, clear of boats moored along the deck.
    const berthOffset=.75+lane*.08;
    const end=[pier.x+pier.dx*1.5+pier.dz*berthOffset,pier.z+pier.dz*1.5-pier.dx*berthOffset];
    for(let i=0;i<=180;i++){
      const t=i/180, dx=start[0]+(end[0]-start[0])*t-cx, dz=start[1]+(end[1]-start[1])*t-cz;
      const length=Math.hypot(dx,dz), ux=dx/length, uz=dz/length;
      let distance=0;
      while(distance<length+12){
        const x=cx+ux*distance,z=cz+uz*distance;
        const remaining=-field.shoreDistance(x,z)-clearance;
        if(remaining<=.025)break;
        distance+=Math.min(.5,Math.max(.025,remaining*.65));
      }
      if(distance>=length+12)continue;
      const point=[cx+ux*distance,cz+uz*distance];
      if(field.isWater(...point))points.push(point);
    }
    if(field.isWater(...end) && points.length && Math.hypot(points.at(-1)[0]-end[0],points.at(-1)[1]-end[1])>.02)points.push(end);
    if(points.length>1&&points.slice(1).every((p,i)=>safeSegment(points[i],p,field,.10))){
      const r=routeFrom(points.reverse());r.clearance=clearance;routes.push(r);
    }
  }
  // Lanes further out: the near lanes shifted toward the middle of the gulf, 80 m to 450 m out.
  const near=routes.slice(0,3);
  for(const [k,out] of [.8,1.5,2.3,3.2,4.5].entries()){const base=near[k%near.length];if(!base)break;
    const pts=base.points.map(([x,z])=>{const dx=cx-x,dz=cz-z,l=Math.hypot(dx,dz)||1;return [x+dx/l*out,z+dz/l*out];}).filter(p=>field.isWater(...p)&&-field.shoreDistance(...p)>.4);
    if(pts.length>8&&pts.slice(1).every((p,i)=>safeSegment(pts[i],p,field,.10))){const r=routeFrom(pts);r.clearance=2.25+k*.5;routes.push(r);}}
  return routes;
}

// The canopy is an arch: a band bent round a centre below it, so both wingtips point down to the lines like a real
// kite seen from the front; about twice as wide as tall. t: -1..1 across the span, v: 0 at the outer edge, 1 at the inner.
const KITE_R=.26,KITE_CHORD=.13,KITE_SWEEP=1.2;
function kiteArc(t,v){const a=t*KITE_SWEEP,r=KITE_R-KITE_CHORD*v;return [Math.sin(a)*r,Math.cos(a)*r-Math.cos(KITE_SWEEP)*KITE_R,(1-t*t)*.06];}
function kiteCanopy(color){
  const colors=[new THREE.Color(color),new THREE.Color('#eef1e3'),new THREE.Color(color).multiplyScalar(.64)],pos=[],rgb=[];
  // A broad, nearly square canopy (2026-12-12: was a thin C), gently arched, with individually coloured sail panels.
  const point=(i,inner)=>kiteArc(i/10*2-1,inner?1:0);
  for(let i=0;i<10;i++){const c=colors[i===4||i===5?1:i%3===0?2:0];for(const p of [point(i,false),point(i,true),point(i+1,false),point(i+1,false),point(i,true),point(i+1,true)]){pos.push(...p);rgb.push(c.r,c.g,c.b);}}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));g.computeVertexNormals();return g;
}

// One shared sail material (lit like the rest of the scene; a touch rougher so the panels do not shine at night).
const kiteSailMat=mat(0xffffff,{side:THREE.DoubleSide,vertexColors:true,flatShading:true,roughness:.92});
function makeKiter(color){
  const g=new THREE.Group(),board=mat('#eff2e8'),rider=mat('#273c46'),skin=mat('#cfa284'),suit=mat(color);
  mesh(g,box,board,0,.036,0,.075,.018,.19);mesh(g,box,rider,0,.095,-.025,.043,.104,.058);mesh(g,box,suit,0,.145,-.02,.057,.072,.052);mesh(g,sphere,skin,0,.205,-.02,.028,.033,.028);
  // The canopy and its lines hang on a rig that turns to face the camera every frame (update), so the kites always
  // show their broad side to the viewer, whatever way the rider is heading.
  const rig=new THREE.Group();g.add(rig);g.userData.rig=rig;
  const sail=mesh(rig,kiteCanopy(color),kiteSailMat,.34,.86,.12,1,1,1);sail.rotation.y=-.35;sail.rotation.z=-.16;sail.updateMatrix();
  // The lines run from the rider's bar to the two wingtips, taken from the canopy itself (middle of each tip's chord).
  const tip=t=>new THREE.Vector3(...kiteArc(t,.5)).applyMatrix4(sail.matrix).toArray();
  line(rig,[[-.018,.158,-.012],tip(-1),[.018,.158,-.012],tip(1)],'#f5f3dc',.76);makeWake(g,.32,.08);return g;
}

function makeBoat(color){
  const g=new THREE.Group(),shape=new THREE.Shape();shape.moveTo(-.085,-.16);shape.lineTo(.085,-.16);shape.lineTo(.09,.06);shape.lineTo(.055,.145);shape.lineTo(0,.195);shape.lineTo(-.055,.145);shape.lineTo(-.09,.06);shape.closePath();
  const hullGeo=new THREE.ExtrudeGeometry(shape,{depth:.065,bevelEnabled:true,bevelThickness:.008,bevelSize:.013,bevelSegments:1,steps:1});hullGeo.rotateX(-Math.PI/2);hullGeo.rotateY(Math.PI);mesh(g,hullGeo,mat('#e4e2d1'),0,.008,0,1,1,1);
  mesh(g,box,mat('#a79066'),0,.080,-.012,.135,.018,.276);
  for(const x of [-.061,.061])for(const z of [-.09,.09])mesh(g,box,mat('#b6a78b'),x,.14,z,.013,.12,.013);
  mesh(g,box,mat(color),0,.2,0,.17,.026,.24);
  mesh(g,box,mat('#365568'),0,.114,.104,.13,.04,.018);makeWake(g,.36,.085);return g;
}

export function addWaterActivity(world,field,instanced=true){
  const unlit=new Set(),sails=new Map();
  const kiteLayer=new THREE.Group(),boatLayer=new THREE.Group();
  world.add(kiteLayer,boatLayer);
  const random=randomSeed(9901),kiterRoutes=kiteRoutes(field),riverRoutes=findRiverRoutes(field),kites=[],boats=[],colors=['#dd5362','#f6c650','#2fb7d6','#f08a2c','#8fcf4f','#8a63d2','#ff6fa8','#1f8f7a','#e8e04a','#3d6fd8','#c0392b','#20c4a0'];  // every kite its own colour
  // Riders per lane fall off with distance from the shore; they are dealt out round-robin so any visible count
  // (the Kitesurfers setting shows the first n) keeps the same near-dense, far-sparse spread.
  const weight=r=>r.clearance<2?1:Math.max(.3,.9-(r.clearance-2.25)*.27),pool=[];
  kiterRoutes.forEach(r=>{r.riders=0;r.quota=weight(r);});
  for(let i=0;i<72&&kiterRoutes.length;i++){
    const route=kiterRoutes.reduce((a,b)=>(b.riders+.5)/b.quota<(a.riders+.5)/a.quota?b:a);route.riders++;pool.push(route);}
  pool.forEach((route,i)=>{const group=makeKiter(colors[i%colors.length]);// Canopy span is 40% of the small moored boat's hull length.
    group.scale.setScalar((.22*1.55*.65)*.4/.58*1.6*1.8);  // 1.6× bigger (2026-12-11), then 1.8× more (2026-12-12)
    kiteLayer.add(group);kites.push({group,route,distance:(route.seen=(route.seen||0)+1,((route.seen*.618)%1)*route.length),dir:random()<.5?1:-1,speed:.30+random()*.16,phase:random()*6.28});});
  for(let i=0;i<8&&riverRoutes.length;i++){const route=riverRoutes[i%riverRoutes.length],group=makeBoat(['#e6e3cc','#80aab8','#c9b58b','#c4d2d6'][i%4]);group.scale.setScalar(.66);boatLayer.add(group);boats.push({group,route,distance:(i+.5)/8*route.length,dir:i%2?1:-1,speed:.10+random()*.042,phase:random()*6.28});}
  for(const {group} of [...kites,...boats])group.traverse(o=>{
    if(o.isLine)unlit.add(o.material);
    if(o.material===kiteSailMat){
      const key=o.geometry.attributes.color.array.slice(0,3).join();
      if(sails.has(key))o.geometry=sails.get(key);
      else sails.set(key,o.geometry);
    }
  });
  const riders=instanced?batchActors(kiteLayer,kites):null,hulls=instanced?batchActors(boatLayer,boats):null;
  let kiteCount=32,boatCount=4;
  function move(item,dt,clock){const length=item.route.length;item.distance+=item.dir*dt*item.speed;if(item.distance>length){item.distance=2*length-item.distance;item.dir=-1;}else if(item.distance<0){item.distance=-item.distance;item.dir=1;}
    along(item.route,item.distance,point);
    sphereBounds.center.set(point[0],.3,point[1]);
    item.group.visible=!clip||view.intersectsSphere(sphereBounds);
    if(!item.group.visible)return;
    item.group.position.set(point[0],.018+Math.sin(clock*2+item.phase)*.012,point[1]);
    item.group.rotation.y=heading(item.route,item.distance,item.dir);
  }
  let clip=false;
  const sphereBounds=new THREE.Sphere(new THREE.Vector3(),2.5),view=new THREE.Frustum(),projection=new THREE.Matrix4();
  const toCamera=new THREE.Vector3();
  function update(dt,clock,night=0,camera=null,boatDt=dt,level=0,culling=true){
    clip=!!camera&&culling;
    if(clip){camera.updateMatrixWorld();view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));}
    let yaw=0,tilt=0;if(camera){camera.getWorldDirection(toCamera).negate();yaw=Math.atan2(toCamera.x,toCamera.z);tilt=Math.asin(Math.min(1,Math.max(-1,toCamera.y)))*.7;}
    for(const m of unlit){m.color.copy(m.userData.day.color).multiplyScalar(1-.78*night);m.opacity=m.userData.day.opacity*(1-.45*night);}
    kiteSailMat.color.setScalar(1-.35*night);
    if(kiteLayer.visible&&dt>=0)kites.forEach((item,i)=>{item.group.visible=i<kiteCount&&level<3;if(item.group.visible){move(item,dt,clock);if(camera&&item.group.visible)item.group.userData.rig.rotation.set(tilt,yaw-item.group.rotation.y,0,'YXZ');}});
    if(boatLayer.visible&&boatDt>=0)boats.forEach((item,i)=>{item.group.visible=i<boatCount&&level<3;if(item.group.visible)move(item,boatDt,clock);});
    if(dt>=0&&kiteLayer.visible)riders?.(kiteCount,level);
    if(boatDt>=0&&boatLayer.visible)hulls?.(boatCount,level);
  }
    update(0,0);return{kiteLayer,boatLayer,setKites:n=>{kiteCount=n;},setBoats:n=>{boatCount=n;},update,available:{kites:kites.length,boats:boats.length}};
}
