import * as THREE from 'three';
import { WIDTH, DEPTH } from './geo.js';

// Shared uniforms update all loaded and future detail tiles in place.
const gradeA={value:new THREE.Vector4(1,1,0,0)};
const gradeB={value:new THREE.Vector2(1,0)};
export function setAtlasGrade(grade){
  const n=(key,min,max,base)=>typeof grade?.[key]==='number'&&Number.isFinite(grade[key])?Math.max(min,Math.min(max,grade[key])):base;
  gradeA.value.set(n('saturation',0,200,100)/100,n('contrast',50,150,100)/100,n('hue',-180,180,0)*Math.PI/180,n('tint',-100,100,0)/100);
  gradeB.value.set(n('brightness',50,150,100)/100,n('temperature',-100,100,0)/100);
}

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
// Grade the original artwork in the shader: identical UVs, tiles and GPU
// textures in both modes, with cool moonlit shadows and readable engraving.
function atlasMaterial(group,texture){
  const night=group.userData.atlasNight ||= {value:0};
  const material=new THREE.MeshBasicMaterial({map:texture,toneMapped:false,fog:false});
  material.onBeforeCompile=shader=>{
    shader.uniforms.atlasNight=night;
    shader.uniforms.atlasGradeA=gradeA;shader.uniforms.atlasGradeB=gradeB;
    shader.vertexShader='varying vec2 vAtlasGlobalUV;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvAtlasGlobalUV=uv;');
    shader.fragmentShader='uniform float atlasNight; uniform vec4 atlasGradeA; uniform vec2 atlasGradeB; varying vec2 vAtlasGlobalUV;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec3 original=diffuseColor.rgb;
      float luminance=dot(original,vec3(0.2126,0.7152,0.0722));
      // Treat the actual pigments separately: teal water, golden fields,
      // dark green trees, reddish terracotta and pale road/shore highlights.
      float greenToRed=original.g/max(original.r,.001);
      float blueToGreen=original.b/max(original.g,.001);
      float waterInk=smoothstep(.015,.095,max(original.g,original.b)-original.r)*smoothstep(.48,.78,blueToGreen);
      float fieldInk=smoothstep(.40,.64,greenToRed)*smoothstep(.025,.15,original.g-original.b)*(1.-waterInk);
      float paleInk=smoothstep(.64,.88,luminance)*smoothstep(.45,.82,blueToGreen);
      float roofInk=(1.-smoothstep(.40,.59,greenToRed))*smoothstep(.025,.13,original.r-original.b);
      // Lush sage and olive greens, while ink strokes and terracotta remain intact.
      float greenAmount=fieldInk*(1.-paleInk)*.92;
      vec3 leafy=original*vec3(.54,1.12,1.38);
      vec3 day=mix(original,leafy,greenAmount);
      day=mix(day,original,roofInk*.86);
      // Blue hour: directional cool light over the original pigments, not
      // a monochrome conversion. Small warm remnants survive on red roofs.
      float engravedTone=pow(clamp(luminance,0.0,1.0),.85);
      float moonFill=.90+.12*smoothstep(.0,1.,dot(vAtlasGlobalUV,vec2(-.35,.8))+.35);
      vec3 land=day*vec3(.47,.59,.88)*moonFill+vec3(.010,.020,.041)*(.30+.70*engravedTone);
      land+=day*vec3(.16,.035,.0)*roofInk;
      vec3 water=day*vec3(.34,.45,.75)+vec3(.004,.012,.035);
      // Soft silver moonlight over the bay, modulated by the existing etched water texture.
      vec2 delta=vAtlasGlobalUV-vec2(.22,.42);
      float along=dot(delta,normalize(vec2(-.5,.8))),across=dot(delta,normalize(vec2(.8,.5)));
      vec2 moonRadius=vec2(across/.045,along/.15);
      float moonPath=exp(-dot(moonRadius,moonRadius));
      float etchedRipples=smoothstep(.11,.31,luminance);
      water+=vec3(.065,.105,.16)*moonPath*(.12+etchedRipples*.48);
      vec3 moonlit=mix(land,water,waterInk);
      vec3 base=mix(original,clamp(moonlit,0.,1.),atlasNight);
      // Grade in display-referred colour, preserving engraved fine detail.
      vec3 rgb=pow(max(base,vec3(0.)),vec3(1./2.2));
      float sat=atlasGradeA.x,con=atlasGradeA.y,hue=atlasGradeA.z,tint=atlasGradeA.w;
      float c=cos(hue),s=sin(hue);
      rgb=vec3(dot(rgb,vec3(.213+.787*c-.213*s,.715-.715*c-.715*s,.072-.072*c+.928*s)),
               dot(rgb,vec3(.213-.213*c+.143*s,.715+.285*c+.140*s,.072-.072*c-.283*s)),
               dot(rgb,vec3(.213-.213*c-.787*s,.715-.715*c+.715*s,.072+.928*c+.072*s)));
      float displayLuma=dot(rgb,vec3(.213,.715,.072));
      rgb=mix(vec3(displayLuma),rgb,sat);
      rgb=(rgb-.5)*con+.5;
      rgb*=vec3(1.+atlasGradeB.y*.18+tint*.09,1.-tint*.10,1.-atlasGradeB.y*.18+tint*.09);
      rgb*=atlasGradeB.x;
      diffuseColor.rgb=pow(clamp(rgb,0.,1.),vec3(2.2));`);
  };
  return material;
}
export function addAtlasTerrain(group, field, wake=()=>{}) {
  const quality=new URLSearchParams(location.search).get('atlasQuality')||'ultra';
  const low=quality==='low';
  if(quality==='ultra')return addUltraAtlas(group,field,wake);
  const geometry=atlasGeometry(field);
  const texture=loadAtlasTexture(low?'./atlas-texture.jpg':'./atlas-texture-hd.jpg',low?4:8,wake);
  const material=atlasMaterial(group,texture);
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
    const geometry=atlasGeometry(field,col,row,4),material=atlasMaterial(group,fallback);
    const mesh=new THREE.Mesh(geometry,material),tile={mesh,material,lastSeen:0,texture:null,loading:false,retryAt:0};
    mesh.name=`Ultra atlas ${row}/${col}`;group.add(mesh);tiles.push(tile);
    // The renderer invokes this only for draw-visible tiles; no manual camera
    // tests, per-frame material allocations or whole-map high-res upload.
    mesh.onBeforeRender=()=>{
      const now=performance.now();tile.lastSeen=now;
      if(!alive||tile.texture||tile.loading||now<tile.retryAt)return;
      tile.loading=true;
      const texture=loadAtlasTexture(`./atlas-ultra/r${row}c${col}.jpg${row===3&&col===0?'?v=2':''}`,8,tex=>{
        tile.loading=false;
        if(!alive){tex.dispose();return;}
        // Never map a full overview (or another wrongly sized image) onto a detail patch.
        if(tex.image?.width!==1034||Math.abs((tex.image?.height||0)-1260)>1){
          console.warn(`Invalid atlas detail tile ${row}/${col}; using the overview.`);
          tile.retryAt=Infinity;tex.dispose();return;
        }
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
