import * as THREE from 'three';
import { toWorld, ROUNDABOUTS } from './geo.js';
import { surfaceHeight } from './world.js';

// Traffic lights at the roundabout at the north end of Ağaçlı Yol (world units: 1 = 100 m), where the D400 turns
// east: one signal on each of its four approaches, on the right of the incoming traffic just before the ring,
// facing the cars. Opposite approaches share a phase: green, amber, then red while the other pair runs.
// Centre and approach directions from the OSM roundabout ways (map-roads.json).
const JUNCTIONS=[{...ROUNDABOUTS[0],arms:[
  [28.35876,37.04880],  // south: Ağaçlı Yol (D400 from Akçapınar)
  [28.35902,37.05040],  // north: the road to Gökova
  [28.35990,37.04922],  // east: the D400 turning east
  [28.35760,37.05000],  // north-west: the D400 towards Akyaka
]}];
const PHASE=[0,0,1,1];                    // which pair each arm belongs to
const GREEN=8,AMBER=2,CYCLE=2*(GREEN+AMBER);  // seconds
const DIST=.64,OFF=.13,POLE=.17,K=1.7;     // K: size of the signal head (exaggerated like the map's lamps)            // distance from the centre, from the road's middle line, pole height
const LAMP=[['#ff3b2f','#3a1512'],['#ffb21f','#3a2a10'],['#39e07a','#12301c']];  // red, amber, green: lit / off

function glowTexture(){const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,0,32,32,32);
  r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.3,'rgba(255,255,255,.45)');r.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=r;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);}

export function addTrafficSignals(scene,field){
  const group=new THREE.Group();group.name='Traffic signals';scene.add(group);
  const box=new THREE.BoxGeometry(1,1,1),pole=new THREE.CylinderGeometry(.0045,.0055,1,6),disc=new THREE.CylinderGeometry(1,1,1,10);
  const dark=new THREE.MeshStandardMaterial({color:'#2b3134',roughness:.6}),body=new THREE.MeshStandardMaterial({color:'#15181a',roughness:.5});
  const glowMap=glowTexture(),signals=[],reservations=[];
  for(const j of JUNCTIONS){const c=toWorld(...j.centre);
    // The roundabout drawn round and full-size: an asphalt disc laid over the map's road pieces there (draped on the
    // ground and drawn in front of the roads, so their tangle at the junction disappears), a pale kerb ring and a
    // grass island in the middle. Cars keep to the map's ring roads, which run round inside the asphalt.
    {const ring=(r0,r1,lift,color,order)=>{const N=96,R=Math.max(2,Math.ceil((r1-r0)/.012)),v=[],ix=[];
        // A dense polar mesh (a ring every ~1 m) on the terrain's own triangles, lifted just above the road ribbons
        // (those ride .045-.051 over the ground), so it follows the ground like they do and covers them.
        for(let i=0;i<N;i++){const a=i/N*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);
          for(let k=0;k<=R;k++){const r=Math.max(r0+(r1-r0)*k/R,.001),x=c[0]+ca*r,z=c[1]+sa*r;v.push(x,surfaceHeight(field,x,z)+lift,z);}}
        for(let i=0;i<N;i++){const p=i*(R+1),q=((i+1)%N)*(R+1);for(let k=0;k<R;k++)ix.push(p+k,q+k,p+k+1,p+k+1,q+k,q+k+1);}
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setIndex(ix);g.computeVertexNormals();
        const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color,roughness:1,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-6-order,polygonOffsetUnits:-12-order*2}));
        m.receiveShadow=true;m.renderOrder=6+order;group.add(m);return m;};
      const out=j.lane+.065;
      ring(out,out+.03,.054,'#a8a28c',0);               // verge
      ring(j.island,out,.056,'#5b5e61',1);              // asphalt
      ring(j.island,j.island+.012,.058,'#f2efe6',2);     // painted edge line round the island
      ring(j.island-.016,j.island,.063,'#c9c4b6',3);     // kerb
      ring(0,j.island-.016,.065,'#5f8a45',4);            // lawn
      reservations.push({x:c[0],z:c[1],r:out+.03});}
    j.arms.forEach((arm,k)=>{const a=toWorld(...arm),l=Math.hypot(a[0]-c[0],a[1]-c[1]),ux=(a[0]-c[0])/l,uz=(a[1]-c[1])/l;
      // On the right of the traffic coming in (heading -u), facing it.
      const x=c[0]+ux*DIST+uz*OFF,z=c[1]+uz*DIST-ux*OFF,y=Math.max(.045,surfaceHeight(field,x,z)+.03),face=Math.atan2(ux,uz);
      const g=new THREE.Group();g.position.set(x,y,z);g.rotation.y=face;group.add(g);reservations.push({x,z,r:.06});
      const p=new THREE.Mesh(pole,dark);p.scale.set(1,POLE,1);p.position.y=POLE/2;g.add(p);
      const h=new THREE.Mesh(box,body);h.scale.set(.032*K,.08*K,.024*K);h.position.set(0,POLE+.04*K,0);g.add(h);
      const visor=new THREE.Mesh(box,body);visor.scale.set(.036*K,.004*K,.012*K);
      const lamps=LAMP.map(([on,off],i)=>{const ly=POLE+(.065-i*.025)*K;
        const mat=new THREE.MeshStandardMaterial({color:off,emissive:on,emissiveIntensity:0,roughness:.35});
        const m=new THREE.Mesh(disc,mat);m.scale.set(.0085*K,.004,.0085*K);m.rotation.x=Math.PI/2;m.position.set(0,ly,.0125*K);g.add(m);
        const v=visor.clone();v.position.set(0,ly+.011*K,.018*K);g.add(v);
        const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:glowMap,color:on,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}));
        sp.scale.setScalar(.08);sp.position.set(0,ly,.024*K);sp.renderOrder=8;g.add(sp);
        // At night a soft halo in the lamp's colour, big enough to read from high above the map.
        const halo=new THREE.Sprite(new THREE.SpriteMaterial({map:glowMap,color:on,transparent:true,depthWrite:false,depthTest:false,blending:THREE.AdditiveBlending,fog:false}));
        halo.scale.setScalar(.34);halo.position.set(0,POLE+.04*K,.03);halo.renderOrder=9;halo.visible=false;g.add(halo);
        return {mat,sp,halo,on:new THREE.Color(on),off:new THREE.Color(off)};});
      signals.push({phase:PHASE[k]||0,lamps});});}
  for(const o of group.children)o.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;}});
  let clock=0;
  const update=(dt,night=0)=>{clock=(clock+dt)%CYCLE;
    for(const s of signals){
      // Pair 0 runs first, pair 1 once pair 0 has gone red.
      const t=(clock-s.phase*(GREEN+AMBER)+CYCLE)%CYCLE,lit=t<GREEN?2:t<GREEN+AMBER?1:0;
      s.lamps.forEach((l,i)=>{const on=i===lit;l.mat.color.copy(on?l.on:l.off);l.mat.emissiveIntensity=on?1.6+1.6*night:0;
        l.sp.visible=on;l.sp.material.opacity=.7+.3*night;l.sp.scale.setScalar(.07+.07*night);
        if(l.halo){l.halo.visible=on&&night>.05;l.halo.material.opacity=.55*night;}});}};
  update(0);
  return {reservations,update};
}
