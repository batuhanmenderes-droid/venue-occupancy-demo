// Accumulate elapsed simulation time, preserve fractional cadence across vsyncs.
export class AnimationScheduler {
  slots=Object.create(null);
  step(key,dt,hz){
    if(!hz)return dt;
    const s=this.slots[key]??={phase:1/hz,elapsed:0};
    s.phase+=dt;s.elapsed+=dt;
    if(s.phase+.00025<1/hz)return -1;
    s.phase=Math.max(0,s.phase-1/hz);
    if(s.phase>1/hz)s.phase%=1/hz;
    const elapsed=s.elapsed;s.elapsed=0;
    return elapsed;
  }
}

// World changes can preserve global wind materials, textures and house assets.
function resources(root,set){
  root?.traverse(o=>{
    if(o.isInstancedMesh)set.add(o);
    if(o.geometry)set.add(o.geometry);
    if(o.customDepthMaterial)set.add(o.customDepthMaterial);
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      if(!m||set.has(m))continue;
      set.add(m);
      for(const t of [...Object.values(m),...Object.values(m.userData||{})])if(t?.isTexture)set.add(t);
      for(const u of Object.values(m.uniforms||{}))if(u.value?.isTexture)set.add(u.value);
    }
  });
  return set;
}
export function releaseWorld(root,scene){
  root.removeFromParent();
  const keep=resources(scene,new Set()),old=resources(root,new Set());
  for(const r of old)if(!keep.has(r))r.dispose();
  return old;
}
