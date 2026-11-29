import * as THREE from 'three';
import { WIDTH, DEPTH } from './geo.js';

// Experimental atlas: a north-up artwork is registered to the same Mercator
// UVs and real heightfield as the live map. No road/forest meshes are needed.
export function addAtlasTerrain(group, field) {
  const geometry = new THREE.PlaneGeometry(WIDTH, DEPTH, field.nx, field.nz);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position, uv = geometry.attributes.uv;
  for (let j=0;j<=field.nz;j++) for (let i=0;i<=field.nx;i++) {
    const k=j*field.stride+i;
    positions.setXYZ(k,field.xAt(i),Math.max(.02,field.heights[k]),field.zAt(j));
    uv.setXY(k,i/field.nx,1-j/field.nz);
  }
  positions.needsUpdate=true; uv.needsUpdate=true; geometry.computeBoundingSphere();
  const low = new URLSearchParams(location.search).get('atlasQuality') === 'low';
  const texture = new THREE.TextureLoader().load(new URL(low?'./atlas-texture.jpg':'./atlas-texture-hd.jpg',import.meta.url).href);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=low?4:8;
  const material=new THREE.MeshBasicMaterial({map:texture,toneMapped:false,fog:false});
  const mesh=new THREE.Mesh(geometry,material);mesh.name='Experimental illustrated atlas';group.add(mesh);
  return mesh;
}
