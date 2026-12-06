import * as THREE from 'three';
import { toWorld, randomSeed } from './geo.js';

const shrubGeo=new THREE.IcosahedronGeometry(1,0),box=new THREE.BoxGeometry(1,1,1),stoneGeo=new THREE.CylinderGeometry(1,1,1,7,1),postGeo=new THREE.CylinderGeometry(1,1,1,6,1);
const wood=['#8b6349','#ae8960','#bd9b72','#a67a53'],stones=['#c5c1ac','#adab9c','#d2c8ae','#b7b4a3'];
const pick=(r,a)=>a[Math.floor(r()*a.length)];
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const along=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];

function batch(scene,geometry,items,name){if(!items.length)return;const material=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true}),mesh=new THREE.InstancedMesh(geometry,material,items.length),d=new THREE.Object3D(),c=new THREE.Color();
  items.forEach((p,i)=>{d.position.set(p.x,p.y,p.z);d.rotation.set(p.rx||0,p.r||0,p.rz||0,p.rx?"YXZ":"XYZ");d.scale.set(p.sx,p.sy,p.sz);d.updateMatrix();mesh.setMatrixAt(i,d.matrix);mesh.setColorAt(i,c.set(p.c));});mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;mesh.castShadow=mesh.receiveShadow=true;mesh.name=name;scene.add(mesh);}
const item=(x,y,z,sx,sy,sz,c,r=0)=>({x,y,z,sx,sy,sz,c,r});
function localPoint(h,x,z){return[h.x+(x*Math.cos(h.r)+z*Math.sin(h.r))*h.s,h.z+(-x*Math.sin(h.r)+z*Math.cos(h.r))*h.s];}
function beam(out,a,b,y,width,height,color){const length=distance(a,b);if(length>.001)out.push(item((a[0]+b[0])/2,y,(a[1]+b[1])/2,width,height,length,color,Math.atan2(b[0]-a[0],b[1]-a[1])));}

// Every place a road runs into water gets a bridge: a wet stretch between two dry banks along the same road,
// and a road that ends at a bank where another road picks up across the water (as in Akçapınar).
const MAJOR=/trunk|primary|secondary|motorway/;
function bridgeCrossings(field,roads,roadMask){
  const crossings=[],wet=p=>field.isWater(...p),STEP=.025;
  const add=(a,b,major)=>{const length=distance(a,b),center=along(a,b,.5);if(length<.03||length>1.4)return;
    if(crossings.some(c=>distance(c.center,center)<.25+Math.min(length,c.length)*.5))return;
    // Only a real crossing: water on both sides of the road across its middle (a stream or the river), not a
    // road that runs along the shore and clips the sea or a lagoon edge.
    const ux=(b[0]-a[0])/length,uz=(b[1]-a[1])/length;for(const d of [.12,.25])for(const s of [-1,1])if(!wet([center[0]-uz*d*s,center[1]+ux*d*s]))return;
    // ...and across it, not along it: the water must reach further sideways than along the road (≥ 45° to the
    // flow), so a road running beside the river is not turned into a row of long slanted bridges.
    let side=0;for(const s of [-1,1])for(let d=STEP;d<3&&wet([center[0]-uz*d*s,center[1]+ux*d*s]);d+=STEP)side+=STEP;if(side<length)return;crossings.push({a,b,center,length,major});};
  for(const road of roads){const major=MAJOR.test(road.kind),pts=road.points;if(pts.length<2)continue;
    // Walk the road in small steps: a wet run between two dry samples is a crossing.
    let lastDry=null,inWater=false;
    for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],len=distance(a,b);if(len>12){lastDry=null;inWater=false;continue;}
      const n=Math.max(1,Math.ceil(len/STEP));for(let j=i===1?0:1;j<=n;j++){const p=along(a,b,j/n);
        if(wet(p)){inWater=true;continue;}
        if(inWater&&lastDry)add(lastDry,p,major);inWater=false;lastDry=p;}}
    // A road end at (or just short of) the water: look straight ahead for the far bank with a road on it.
    for(const [end,prev] of [[pts.at(-1),pts.at(-2)],[pts[0],pts[1]]]){
      const dx=end[0]-prev[0],dz=end[1]-prev[1],l=Math.hypot(dx,dz);if(!l)continue;const ux=dx/l,uz=dz/l;
      let bank=end,sawWater=false;for(let d=STEP;d<.25&&!wet(bank);d+=STEP)bank=[end[0]+ux*d,end[1]+uz*d];if(!wet(bank))continue;
      bank=[bank[0]-ux*STEP,bank[1]-uz*STEP];
      for(let d=STEP;d<2.4;d+=STEP){const p=[bank[0]+ux*d,bank[1]+uz*d];if(wet(p)){sawWater=true;continue;}
        if(sawWater){let road=false;for(let e=0;e<.3&&!road;e+=STEP)road=roadMask(p[0]+ux*e,p[1]+uz*e);if(road)add(bank,p,major);}break;}
    }
  }
  return crossings;
}


// Parking lots (world units: 1 = 100 m). The open ground east of the strip between Yaşar Aydaş and Koyuncu Sokak,
// up and left of Vira Vira, where three houses stood: an asphalt pad with painted bays and parked cars.
// A side street crosses the strip, so the lot is two pads (segs: stretches along the axis, from a minus `extend`).
const PARKING_LOTS=[{a:[-8.9667,-21.7055],b:[-9.5437,-22.5539],extend:.1,half:.33,segs:[{t:[0,.32]},{t:[.48,1.27],wMin:-.6,rows:[-.19,.19,-.46]}]}];
const CAR_COLORS=['#e7c279','#e2e4dc','#c75b43','#538b9d','#a2b65c','#aab1be','#df9560','#3f4a52','#f1f0ea'];
function addParking(scene,field,local,reservations){
  const random=randomSeed(61027),pad=[],lines=[],bodies=[],roofs=[],glass=[],tires=[];
  const yAt=p=>Math.max(.014,field.height(...p));
  for(const lot of PARKING_LOTS){
    const len0=distance(lot.a,lot.b),ux=(lot.b[0]-lot.a[0])/len0,uz=(lot.b[1]-lot.a[1])/len0,nx=-uz,nz=ux,angle=Math.atan2(ux,uz);
    const start=[lot.a[0]-ux*lot.extend,lot.a[1]-uz*lot.extend];
    const at=(t,w)=>[start[0]+ux*t+nx*w,start[1]+uz*t+nz*w];
    const ok=p=>!field.isWater(...p)&&!local.roadMask(...p);
    // Pad: small tiles that follow the ground.
    const T=.08;for(const seg of lot.segs){const [s0,s1]=seg.t;for(let t=s0+T/2;t<s1;t+=T)for(let w=(seg.wMin??-lot.half)+T/2;w<lot.half;w+=T){const p=at(t,w);if(!ok(p))continue;pad.push(item(p[0],yAt(p)+.004,p[1],T*1.02,.012,T*1.02,(Math.floor(t/T)+Math.floor(w/T))%2?'#6a6964':'#666560',angle));}}
    // Two rows of bays facing a central aisle; cars sit across the lot's long axis.
    const BAY=.18;
    for(const seg of lot.segs)for(const row of seg.rows||[-.19,.19]){const [s0,s1]=seg.t;const side=Math.sign(row),n=Math.max(1,Math.floor((s1-s0)/BAY)),pad0=s0+(s1-s0-n*BAY)/2+BAY/2;
      for(let k=0,t=pad0;k<n;k++,t+=BAY){
        // bay dividers
        for(const e of [t-BAY/2,t+BAY/2]){const q=at(e,row);if(ok(q))lines.push(item(q[0],yAt(q)+.012,q[1],.008,.004,.26,'#ecebe4',angle+Math.PI/2));}
        const c=at(t,row);if(!ok(c)||random()<.15)continue;
        const y=yAt(c)+.01,r=angle+Math.PI/2+(side>0?Math.PI:0)+(random()-.5)*.08,col=pick(random,CAR_COLORS),sz=.9+random()*.15;
        const part=(lx,ly,lz,sx,sy,szz,colr,out)=>{const cs=Math.cos(r),sn=Math.sin(r);out.push(item(c[0]+lz*sn*sz+lx*cs*sz,y+ly*sz,c[1]+lz*cs*sz-lx*sn*sz,sx*sz,sy*sz,szz*sz,colr,r));};
        part(0,.038,.072,.146,.055,.057,'#23312c',tires);part(0,.038,-.081,.146,.055,.057,'#23312c',tires);
        part(0,.071,0,.144,.072,.302,col,bodies);part(0,.132,-.016,.117,.061,.153,'#385369',glass);part(0,.155,-.025,.114,.018,.114,col,roofs);
      }}
    // Keep trees and bushes off the lot.
    for(const {t:[s0,s1],wMin} of lot.segs)for(let t=s0;t<=s1;t+=.12)for(const w of wMin?[0,wMin+.2]:[0])reservations.push({x:at(t,w)[0],z:at(t,w)[1],r:lot.half+.02});
  }
  batch(scene,box,pad,'Parking lot asphalt');batch(scene,box,lines,'Parking bay lines');batch(scene,box,[...bodies,...roofs],'Parked cars');batch(scene,box,glass,'Parked car glass');batch(scene,box,tires,'Parked car tyres');
}

export function addVillageDetails(scene,field,local,houses){
  const random=randomSeed(87231),boards=[],posts=[],pavers=[],rounds=[],roofPieces=[],reservations=[];
  const dry=(p)=>!field.isWater(...p),clear=(p)=>dry(p)&&!local.roadMask(...p)&&field.slope(...p)<.35;
  // Houses in 2-unit cells, so the checks stay fast with hundreds of houses.
  const cells=new Map(),cellOf=(x,z)=>`${Math.floor(x/2)},${Math.floor(z/2)}`;for(const h of houses){const k=cellOf(h.x,h.z);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(h);}
  const houseNear=(p,h,margin=.26)=>{const ix=Math.floor(p[0]/2),iz=Math.floor(p[1]/2);for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)for(const other of cells.get(`${ix+dx},${iz+dz}`)||[])if(other!==h&&Math.hypot(other.x-p[0],other.z-p[1])<other.s*.52+margin)return true;return false;};
  const yAt=p=>Math.max(.014,field.height(...p));
  function cobble(p,s=.07){if(!dry(p))return;const y=yAt(p);pavers.push(item(p[0],y+.039,p[1],s,.038,s*(.7+random()*.35),pick(random,stones),random()*6.28));}
  // Low garden shrubs (no fences or stone paths any more): small clumps scattered along part of some yards' edges,
  // never on a road, in the water or against another house.
  const shrubs=[],SHRUB=['#6f8f45','#7d9a4c','#65843f','#86a052','#5f7d3d','#8aa35a'];
  for(const h of houses){
    if(random()>.7||h.fence===false)continue;
    const corners=[localPoint(h,-.78,-.76),localPoint(h,.78,-.76),localPoint(h,.78,.82),localPoint(h,-.78,.82)];
    for(let i=0;i<4;i++){
      if(random()<.35)continue;  // some sides stay open
      const a=corners[i],b=corners[(i+1)%4],n=Math.max(2,Math.ceil(distance(a,b)/.075));
      for(let j=0;j<=n;j++){
        if(random()<.4||(i===2&&Math.abs(j/n-.5)<.2))continue;
        const p=along(a,b,j/n),q=[p[0]+(random()-.5)*.04,p[1]+(random()-.5)*.04];if(!clear(q)||houseNear(q,h,.06)||houseNear(q,null,-.06))continue;
        const sz=.032+random()*.03;shrubs.push({x:q[0],y:yAt(q)+sz*.45,z:q[1],sx:sz,sy:sz*(.7+random()*.3),sz:sz*(.85+random()*.3),r:random()*6.28,c:pick(random,SHRUB)});
      }
    }
  }
  // Bridges: a stone deck with parapets and piers on the main roads, a timber one with rails on the small roads.
  // The deck runs from road surface to road surface past both banks, with a gentle arch over the water.
  const concrete=[];
  const CROSS=bridgeCrossings(field,local.roads,local.roadMask);
  for(const cross of CROSS){
    const dx=cross.b[0]-cross.a[0],dz=cross.b[1]-cross.a[1],len=Math.hypot(dx,dz),ux=dx/len,uz=dz/len,nx=-uz,nz=ux,angle=Math.atan2(dx,dz);
    const over=.07,start=[cross.a[0]-ux*over,cross.a[1]-uz*over],end=[cross.b[0]+ux*over,cross.b[1]+uz*over],length=distance(start,end);
    const major=cross.major,width=major?.26:.15,n=Math.max(4,Math.ceil(length/(major?.08:.05)));
    const ya=yAt(start)+.05,yb=yAt(end)+.05,rise=Math.min(major?.05:.08,length*.12),deck=t=>Math.max(.07,ya+(yb-ya)*t)+rise*Math.sin(Math.PI*t);
    reservations.push({x:cross.center[0],z:cross.center[1],r:length*.5+.15});
    const out=major?concrete:boards,thick=major?.05:.035;
    for(let i=0;i<n;i++){const t0=i/n,t1=(i+1)/n,p=along(start,end,(t0+t1)/2),q0=along(start,end,t0),q1=along(start,end,t1),y0=deck(t0),y1=deck(t1),y=(y0+y1)/2;
      // Each deck piece tilts to follow the arch.
      const piece=item(p[0],y-thick/2,p[1],width,thick,length/n*1.02,major?'#bdb6a5':pick(random,wood),angle);piece.rx=-Math.atan2(y1-y0,length/n);piece.r=angle;out.push(piece);
      for(const sign of [-1,1]){const r0=[q0[0]+nx*width*.46*sign,q0[1]+nz*width*.46*sign],r1=[q1[0]+nx*width*.46*sign,q1[1]+nz*width*.46*sign];
        if(major){const wall=item((r0[0]+r1[0])/2,y+.025,(r0[1]+r1[1])/2,.025,.05,length/n*1.02,'#cfc8b6',angle);wall.rx=piece.rx;concrete.push(wall);}
        else{beam(boards,r0,r1,y+.06,.014,.016,'#a8825d');if(i%2===0)posts.push(item(r0[0],y+.03,r0[1],.012,.065,.012,'#755644'));}}
    }
    if(!major)for(const sign of [-1,1]){const q=along(start,end,1);const r=[q[0]+nx*width*.46*sign,q[1]+nz*width*.46*sign];posts.push(item(r[0],deck(1)+.03,r[1],.012,.065,.012,'#755644'));}
    // Piers in the water every ~40 m on longer spans.
    const piers=Math.floor(length/.4);for(let k=1;k<=piers;k++){const t=k/(piers+1),p=along(start,end,t),top=deck(t)-thick;if(!field.isWater(...p))continue;
      for(const sign of major?[-1,1]:[-1,1]){const q=[p[0]+nx*width*.3*sign,p[1]+nz*width*.3*sign],h=top+.12;(major?concrete:posts).push(item(q[0],top-h/2,q[1],major?.05:.022,h,major?.05:.022,major?'#a9a395':'#6b4f3d'));}}
  }
  addParking(scene,field,local,reservations);
  batch(scene,box,concrete,'Stone road bridges');
  // (No village wells any more.)
  batch(scene,box,boards,'Timber bridges');batch(scene,shrubGeo,shrubs,'Garden shrubs');batch(scene,postGeo,posts,'Village timber posts');batch(scene,stoneGeo,pavers,'Village hand-laid paving');batch(scene,stoneGeo,rounds,'Village wells and barrels');batch(scene,box,roofPieces,'Well roof');
  return reservations;
}

export function addChimneySmoke(scene,houses){
  const random=randomSeed(833),positions=[],phases=[],sizes=[];
  for(const h of houses){if(random()>.26||h.chimney===null)continue;const [x,z]=h.chimney?localPoint(h,h.chimney[0],h.chimney[2]):localPoint(h,.26,-.17),top=h.y+h.s*(h.chimney?h.chimney[1]:.94);for(let i=0;i<5;i++){positions.push(x,top,z);phases.push((i+random()*.6)/5);sizes.push(.75+random()*.65);}}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('phase',new THREE.Float32BufferAttribute(phases,1));geometry.setAttribute('puffSize',new THREE.Float32BufferAttribute(sizes,1));
  const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{time:{value:0},pixelRatio:{value:1},zoom:{value:1},tint:{value:new THREE.Color('#f6eed9')},opacity:{value:1}},vertexShader:`attribute float phase,puffSize;uniform float time,pixelRatio,zoom,opacity;varying float alpha;void main(){float age=fract(phase+time*.25);vec3 p=position;p.x+=age*.49+sin(age*7.+phase*17.)*.045;p.z+=age*.18;p.y+=age*.84;alpha=sin(age*3.14159)*.26*opacity;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);gl_PointSize=clamp((3.5+age*13.)*puffSize*pixelRatio*sqrt(zoom),2.,35.);}`,fragmentShader:`uniform vec3 tint;varying float alpha;void main(){float d=length(gl_PointCoord-.5);float a=(1.-smoothstep(.02,.5,d))*alpha;if(a<.006)discard;gl_FragColor=vec4(tint,a);}`});
  const smoke=new THREE.Points(geometry,material);smoke.name='Animated chimney smoke';scene.add(smoke);return smoke;
}
