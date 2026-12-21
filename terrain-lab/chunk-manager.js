import * as THREE from 'three';

// One world unit is 100 m. Cells hold indices, never independent draw calls.
// Orthographic projection gives the same pixel size at every camera depth.
export function lodLevel(previous,pixels,quality) {
  if(quality==='Ultra')return 0;
  const x=pixels*({High:1.5,Medium:1,Low:.65}[quality]||1);
  const limits=[14,5,.65];
  let next=previous;
  while(next<3 && x<limits[next]*.88)next++;
  while(next>0 && x>limits[next-1]*1.12)next--;
  return next;
}

export class ChunkManager {
  cells=new Map();
  batches=[];
  projection=new THREE.Matrix4();
  last=new THREE.Matrix4();
  clipped=new THREE.Matrix4();
  frustum=new THREE.Frustum();
  count=0;
  dirty=true;
  constructor(world,houses,size){
    this.size=size;
    world.traverse(o=>{if(o.userData.scatter)this.index(o,o.userData.scatter);});
    // Studio picking uses the original instance IDs.
    houses?.traverse(o=>{if(o.isInstancedMesh&&o.count)this.index(o,o.geometry.attributes.aWind?'trees':'houses');});
  }
  index(mesh,kind){
    const g=mesh.geometry, attrs=[mesh.instanceMatrix,mesh.instanceColor,g.attributes.aWind].filter(Boolean);
    const batch={mesh,kind,original:g,variants:[g],attrs,parts:new Map(),level:0,dirty:true};
    this.batches.push(batch);
    const a=mesh.instanceMatrix.array;
    for(let i=0;i<mesh.count;i++){
      const x=a[i*16+12],y=a[i*16+13],z=a[i*16+14];
      const key=Math.floor(x/this.size)*65536+Math.floor(z/this.size);
      let cell=this.cells.get(key);
      if(!cell){
        cell={bounds:new THREE.Box3(),batches:new Set(),visible:false};
        this.cells.set(key,cell);
      }
      cell.bounds.expandByPoint({x,y,z});
      let part=batch.parts.get(cell);
      if(!part){part=[];batch.parts.set(cell,part);cell.batches.add(batch);}
      part.push(i);
    }
  }
  update(camera,options,height){
    this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(!this.dirty&&this.last.equals(this.projection))return;
    this.last.copy(this.projection);
    const clipped=this.clipped.copy(this.projection);
    if(options.distance<100){
      const e=clipped.elements;
      for(let i=0;i<16;i+=4){e[i]*=100/options.distance;e[i+1]*=100/options.distance;}
    }
    this.frustum.setFromProjectionMatrix(clipped);
    this.count=0;
    for(const cell of this.cells.values()){
      // Reserve wind displacement and offscreen shadow casters. No allocations on pan.
      if(!cell.ready){cell.bounds.expandByScalar(4);cell.ready=true;}
      const on=!options.chunks||!options.culling||this.frustum.intersectsBox(cell.bounds);
      if(on)this.count++;
      if(on!==cell.visible){cell.visible=on;for(const batch of cell.batches)batch.dirty=true;}
    }
    const px=height*camera.zoom/(camera.top-camera.bottom);
    for(const batch of this.batches){
      const {kind,mesh,original,variants}=batch;
      const level=lodLevel(batch.level,px*({trees:.9,houses:.42,grass:.18,reeds:.45,bushes:.25}[kind]),options.lod);
      if(!batch.dirty&&!this.dirty&&batch.level===level)continue;
      batch.level=level;batch.dirty=false;
      const detail=Math.min(2,level);
      const type=original.type;
      if(!variants[detail]&&kind==='houses'&&original.userData.parts){
        const indices=[];
        for(const {area,start,count} of original.userData.parts){
          if(area<(detail===1?.011:.048))continue;
          for(let i=start;i<start+count;i++)indices.push(i);
        }
        if(indices.length){
          const geo=original.clone();
          geo.setIndex(indices);
          variants[detail]=geo;
        }
      }
      if(!variants[detail]&&type==='ConeGeometry'){
        const geo=new THREE.ConeGeometry(1,1,detail===1?5:3);
        if(original.attributes.aWind)geo.setAttribute('aWind',original.attributes.aWind);
        variants[detail]=geo;
      }
      mesh.geometry=variants[detail]||original;
      if(kind==='grass'||kind==='reeds'&&original.type==='BufferGeometry'){
        const step=kind==='grass'?3:6;
        original.setDrawRange(0,step*Math.ceil(original.attributes.position.count/step*[1,.67,.34][detail]));
      }
      const density=(options[kind]??100)/100;
      const material=mesh.material;
      if(material.color){
        material.userData.lodColor??=material.color.clone();
        if(options.visualize)material.color.setHex([0x65ff90,0xffdd44,0xff6666,0xbb88ff][level]);
        else material.color.copy(material.userData.lodColor);
      }
      const hidden=kind==="houses"&&options.showBuildings===false||kind==="grass"&&!options.showGrass||kind==="trees"&&!options.showForests||level===3&&kind!=='houses'||kind==='houses'&&mesh.material.userData.nightWindows&&level>=2&&!options.night;
      let n=0;
      if(!hidden)for(const [cell,indices] of batch.parts){
        if(!cell.visible)continue;
        // Allocate the source snapshot only on first use.
        batch.source??=batch.attrs.map(a=>a.array.slice());
        for(const i of indices){
          if(kind==='grass'&&i>=options.grassLimit)continue;
          if(density<1){
            const m=batch.source[0],x=m[i*16+12],z=m[i*16+14];
            const hash=Math.sin(x*12.9898+z*78.233)*43758.5453;
            if(hash-Math.floor(hash)>=density)continue;
          }
          for(let j=0;j<batch.attrs.length;j++){
            const {array,itemSize}=batch.attrs[j],source=batch.source[j];
            for(let k=0;k<itemSize;k++)array[n*itemSize+k]=source[i*itemSize+k];
          }
          n++;
        }
      }
      mesh.count=n;mesh.visible=n>0;
      // Cell bounds already cover motion and shadow overhang.
      mesh.frustumCulled=false;
      for(const a of batch.attrs)if(n){a.clearUpdateRanges();a.addUpdateRange(0,n*a.itemSize);a.needsUpdate=true;}
    }
    this.dirty=false;
  }
  dispose(){
    for(const b of this.batches){
      b.mesh.geometry=b.original;
      for(const g of b.variants.slice(1))g?.dispose();
    }
  }
}
