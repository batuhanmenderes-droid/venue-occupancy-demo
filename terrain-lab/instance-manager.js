import * as THREE from 'three';

// Rigid rider and hull parts share one transform per actor. Keep camera-facing
// rigs and transparent lines separate so their orientation and sorting survive.
export function batchActors(world,actors) {
  if(!actors.length)return ()=>{};
  const batches=new Map(), matrix=new THREE.Matrix4();
  const material=new THREE.MeshStandardMaterial({roughness:.75});
  for(const {group} of actors){
    const parts=[];
    for(const child of group.children.slice()){
      if(!child.isMesh)continue;
      child.updateMatrix();
      const key=child.geometry.type;
      let batch=batches.get(key);
      if(!batch){
        const size=actors.length*group.children.filter(o=>o.geometry?.type===key).length;
        batch=new THREE.InstancedMesh(child.geometry,material,size);
        batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        batch.castShadow=batch.receiveShadow=true;
        batch.frustumCulled=false;
        batch.count=0;
        batches.set(key,batch);
        world.add(batch);
      }
      const index=batch.count++;
      batch.setColorAt(index,child.material.color);
      parts.push({batch,color:child.material.color,local:child.matrix});
      group.remove(child);
    }
    group.userData.parts=parts;
  }
  return (count,level)=>{
    for(const batch of batches.values())batch.count=0;
    for(let i=0;i<Math.min(count,actors.length);i++){
      const g=actors[i].group;
      if(!g.visible)continue;
      g.updateMatrix();
      for(const p of g.userData.parts){
        p.batch.setColorAt(p.batch.count,p.color);
        p.batch.setMatrixAt(p.batch.count,matrix.multiplyMatrices(g.matrix,p.local));
        p.batch.count++;
      }
    }
    for(const batch of batches.values()){
      const type=batch.geometry.type;
      batch.visible=batch.count>0&&level<3&&!(level>=1&&type==='SphereGeometry')&&!(level>=2&&type==='BoxGeometry');
      if(batch.visible)batch.instanceMatrix.needsUpdate=batch.instanceColor.needsUpdate=true;
    }
  };
}
