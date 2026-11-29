import * as THREE from 'three';
import { WIDTH, DEPTH } from './geo.js';

// Experimental atlas: a north-up artwork is registered to the same Mercator
// UVs and real heightfield as the live map. No road/forest meshes are needed.
function atlasGeometry(field, col=0, row=0, subdivisions=1) {
  const nx=Math.ceil(field.nx/subdivisions),nz=Math.ceil(field.nz/subdivisions);
  const geometry = new THREE.PlaneGeometry(WIDTH/subdivisions, DEPTH/subdivisions, nx, nz);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position, uv = geometry.attributes.uv;
  for (let j=0;j<=nz;j++) for (let i=0;i<=nx;i++) {
    const k=j*(nx+1)+i,u=(col+i/nx)/subdivisions,v=(row+j/nz)/subdivisions;
    const x=(u-.5)*WIDTH,z=(v-.5)*DEPTH;
    positions.setXYZ(k,x,Math.max(.02,field.height(x,z)),z);
    uv.setXY(k,u,1-v);
  }
  positions.needsUpdate=true; uv.needsUpdate=true; geometry.computeBoundingSphere();
  return geometry;
}
function loadAtlasTexture(path,anisotropy,onLoad,onError) {
  const texture = new THREE.TextureLoader().load(new URL(path,import.meta.url).href,onLoad,undefined,onError);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=anisotropy;
  return texture;
}
export function addAtlasTerrain(group, field, wake=()=>{}) {
  const quality=new URLSearchParams(location.search).get('atlasQuality')||'ultra';
  const low=quality==='low';
  if(quality==='ultra')return addUltraAtlas(group,field,wake);
  const geometry=atlasGeometry(field);
  const texture=loadAtlasTexture(low?'./atlas-texture.jpg':'./atlas-texture-hd.jpg',low?4:8,wake);
  const material=new THREE.MeshBasicMaterial({map:texture,toneMapped:false,fog:false});
  const mesh=new THREE.Mesh(geometry,material);mesh.name='Experimental illustrated atlas';group.add(mesh);
  return mesh;
}

// 4136×5042 artwork is split into 16 independent textures. Only the patches
// touching the camera frustum upload their high-resolution artwork; patches
// outside the viewport fall back to the original overview after a short grace
// period. This avoids a single 5K texture and its ~111 MB fully-mipped GPU cost.
function addUltraAtlas(group,field,wake){
  const fallback=loadAtlasTexture('./atlas-texture.jpg',4,wake),tiles=[];let alive=true;
  for(let row=0;row<4;row++)for(let col=0;col<4;col++){
    const geometry=atlasGeometry(field,col,row,4),material=new THREE.MeshBasicMaterial({map:fallback,toneMapped:false,fog:false});
    const mesh=new THREE.Mesh(geometry,material),tile={mesh,material,lastSeen:0,texture:null,loading:false,retryAt:0};
    mesh.name=`Ultra atlas ${row}/${col}`;group.add(mesh);tiles.push(tile);
    // The renderer invokes this only for draw-visible tiles; no manual camera
    // tests, per-frame material allocations or whole-map high-res upload.
    mesh.onBeforeRender=()=>{
      const now=performance.now();tile.lastSeen=now;
      if(!alive||tile.texture||tile.loading||now<tile.retryAt)return;
      tile.loading=true;
      const texture=loadAtlasTexture(`./atlas-ultra/r${row}c${col}.jpg`,8,tex=>{
        tile.loading=false;
        if(!alive){tex.dispose();return;}
        if(performance.now()-tile.lastSeen>6000){tex.dispose();return;}
        tex.repeat.set(4,4);tex.offset.set(-col,row-3);tex.updateMatrix();
        tile.texture=tex;material.map=tex;wake();
      },()=>{tile.loading=false;tile.retryAt=performance.now()+10000;texture.dispose();});
    };
  }
  let lastCheck=0;
  group.userData.updateAtlas=now=>{
    if(now-lastCheck<1000)return;lastCheck=now;
    for(const tile of tiles)if(tile.texture&&now-tile.lastSeen>6000){
      tile.material.map=fallback;tile.texture.dispose();tile.texture=null;
    }
  };
  group.userData.disposeAtlas=()=>{alive=false;fallback.dispose();};
  return tiles[0].mesh;
}
