import * as THREE from 'three';
import { randomSeed } from './geo.js';

// Street lamps (world units: 1 = 100 m). A post at the roadside with a short arm and a lamp head over the road.
// They stand thickest where side streets are dense (the villages) and far apart along the main roads; a lone
// country lane gets few or none. Every spot gets a random rank, so the count slider simply shows the first N and
// thinning stays even over the whole map. At night the heads glow and throw a warm pool of light on the ground.
const SIDE=/^(residential|living_street|unclassified|service|tertiary|tertiary_link|pedestrian)$/;
const MAIN=/^(trunk|trunk_link|primary|primary_link|secondary|secondary_link|motorway)$/;
const CELL=.5,HEIGHT=.2,ARM=.05,POOL=.3,CAP=4000;
const smooth=(a,b,v)=>{const x=Math.max(0,Math.min(1,(v-a)/(b-a)));return x*x*(3-2*x);};

function lampSpots(field,roads,houses){
  const random=randomSeed(52817);
  // Side-street length per 50 m cell, smoothed over the neighbouring cells: how "village" a place is.
  const length=new Map(),key=(x,z)=>`${Math.floor(x/CELL)},${Math.floor(z/CELL)}`;
  for(const road of roads){if(!SIDE.test(road.kind))continue;for(let i=1;i<road.points.length;i++){const [ax,az]=road.points[i-1],[bx,bz]=road.points[i],l=Math.hypot(bx-ax,bz-az);if(l>12)continue;const k=key((ax+bx)/2,(az+bz)/2);length.set(k,(length.get(k)||0)+l);}}
  const density=(x,z)=>{const i=Math.floor(x/CELL),j=Math.floor(z/CELL);let sum=0,w=0;for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){const f=dx||dz?.5:1;sum+=(length.get(`${i+dx},${j+dz}`)||0)*f;w+=f;}return sum/w;};
  const houseCells=new Map();for(const h of houses){const k=key(h.x,h.z);if(!houseCells.has(k))houseCells.set(k,[]);houseCells.get(k).push(h);}
  const onHouse=(x,z)=>{const i=Math.floor(x/CELL),j=Math.floor(z/CELL);for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)for(const h of houseCells.get(`${i+dx},${j+dz}`)||[])if(Math.hypot(h.x-x,h.z-z)<h.s*.55+.02)return true;return false;};
  const taken=new Map(),near=(x,z,r)=>{const i=Math.floor(x/CELL),j=Math.floor(z/CELL);for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)for(const p of taken.get(`${i+dx},${j+dz}`)||[])if(Math.hypot(p.x-x,p.z-z)<r)return true;return false;};
  const spots=[];
  for(const road of roads){const main=MAIN.test(road.kind);if(!main&&!SIDE.test(road.kind))continue;
    const off=(main?.105:.052)+.025;let side=random()<.5?1:-1,carry=random();
    for(let i=1;i<road.points.length;i++){const [ax,az]=road.points[i-1],[bx,bz]=road.points[i],l=Math.hypot(bx-ax,bz-az);if(!l||l>12)continue;
      const ux=(bx-ax)/l,uz=(bz-az)/l;
      for(let t=carry;t<l;){const x=ax+ux*t,z=az+uz*t,d=smooth(.15,1.1,density(x,z));
        // Spacing: ~18 m in a dense village lane, ~50 m in a thin one; 130–260 m along a main road (a divided road counts as one).
        const step=main?2.6-1.3*d:.5-.32*d;
        if(main||random()<.12+.88*d){const px=x-uz*off*side,pz=z+ux*off*side;
          if(!field.isWater(px,pz)&&!field.isWater(x,z)&&!onHouse(px,pz)&&!near(px,pz,main?.9:.12)){
            const spot={x:px,z:pz,y:Math.max(.014,field.height(px,pz)),angle:Math.atan2(uz*side,-ux*side),rank:random()};
            spots.push(spot);const k=key(px,pz);if(!taken.has(k))taken.set(k,[]);taken.get(k).push(spot);side=-side;}}
        t+=step*(.85+random()*.3);carry=t-l;}
    }
  }
  return spots.sort((a,b)=>a.rank-b.rank).slice(0,CAP);
}

function glowTexture(){const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,0,32,32,32);
  r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.25,'rgba(255,255,255,.55)');r.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=r;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);}

export function addStreetLights(scene,field,roads,houses){
  const spots=lampSpots(field,roads,houses),n=spots.length;
  const none={max:0,reservations:[],setCount(){},setIntensity(){},update(){}};if(!n)return none;
  const post=new THREE.InstancedMesh(new THREE.CylinderGeometry(.0045,.006,1,6),new THREE.MeshStandardMaterial({color:'#3d4245',roughness:.7}),n);
  const arm=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),post.material,n);
  const headMaterial=new THREE.MeshStandardMaterial({color:'#e9e2cc',emissive:'#ffc66e',emissiveIntensity:0,roughness:.5});
  const head=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),headMaterial,n);
  // Warm light pool on the ground under each head: a flat additive disc just above the terrain.
  const poolMaterial=new THREE.ShaderMaterial({uniforms:{strength:{value:0},tint:{value:new THREE.Color('#ffb85c')}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-8,polygonOffsetUnits:-12,
    vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float strength;uniform vec3 tint;varying vec2 vUv;void main(){float d=length(vUv-.5)*2.;float a=pow(max(0.,1.-d),2.2)*strength;if(a<.004)discard;gl_FragColor=vec4(tint*a,a);}`});
  const poolGeo=new THREE.PlaneGeometry(1,1);poolGeo.rotateX(-Math.PI/2);
  const pool=new THREE.InstancedMesh(poolGeo,poolMaterial,n);pool.renderOrder=7;
  // Halo around each lamp head: points sized in world units, so they keep their size relative to the map at any zoom.
  const glowPositions=new Float32Array(n*3);
  const glowMaterial=new THREE.ShaderMaterial({uniforms:{strength:{value:0},size:{value:.13},viewport:{value:800},map:{value:glowTexture()},tint:{value:new THREE.Color('#ffd28a')}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`uniform float size,viewport;void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(size*projectionMatrix[1][1]*viewport*.5/gl_Position.w,1.,96.);}`,
    fragmentShader:`uniform float strength;uniform vec3 tint;uniform sampler2D map;void main(){float a=texture2D(map,gl_PointCoord).r*strength;if(a<.004)discard;gl_FragColor=vec4(tint*a,a);}`});
  const d=new THREE.Object3D();
  spots.forEach((s,i)=>{const top=s.y+HEIGHT,dx=Math.sin(s.angle),dz=Math.cos(s.angle);
    d.position.set(s.x,s.y+HEIGHT/2,s.z);d.rotation.set(0,0,0);d.scale.set(1,HEIGHT,1);d.updateMatrix();post.setMatrixAt(i,d.matrix);
    d.position.set(s.x+dx*ARM/2,top,s.z+dz*ARM/2);d.rotation.set(0,s.angle,0);d.scale.set(.006,.006,ARM);d.updateMatrix();arm.setMatrixAt(i,d.matrix);
    const hx=s.x+dx*ARM,hz=s.z+dz*ARM;
    d.position.set(hx,top-.006,hz);d.scale.set(.02,.009,.03);d.updateMatrix();head.setMatrixAt(i,d.matrix);
    d.position.set(hx,Math.max(.014,field.height(hx,hz))+.004,hz);d.rotation.set(0,0,0);d.scale.set(POOL,1,POOL);d.updateMatrix();pool.setMatrixAt(i,d.matrix);
    glowPositions.set([hx,top-.012,hz],i*3);});
  for(const m of [post,arm,head,pool]){m.instanceMatrix.needsUpdate=true;m.frustumCulled=false;}
  post.castShadow=arm.castShadow=head.castShadow=true;post.name='Street lamp posts';arm.name='Street lamp arms';head.name='Street lamp heads';pool.name='Street lamp light pools';
  const glowGeo=new THREE.BufferGeometry();glowGeo.setAttribute('position',new THREE.BufferAttribute(glowPositions,3));
  const glow=new THREE.Points(glowGeo,glowMaterial);glow.frustumCulled=false;glow.renderOrder=8;glow.name='Street lamp glow';
  scene.add(post,arm,head,pool,glow);
  let count=n,intensity=1,night=0;
  const apply=()=>{for(const m of [post,arm,head,pool])m.count=count;glowGeo.setDrawRange(0,count);const on=night*intensity;
    headMaterial.emissiveIntensity=on*2.2;poolMaterial.uniforms.strength.value=on*.85;glowMaterial.uniforms.strength.value=on;pool.visible=glow.visible=on>.005&&count>0;};
  apply();
  return {max:n,reservations:spots.map(s=>({x:s.x,z:s.z,r:.05})),
    setCount(v){count=Math.max(0,Math.min(n,Math.round(v)));apply();},
    setIntensity(v){intensity=Math.max(0,v/100);apply();},
    update(nightMix,viewportHeight){if(Math.abs(nightMix-night)>.002){night=nightMix;apply();}glowMaterial.uniforms.viewport.value=viewportHeight;}};
}
