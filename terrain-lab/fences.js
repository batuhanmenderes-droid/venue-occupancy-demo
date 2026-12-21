// Wire fences round the fields of the Azmak delta meadow (drawn by hand on the map, 2026-12-12): timber posts every
// ~14 m with three strands of wire between them, so the open meadow reads as fenced farmland.
import * as THREE from 'three';
import { installWind, setWindAttribute, windDepthMaterial } from './wind.js';

// World units (1 = 100 m). Each line is a fence run; a closed field repeats its first point at the end.
const FENCE_LINES=[
  [[1.76,-18.38],[4.49,-19.11],[7.08,-16.92],[2.43,-14.52],[1.76,-18.38]],
  [[1.62,-14.77],[1.04,-18.19],[-2.16,-18.24],[-2.79,-16.35],[-1.86,-13.96],[0.67,-13.83]],
  [[-3.94,-16.93],[-3.29,-16.65],[-3.41,-14.67],[-4.81,-14.59],[-5.02,-15.72],[-3.94,-16.93]],
  [[-6.98,-16.28],[-5.74,-16.06],[-5.83,-14.69],[-6.85,-14.1],[-7.66,-14.67],[-7.55,-15.71],[-6.98,-16.28]],
  [[-5.88,-14.05],[-5.69,-10.52],[-2.68,-10.74],[-1.25,-9.92],[-1.23,-6.47],[-2.91,-3.33]],
  [[-4.89,-9.73],[-5.42,-3.75],[-2.23,-4.94]],
  [[9.24,-13.49],[6.39,-11.97],[3.32,-10.89],[0.26,-10.49],[-1.17,-10.53]],
  [[6.5,-12.09],[7.52,-7.65],[10.2,-8.2]],
  [[7.4,-7.53],[6.95,-4.55],[7.04,-1.72],[8.65,-1.73],[10.25,-1.87]],
  [[3.32,-10.89],[2.59,-6.58],[2.83,-1.76]],
  [[2.59,-6.58],[0.73,-5.91],[-1.48,-6.49]],
  [[0.68,-5.73],[-0.28,-2.1]],
  [[-3.72,-3.45],[-0.47,-2.05],[2.72,-1.65],[1.79,0.87],[-3.39,-0.6],[-5.26,-0.85],[-3.72,-3.45]],
  [[3.69,-1.83],[8.28,-1.63],[9.93,-1.28],[9.14,1.51],[2.81,1.19],[3.69,-1.83]],
];
const SPACING=.15,POST_H=.1,POST_W=.02,WIRES=[.03,.058,.086],WIRE_T=.0075;

export function addFences(scene,field){
  const posts=[],wires=[];
  for(const line of FENCE_LINES){
    let prev=null;
    for(let i=1;i<line.length;i++){
      const [ax,az]=line[i-1],[bx,bz]=line[i],len=Math.hypot(bx-ax,bz-az),n=Math.max(1,Math.round(len/SPACING));
      for(let k=i===1?0:1;k<=n;k++){
        const x=ax+(bx-ax)*k/n,z=az+(bz-az)*k/n;
        if(field.isWater(x,z)){prev=null;continue;}  // no fence across a stream
        const p={x,z,y:field.height(x,z)};posts.push(p);
        if(prev)wires.push([prev,p]);prev=p;
      }
    }
  }
  const d=new THREE.Object3D();
  const postMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:'#6e5638',roughness:.95}),posts.length);
  posts.forEach((p,i)=>{d.position.set(p.x,p.y+POST_H/2-.006,p.z);d.rotation.set(0,(i*1.7)%3.14,0);d.scale.set(POST_W,POST_H,POST_W);d.updateMatrix();postMesh.setMatrixAt(i,d.matrix);});
  const wireMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:'#b9b6aa',roughness:.5,metalness:.4}),wires.length*WIRES.length);
  let w=0;for(const [a,b] of wires){const len=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);
    for(const h of WIRES){d.position.set((a.x+b.x)/2,(a.y+b.y)/2+h,(a.z+b.z)/2);d.rotation.set(0,Math.atan2(b.x-a.x,b.z-a.z),0);d.rotateX(-Math.atan2(b.y-a.y,Math.hypot(b.x-a.x,b.z-a.z)));d.scale.set(WIRE_T,WIRE_T,len);d.updateMatrix();wireMesh.setMatrixAt(w++,d.matrix);}}
  for(const [m,name] of [[postMesh,'Field fence posts'],[wireMesh,'Field fence wire']]){m.name=name;m.castShadow=true;m.receiveShadow=true;m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere();scene.add(m);}
  const reserved=posts.map(p=>({x:p.x,z:p.z,r:.05}));  // trees and bushes keep a little clear of the fence line
  addPlots(scene,field,reserved);
  return reserved;
}

// Inside the closed fields (2026-12-12): orange and pomegranate orchards in straight rows, a maize field and a sesame
// field whose harvest stands in rows of conical stooks. Each field is cleared of the wild trees, bushes and grass
// (reservations) so the rows read as farmland; a tractor laps the edge of the two arable fields.
const PLOTS=[{i:0,kind:'orange'},{i:3,kind:'pomegranate'},{i:12,kind:'maize'},{i:2,kind:'sesame'},{i:13,kind:'maize'},{i:1,kind:'maize'},
  // The fields in the middle of the meadow, closed by the fence runs round them.
  {poly:[[3.32,-10.89],[6.39,-11.97],[7.52,-7.65],[7.2,-6.4],[2.59,-6.58]],kind:'orange'},
  {poly:[[2.59,-6.58],[7.2,-6.4],[6.95,-4.55],[7.04,-1.72],[2.83,-1.76]],kind:'sesame'},
  {poly:[[-1.17,-10.53],[0.26,-10.49],[3.32,-10.89],[2.59,-6.58],[0.73,-5.91],[-1.48,-6.49],[-1.25,-9.92]],kind:'maize'},
  {poly:[[0.68,-5.73],[2.59,-6.58],[2.83,-1.76],[-0.28,-2.1]],kind:'pomegranate'},
  {poly:[[-1.23,-6.47],[0.68,-5.73],[-0.28,-2.1],[-2.91,-3.33]],kind:'maize'},
  {poly:[[-4.89,-9.73],[-2.68,-10.4],[-1.25,-9.92],[-1.23,-6.47],[-2.23,-4.94],[-5.42,-3.75]],kind:'orange'},
  {poly:[[7.52,-7.65],[10.2,-8.2],[10.25,-1.87],[8.65,-1.73],[7.04,-1.72],[6.95,-4.55],[7.4,-7.53]],kind:'pomegranate'},
  {poly:[[6.39,-11.97],[9.24,-13.49],[10.2,-8.2],[7.52,-7.65]],kind:'sesame'},
  // …and the last open ones: the long strip between the northern fields and the middle row, the corner north-east of
  // it, the south-west corner by the beach and the sliver between the two southern fields.
  {poly:[[-5.69,-10.52],[-5.88,-14.05],[-1.86,-13.96],[-1.1,-13.9],[-1.17,-10.53],[-2.68,-10.74]],kind:'maize'},
  {poly:[[-1.1,-13.9],[0.67,-13.83],[2.43,-14.52],[6.39,-11.97],[3.32,-10.89],[0.26,-10.49],[-1.17,-10.53]],kind:'maize'},
  {poly:[[2.43,-14.52],[7.08,-16.92],[9.24,-13.49],[6.39,-11.97]],kind:'maize'},
  {poly:[[-5.42,-3.75],[-2.23,-4.94],[-2.91,-3.33],[-3.72,-3.45],[-5.26,-0.85]],kind:'maize'},
  {poly:[[2.72,-1.65],[3.69,-1.83],[2.81,1.19],[1.79,0.87]],kind:'maize'},
].map(p=>{const poly=p.poly||FENCE_LINES[p.i];return {...p,poly:poly[0]===poly.at(-1)?poly:[...poly,poly[0]]};});
const TRACTOR_FIELDS=[12,13];
function inPoly(poly,x,z){let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [xi,zi]=poly[i],[xj,zj]=poly[j];if((zi>z)!==(zj>z)&&x<(xj-xi)*(z-zi)/(zj-zi)+xi)inside=!inside;}return inside;}
function edgeDist(poly,x,z){let m=1e9;for(let i=1;i<poly.length;i++){const [ax,az]=poly[i-1],[bx,bz]=poly[i],dx=bx-ax,dz=bz-az,L=dx*dx+dz*dz||1e-9,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/L));m=Math.min(m,Math.hypot(ax+dx*t-x,az+dz*t-z));}return m;}
// Points in rows inside a field, the rows parallel to its longest side, keeping `margin` from the fence.
function rowPoints(poly,rowGap,step,margin){
  let best=0,ux=1,uz=0;for(let i=1;i<poly.length;i++){const dx=poly[i][0]-poly[i-1][0],dz=poly[i][1]-poly[i-1][1],l=Math.hypot(dx,dz);if(l>best){best=l;ux=dx/l;uz=dz/l;}}
  const vx=-uz,vz=ux;let a0=1e9,a1=-1e9,b0=1e9,b1=-1e9;for(const [x,z] of poly){const a=x*ux+z*uz,b=x*vx+z*vz;a0=Math.min(a0,a);a1=Math.max(a1,a);b0=Math.min(b0,b);b1=Math.max(b1,b);}
  const out=[];for(let b=b0+rowGap/2;b<b1;b+=rowGap)for(let a=a0+step/2;a<a1;a+=step){const x=a*ux+b*vx,z=a*uz+b*vz;if(inPoly(poly,x,z)&&edgeDist(poly,x,z)>margin)out.push([x,z,Math.atan2(ux,uz)]);}
  return out;
}
const SPECS={ // row gap, step along the row, margin from the fence
  orange:[.62,.56,.26],pomegranate:[.52,.46,.22],maize:[.17,.13,.18],sesame:[.46,.4,.2]};
const mat=(color,o={})=>new THREE.MeshStandardMaterial({color,roughness:.9,flatShading:true,...o});
// Items with w = [ground y, height, flex] sway in the wind like the rest of the vegetation (wind.js).
function instanced(scene,geo,material,list,fn,name,shadow=true){
  const m=new THREE.InstancedMesh(geo,material,list.length),d=new THREE.Object3D();
  if(list.some(p=>p.w)){setWindAttribute(m,list);installWind(material);if(shadow)m.customDepthMaterial=windDepthMaterial();}
  list.forEach((p,i)=>{d.position.set(0,0,0);d.rotation.set(0,0,0);d.scale.set(1,1,1);fn(d,p);d.updateMatrix();m.setMatrixAt(i,d.matrix);});
  m.name=name;m.castShadow=shadow;m.receiveShadow=true;m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere();scene.add(m);return m;
}
function addPlots(scene,field,reserved){
  let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
  const items={orange:[],pomegranate:[],maize:[],sesame:[]};
  for(const {poly,kind} of PLOTS){const [gap,step,margin]=SPECS[kind];
    for(const [x,z,r] of rowPoints(poly,gap,step,margin))if(!field.isWater(x,z)){const y=field.height(x,z),sc=.88+rnd()*.24;items[kind].push({x,z,y,s:sc,r:kind==='maize'?r+(rnd()-.5)*.8:rnd()*6.28,w:kind==='sesame'?null:[y,kind==='maize'?.22*sc:.4*sc,kind==='maize'?1.6:.75]});}
    let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const [x,z] of poly){x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);}
    for(let z=z0;z<=z1;z+=.2)for(let x=x0;x<=x1;x+=.2)if(inPoly(poly,x,z))reserved.push({x,z,r:.16});}
  const trunkGeo=new THREE.CylinderGeometry(.5,.65,1,6),ball=new THREE.IcosahedronGeometry(1,1),trunkMat=mat('#6b4f34');
  // Orange trees: a short trunk under a big round glossy crown hung with oranges.
  // Pomegranates: a lower, wider bush of several crowns with red fruit.
  for(let [kind,crownColor,fruitColor,h,w] of [['orange','#3f6f2c','#f28c1c',.44,.25],['pomegranate','#6c8f3a','#c8302c',.32,.21]]){
    const list=items[kind];if(!list.length)continue;w*=.75;  // crown 25% smaller, trunk 30% taller (2026-12-12)
    instanced(scene,trunkGeo,trunkMat,list,(d,p)=>{d.position.set(p.x,p.y+h*.325*p.s,p.z);d.scale.set(.05*p.s,h*.65*p.s,.05*p.s);},`${kind} trunks`);
    const crowns=[];for(const p of list){if(kind==='orange')crowns.push({x:p.x,z:p.z,y:p.y+h*.77*p.s,sx:w*p.s,sy:w*.88*p.s,r:p.r,w:p.w});
      else for(let k=0;k<3;k++){const a=p.r+k*2.1;crowns.push({x:p.x+Math.sin(a)*w*.42*p.s,z:p.z+Math.cos(a)*w*.42*p.s,y:p.y+h*(.7+.1*k)*p.s,sx:w*.68*p.s,sy:w*.6*p.s,r:a,w:p.w});}}
    instanced(scene,ball,mat(crownColor),crowns,(d,p)=>{d.position.set(p.x,p.y,p.z);d.rotation.y=p.r;d.scale.set(p.sx,p.sy,p.sx);},`${kind} crowns`);
    const fruit=[];for(const p of list)for(let k=0;k<9;k++){const a=p.r+k*2.4,e=(rnd()-.35)*1.1,R=w*.95*p.s;fruit.push({x:p.x+Math.sin(a)*Math.cos(e)*R,z:p.z+Math.cos(a)*Math.cos(e)*R,y:p.y+h*.77*p.s+Math.sin(e)*R*.85,w:p.w});}
    instanced(scene,ball,mat(fruitColor,{roughness:.55,flatShading:false}),fruit,(d,p)=>{d.position.set(p.x,p.y,p.z);d.scale.setScalar(.026);},`${kind} fruit`,false);
  }
  // Maize: tall stalks with a pale tassel, close along the rows.
  const stalkGeo=new THREE.ConeGeometry(1,1,5);stalkGeo.translate(0,.5,0);
  instanced(scene,stalkGeo,mat('#86a83e'),items.maize,(d,p)=>{d.position.set(p.x,p.y-.004,p.z);d.rotation.y=p.r;d.scale.set(.04*p.s,.22*p.s,.04*p.s);},'maize stalks');
  instanced(scene,ball,mat('#e2c766'),items.maize,(d,p)=>{d.position.set(p.x,p.y+.21*p.s,p.z);d.scale.set(.022,.034,.022);},'maize tassels',false);
  // Sesame: the cut stems stand bundled in conical stooks, in rows.
  const stookGeo=new THREE.ConeGeometry(1,1,7,1,true);stookGeo.translate(0,.5,0);
  instanced(scene,stookGeo,mat('#c7a35e',{side:THREE.DoubleSide}),items.sesame,(d,p)=>{d.position.set(p.x,p.y-.004,p.z);d.rotation.y=p.r;d.scale.set(.1*p.s,.27*p.s,.1*p.s);},'sesame stooks');
  addTractors(scene,field);
}

// Tractors lap the inside edge of the arable fields.
let tractors=[];
function insetLoop(poly,by){let cx=0,cz=0;const n=poly.length-1;for(let i=0;i<n;i++){cx+=poly[i][0];cz+=poly[i][1];}cx/=n;cz/=n;
  const pts=poly.map(([x,z])=>{const dx=cx-x,dz=cz-z,l=Math.hypot(dx,dz)||1;return [x+dx/l*by,z+dz/l*by];});
  const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));return {pts,cum,length:cum.at(-1)};}
let blobTexture=null;
function blobShadow(){
  if(!blobTexture){const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),gr=x.createRadialGradient(32,32,0,32,32,32);
    gr.addColorStop(0,'rgba(0,0,0,.55)');gr.addColorStop(.6,'rgba(0,0,0,.28)');gr.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=gr;x.fillRect(0,0,64,64);blobTexture=new THREE.CanvasTexture(c);}
  const m=new THREE.Mesh(new THREE.PlaneGeometry(.2,.3),new THREE.MeshBasicMaterial({map:blobTexture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
  m.rotation.x=-Math.PI/2;m.position.set(.05,.004,.05);m.renderOrder=1;m.name='Tractor shadow';return m;
}
function makeTractor(){
  const g=new THREE.Group(),red=mat('#c8322a',{flatShading:false,roughness:.6}),dark=mat('#2a2a2a'),glass=mat('#9fc3cf',{roughness:.2});
  const box=new THREE.BoxGeometry(1,1,1),wheel=new THREE.CylinderGeometry(1,1,1,12);wheel.rotateZ(Math.PI/2);
  // Tractors move, so they stay out of the baked shadow map (main.js); a soft dark ellipse on the ground, pushed away from
  // the sun, stands in for their shadow.
  const add=(geo,m,x,y,z,sx,sy,sz)=>{const o=new THREE.Mesh(geo,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=false;g.add(o);};
  g.add(blobShadow());
  add(box,red,0,.07,.05,.07,.06,.14);            // bonnet
  add(box,red,0,.09,-.05,.1,.04,.08);            // body over the rear axle
  add(box,glass,0,.15,-.05,.085,.08,.075);       // cab
  add(box,red,0,.195,-.05,.1,.012,.09);          // roof
  for(const x of [-.065,.065]){add(wheel,dark,x,.055,-.06,.035,.055,.055);add(wheel,dark,x,.032,.1,.025,.032,.032);}
  add(box,dark,0,.13,.1,.012,.06,.012);          // exhaust
  return g;
}
function addTractors(scene,field){
  tractors=TRACTOR_FIELDS.map((i,k)=>{const loop=insetLoop(FENCE_LINES[i],.14),group=makeTractor();group.scale.setScalar(1.8);scene.add(group);
    return {group,loop,field,d:k*.37*loop.length,speed:.09};});
  updateTractors(0);
}
export function updateTractors(dt){
  for(const t of tractors){const {pts,cum,length}=t.loop;t.d=(t.d+dt*t.speed)%length;
    let i=1;while(i<cum.length-1&&cum[i]<t.d)i++;const f=(t.d-cum[i-1])/(cum[i]-cum[i-1]||1),[ax,az]=pts[i-1],[bx,bz]=pts[i],x=ax+(bx-ax)*f,z=az+(bz-az)*f;
    t.group.position.set(x,t.field.height(x,z),z);t.group.rotation.y=Math.atan2(bx-ax,bz-az);}
}
