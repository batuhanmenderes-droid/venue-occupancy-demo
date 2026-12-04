import * as THREE from 'three';
import { WIDTH, DEPTH, worldUV, toWorld, noise, fbm, randomSeed } from './geo.js';

const C = hex => new THREE.Color(hex);
// Kite beach (Kitebeach Akyaka, south of the town): a stretch of open sand along the shore with no reeds, trees or
// bushes, where the kite schools stand. 1 = sand, fading out over the ellipse's outer quarter and inland.
const [KITE_X,KITE_Z]=toWorld(28.3294399,37.037453);
export function kiteBeach(field,x,z){const e=((x-KITE_X)/2.6)**2+((z-KITE_Z)/4.2)**2;if(e>=1)return 0;const c=field.shoreDistance?field.shoreDistance(x,z):field.distance(x,z);return (1-smooth(.5,1,e))*(1-smooth(1.5,2.6,c));}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,v)=>{let x=clamp((v-a)/(b-a),0,1);return x*x*(3-2*x);};
export const terrainDaylight={value:1};


// A single high-resolution heightfield is shared by terrain, shorelines, roads and
// every prop. Elevation is exaggerated artistically, but coordinates never drift.
export function makeField(dem, geo, resolution=340) {
  const nx=resolution,nz=Math.round(resolution*DEPTH/WIDTH),count=(nx+1)*(nz+1),stride=nx+1;
  const heights=new Float32Array(count), raw=new Float32Array(count), water=new Uint8Array(count),forest=new Uint8Array(count),wetland=new Uint8Array(count);
  const xAt=i=>(i/nx-.5)*WIDTH,zAt=j=>(j/nz-.5)*DEPTH;
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
    const k=j*stride+i,x=xAt(i),z=zAt(j),h=dem.sample(x,z);
    raw[k]=Math.max(0,Number.isFinite(h)?h:0);water[k]=geo.water(x,z)?1:0;forest[k]=geo.forest(x,z)?1:0;wetland[k]=geo.wetland(x,z)?1:0;
  }
  // Distance fields make beaches, shallow turquoise lagoons and reeds follow coastlines.
  function distance(target){
    const d=new Float32Array(count);for(let k=0;k<count;k++)d[k]=water[k]===target?0:10000;
    for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const k=j*stride+i;if(i)d[k]=Math.min(d[k],d[k-1]+1);if(j)d[k]=Math.min(d[k],d[k-stride]+1);if(i&&j)d[k]=Math.min(d[k],d[k-stride-1]+1.414);}
    for(let j=nz;j>=0;j--)for(let i=nx;i>=0;i--){const k=j*stride+i;if(i<nx)d[k]=Math.min(d[k],d[k+1]+1);if(j<nz)d[k]=Math.min(d[k],d[k+stride]+1);if(i<nx&&j<nz)d[k]=Math.min(d[k],d[k+stride+1]+1.414);}
    return d;
  }
  const coast=distance(1),offshore=distance(0),spacing=WIDTH/nx;
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
    const k=j*stride+i,x=xAt(i),z=zAt(j);
    const signed=geo.signedDistance?geo.signedDistance(x,z):(water[k]?-offshore[k]:coast[k])*spacing;
    coast[k]=Math.max(0,signed/spacing);offshore[k]=Math.max(0,-signed/spacing);
    if(water[k])heights[k]=Math.max(-1.6,Math.min(-.024,signed*.55-.025));
    else {
      const h=raw[k]*.0155; // approximately 1.55× vertical exaggeration
      const shore=smooth(0,.58,Math.max(0,signed));
      // Coast remains at sea level, never flooded by minor DEM registration errors.
      heights[k]=Math.max(.014,mix(Math.min(h,Math.max(.014,signed*.54)),h,shore));
      if(raw[k]>4)heights[k]+=Math.max(0,fbm(x*.55,z*.55)-.45)*.14*shore;
    }
  }
  function sample(field,x,z,nearest=false){const [u,v]=worldUV(x,z),fx=clamp(u*nx,0,nx),fz=clamp(v*nz,0,nz),i=Math.floor(fx),j=Math.floor(fz),i2=Math.min(nx,i+1),j2=Math.min(nz,j+1);if(nearest)return field[Math.round(fz)*stride+Math.round(fx)];const p=fx-i,q=fz-j;return mix(mix(field[j*stride+i],field[j*stride+i2],p),mix(field[j2*stride+i],field[j2*stride+i2],p),q);}
  const height=(x,z)=>sample(heights,x,z);
  return {nx,nz,stride,count,heights,raw,water,forest,wetland,coast,offshore,xAt,zAt,height,elevation:(x,z)=>sample(raw,x,z),isWater:(x,z)=>geo.water(x,z),isForest:(x,z)=>!!sample(forest,x,z,true),isWetland:(x,z)=>!!sample(wetland,x,z,true),shoreDistance:(x,z)=>geo.signedDistance?geo.signedDistance(x,z):(sample(coast,x,z)-sample(offshore,x,z))*spacing,distance:(x,z)=>geo.signedDistance?Math.max(0,geo.signedDistance(x,z)/spacing):sample(coast,x,z),slope:(x,z)=>Math.hypot(height(x+.35,z)-height(x-.35,z),height(x,z+.35)-height(x,z-.35))/.7};
}

function groundTexture() {
  const size=256,canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d'),img=ctx.createImageData(size,size),r=randomSeed(593);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const n=.81+noise(x*.065,y*.065)*.14+noise(x*.19,y*.19)*.045+r()*.025,k=(y*size+x)*4;
    img.data[k]=img.data[k+1]=img.data[k+2]=Math.round(n*255);img.data[k+3]=255;
  }
  ctx.putImageData(img,0,0);const tex=new THREE.CanvasTexture(canvas);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(12,11);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;return tex;
}

// Seamless, hand-painted lawn detail. Neutral tonal strokes inherit the terrain's
// biome colours, so grass stays green in daylight and cool blue-green at night.
function grassDetailTexture(){
  const n=512,canvas=document.createElement('canvas');canvas.width=canvas.height=n;const ctx=canvas.getContext('2d'),r=randomSeed(67092),img=ctx.createImageData(n,n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const a=(x/n)*Math.PI*2,b=(y/n)*Math.PI*2;
    const broad=(Math.sin(a*3+Math.cos(b*2)*1.6)+Math.cos(b*4+Math.sin(a*3)*1.8))*.5;
    const v=Math.round(201+broad*13+(r()-.5)*11),k=(y*n+x)*4;img.data[k]=img.data[k+1]=img.data[k+2]=v;img.data[k+3]=255;
  }ctx.putImageData(img,0,0);ctx.lineCap='round';ctx.lineJoin='round';
  for(let i=0;i<850;i++){
    const x=r()*n,y=r()*n,size=5+r()*10,lean=(r()-.48)*.68,blades=3+Math.floor(r()*4);
    const strokes=Array.from({length:blades},()=>({dx:(r()-.5)*size*.65,h:size*(.48+r()*.65),bend:(r()-.5)*size*.8,tone:75+Math.floor(r()*125),w:.7+r()*1.5}));
    for(const ox of [-n,0,n])for(const oy of [-n,0,n]){
      if(x+ox<-20||x+ox>n+20||y+oy<-20||y+oy>n+20)continue;
      for(const s of strokes){const bx=x+ox+s.dx,by=y+oy;ctx.lineWidth=s.w+.65;ctx.strokeStyle='rgba(56,56,56,.27)';ctx.beginPath();ctx.moveTo(bx,by);ctx.quadraticCurveTo(bx+lean*s.h*.6,by-s.h*.56,bx+s.bend+lean*s.h,by-s.h);ctx.stroke();ctx.lineWidth=s.w;ctx.strokeStyle=`rgba(${s.tone},${s.tone},${s.tone},.64)`;ctx.stroke();
        ctx.lineWidth=.7;ctx.strokeStyle='rgba(251,251,251,.24)';ctx.beginPath();ctx.moveTo(bx+.65,by-1);ctx.quadraticCurveTo(bx+lean*s.h*.6+.5,by-s.h*.56,bx+s.bend+lean*s.h,by-s.h);ctx.stroke();}
    }
  }
  const tex=new THREE.CanvasTexture(canvas);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.colorSpace=THREE.NoColorSpace;tex.anisotropy=8;return tex;
}

// Tileable limestone: irregular rock faces, mineral bands and thin dark fissures.
// Triplanar sampling below lets the same paint follow vertical cliffs without stretching.
function rockDetailTexture(){
  const n=512,grid=7,canvas=document.createElement('canvas');canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d'),img=ctx.createImageData(n,n),r=randomSeed(315914),cells=Array.from({length:grid*grid},()=>({x:.15+r()*.7,y:.15+r()*.7,tone:r()}));
  const wrap=v=>((v%grid)+grid)%grid;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=x/n,v=y/n,a=u*Math.PI*2,b=v*Math.PI*2;
    const px=u*grid+.19*Math.sin(b*3+a*2)+.08*Math.sin(a*7-b*4),py=v*grid+.22*Math.sin(a*2-b*3)+.09*Math.cos(b*7+a*3),ix=Math.floor(px),iy=Math.floor(py);
    let first=100,second=100,tone=0;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      const cx=ix+dx,cy=iy+dy,cell=cells[wrap(cy)*grid+wrap(cx)],dd=(px-cx-cell.x)**2+(py-cy-cell.y)**2;
      if(dd<first){second=first;first=dd;tone=cell.tone;}else if(dd<second)second=dd;
    }
    const edge=Math.sqrt(second)-Math.sqrt(first),crack=1-smooth(.005,.058,edge),rim=smooth(.045,.105,edge)*(1-smooth(.105,.19,edge));
    const bands=.5+.5*Math.sin(b*12+a*3+1.5*Math.sin(a*4-b*2)+tone*2.1),strata=.5+.5*Math.sin(b*31+a*7+Math.sin(a*9-b*3)*1.1);
    const mineral=.5+.5*Math.sin(a*13+b*11+Math.cos(b*9-a*5)*2.3);
    const value=clamp(.68+(tone-.5)*.21+(bands-.5)*.17+(strata-.5)*.075+(mineral-.5)*.055-crack*.35+rim*.105+(r()-.5)*.035,.24,.98);
    const i=(y*n+x)*4;img.data[i]=img.data[i+1]=img.data[i+2]=Math.round(value*255);img.data[i+3]=255;
  }
  ctx.putImageData(img,0,0);const tex=new THREE.CanvasTexture(canvas);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.colorSpace=THREE.NoColorSpace;tex.anisotropy=8;return tex;
}

export function makeShoreTexture(geo){const tex=new THREE.CanvasTexture(geo.waterCanvas);tex.flipY=false;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;return tex;}

export function addTerrain(scene,field,shoreTexture) {
  const {nx,nz,stride,count,heights,water,coast,raw,forest,wetland,xAt,zAt}=field;
  const vertices=new Float32Array(count*3),colors=new Float32Array(count*3),dayColors=new Float32Array(count*3),uvs=new Float32Array(count*2),grassWeights=new Float32Array(count),rockWeights=new Float32Array(count),indices=new Uint32Array(nx*nz*6);
  const meadow=C('#a9bd70'),olive=C('#79984d'),forestShade=C('#5f7945'),pineShade=C('#547340'),dry=C('#b5a975'),wet=C('#8d9d5f'),sand=C('#d7c18b'),limestone=C('#a7a48c'),rockDark=C('#848d72'),grass=new THREE.Color(),scratch=new THREE.Color();
  // Daylight reflects Akyaka's evergreen landscape. The old pigments remain
  // available unchanged for the restored night look.
  const greenMeadow=C('#86b96c'),greenOlive=C('#57934e'),greenForest=C('#477b47'),greenPine=C('#386746'),greenDry=C('#85ad69'),greenWet=C('#719b5b'),neutralSand=C('#c9c0a2'),neutralRock=C('#96a394'),greenRock=C('#6c8977'),day=new THREE.Color(),dayScratch=new THREE.Color();
  // Soft edges: the forest, wetland and water masks are on/off per grid point, so their colours are blended through
  // blurred copies (about 60 m wide) instead of switching from one vertex to the next.
  const blur=(mask,r)=>{let a=Float32Array.from(mask),b=new Float32Array(count);const n=2*r+1;for(let pass=0;pass<2;pass++){for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){let sum=0;for(let t=-r;t<=r;t++)sum+=a[j*stride+Math.min(nx,Math.max(0,i+t))];b[j*stride+i]=sum/n;}for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){let sum=0;for(let t=-r;t<=r;t++)sum+=b[Math.min(nz,Math.max(0,j+t))*stride+i];a[j*stride+i]=sum/n;}}return a;};
  const forestSoft=blur(forest,2),wetSoft=blur(wetland,2);
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
    const k=j*stride+i,x=xAt(i),z=zAt(j),y=heights[k],h=raw[k];vertices.set([x,y,z],k*3);uvs.set([i/nx,j/nz],k*2);
    const bw=water[k]?0:kiteBeach(field,x,z),fw=Math.max(smooth(.15,.85,forestSoft[k]),smooth(95,125,h))*(1-bw),ww=smooth(.1,.8,wetSoft[k])*(1-bw);
    const macro=fbm(x*.115,z*.115),fine=fbm(x*.58,z*.58),slope=field.slope(x,z);
    grass.copy(meadow).lerp(olive,smooth(.25,.76,macro));
    day.copy(greenMeadow).lerp(greenOlive,smooth(.25,.76,macro));
    grass.lerp(forestShade,(smooth(.18,.78,macro)*.74+.16)*fw).lerp(pineShade,smooth(160,700,h)*.22*fw);
    day.lerp(greenForest,(smooth(.18,.78,macro)*.74+.16)*fw).lerp(greenPine,smooth(160,700,h)*.22*fw);
    grass.lerp(dry,smooth(.48,.79,macro)*.65*(1-fw)*(1-smooth(30,50,h)));
    day.lerp(greenDry,smooth(.48,.79,macro)*.65*(1-fw)*(1-smooth(30,50,h)));
    grass.lerp(wet,.65*ww);
    day.lerp(greenWet,.65*ww);
    const stone=smooth(.3,.9,slope)*smooth(100,280,h)*(.65+fine*.35);
    scratch.copy(limestone).lerp(rockDark,noise(x*.37,z*.32)*.63);grass.lerp(scratch,stone);
    dayScratch.copy(neutralRock).lerp(greenRock,noise(x*.37,z*.32)*.63);day.lerp(dayScratch,stone);
    if(!water[k]&&coast[k]<3.4)grass.lerp(sand,(1-smooth(.6,3.4,coast[k]))*.94*(1-ww));
    if(!water[k]&&coast[k]<3)day.lerp(neutralSand,(1-smooth(.4,3,coast[k]))*.90*(1-ww));
    grass.lerp(sand,bw);day.lerp(neutralSand,bw*.95);
    if(water[k])grass.copy(sand).multiplyScalar(.64);
    if(water[k])day.copy(neutralSand).multiplyScalar(.64);
    grassWeights[k]=water[k]?0:clamp((1-bw)*(1-stone)*(1-.45*fw)*(1-.52*ww)*smooth(.2,3.2,coast[k]),0,1);
    rockWeights[k]=water[k]?0:clamp(stone*1.45,0,1);
    grass.multiplyScalar(.94+fine*.13);colors.set([grass.r,grass.g,grass.b],k*3);
    day.multiplyScalar(.94+fine*.13);dayColors.set([day.r,day.g,day.b],k*3);
  }
  let o=0;for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const a=j*stride+i,b=a+1,c=a+stride,d=c+1;indices.set([a,c,b,b,c,d],o);o+=6;}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(vertices,3));geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));geometry.setAttribute('uv',new THREE.BufferAttribute(uvs,2));geometry.setAttribute('grassWeight',new THREE.BufferAttribute(grassWeights,1));geometry.setAttribute('rockWeight',new THREE.BufferAttribute(rockWeights,1));geometry.setIndex(new THREE.BufferAttribute(indices,1));geometry.computeVertexNormals();
  geometry.setAttribute('dayColor',new THREE.BufferAttribute(dayColors,3));
  const material=new THREE.MeshStandardMaterial({vertexColors:true,map:groundTexture(),roughness:1,metalness:0});
  const grassTexture=grassDetailTexture(),rockTexture=rockDetailTexture();material.userData.grassTexture=grassTexture;material.userData.rockTexture=rockTexture;material.userData.grassDensity={value:1.5};
  material.onBeforeCompile=shader=>{
    shader.uniforms.shorelineMask={value:shoreTexture};shader.uniforms.grassDetail={value:grassTexture};shader.uniforms.rockDetail={value:rockTexture};shader.uniforms.grassDensity=material.userData.grassDensity;
    shader.vertexShader='attribute float grassWeight,rockWeight; varying float vGrassWeight,vRockWeight; varying vec2 vShoreUV; varying vec3 vRockPosition,vRockNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvShoreUV=uv;vGrassWeight=grassWeight;vRockWeight=rockWeight;vRockPosition=position;vRockNormal=normal;');
    shader.fragmentShader='uniform sampler2D shorelineMask,grassDetail,rockDetail; uniform float grassDensity; varying vec2 vShoreUV; varying float vGrassWeight,vRockWeight; varying vec3 vRockPosition,vRockNormal;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(texture2D(shorelineMask,vShoreUV).a>=0.43137)discard;').replace('#include <map_fragment>',`#include <map_fragment>
      vec2 guv=vShoreUV*vec2(23.,20.)*(.72+grassDensity*.34);float g1=texture2D(grassDetail,guv).r;float g2=texture2D(grassDetail,mat2(.82,-.57,.57,.82)*guv*2.31).r;float grassTone=.43+.74*(g1*.72+g2*.28);diffuseColor.rgb*=mix(1.,grassTone,clamp(vGrassWeight*grassDensity,0.,1.));
      vec3 rv=vRockPosition*.38;vec3 blend=pow(abs(normalize(vRockNormal)),vec3(4.));blend/=max(dot(blend,vec3(1.)),.0001);
      float rockTone=texture2D(rockDetail,rv.yz).r*blend.x+texture2D(rockDetail,rv.xz).r*blend.y+texture2D(rockDetail,rv.xy).r*blend.z;
      diffuseColor.rgb*=mix(1.,.43+rockTone*.91,vRockWeight);`);
    shader.uniforms.terrainDaylight=terrainDaylight;
    shader.vertexShader='attribute vec3 dayColor; varying vec3 vDayTerrain;\n'+shader.vertexShader.replace('#include <color_vertex>','#include <color_vertex>\nvDayTerrain=dayColor;');
    shader.fragmentShader='uniform float terrainDaylight; varying vec3 vDayTerrain;\n'+shader.fragmentShader.replace('#include <color_fragment>','diffuseColor.rgb *= mix(vColor.rgb,vDayTerrain,terrainDaylight);');
  };
  const terrain=new THREE.Mesh(geometry,material);terrain.castShadow=true;terrain.receiveShadow=true;terrain.name='Georeferenced terrain';scene.add(terrain);return terrain;
}

function depthTexture(field){
  // A finely sampled distance-to-shore field lets wave fronts follow every bay and
  // bend. Blue stores offshore exposure, so narrow Azmak canals do not break like surf.
  const w=768,h=Math.round(w*DEPTH/WIDTH),dist=new Float32Array(w*h),bytes=new Uint8Array(w*h*4);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++)dist[j*w+i]=clamp(-field.shoreDistance((i/(w-1)-.5)*WIDTH,(j/(h-1)-.5)*DEPTH),0,16);
  const step=Math.round(1.65/WIDTH*w),sample=(x,z)=>dist[clamp(z,0,h-1)*w+clamp(x,0,w-1)];
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const k=j*w+i,d=dist[k],encoded=Math.round(d/16*65535),fetch=Math.max(d,sample(i-step,j),sample(i+step,j),sample(i,j-step),sample(i,j+step),sample(i-step,j-step),sample(i+step,j-step),sample(i-step,j+step),sample(i+step,j+step));
    bytes[k*4]=encoded>>8;bytes[k*4+1]=encoded&255;bytes[k*4+2]=Math.round(smooth(.24,.95,fetch)*255);bytes[k*4+3]=255;
  }
  const tex=new THREE.DataTexture(bytes,w,h);tex.minFilter=tex.magFilter=THREE.LinearFilter;tex.needsUpdate=true;return tex;
}

export function addWater(scene,field,shoreTexture){
  const material=new THREE.ShaderMaterial({uniforms:{time:{value:0},moon:{value:0},moonCenter:{value:new THREE.Vector2()},moonColor:{value:C('#d6e4ff')},edgeWidth:{value:8},waveStrength:{value:1},foamStrength:{value:1},reflection:{value:1},skyReflection:{value:1},specularReflection:{value:1},moonReflection:{value:1},moonReflectionWidth:{value:1},waterSparkle:{value:1},shorelineMask:{value:shoreTexture},depthMap:{value:depthTexture(field)},extent:{value:new THREE.Vector2(WIDTH,DEPTH)},deep:{value:C('#2e7184')},ocean:{value:C('#42989c')},shallows:{value:C('#8ec5a7')},foam:{value:C('#d7ebc3')},sun:{value:1},lightDirection:{value:new THREE.Vector3(-.4,.8,.4)},lightColor:{value:C('#ffd08a')},fillLight:{value:new THREE.Color(1,1,1)},keyLight:{value:new THREE.Color(0,0,0)},skyColor:{value:C('#bacbb2')}},vertexShader:`
    uniform float time,waveStrength;varying vec3 wpos;
    vec3 gerstner(vec2 p,vec2 direction,float amplitude,float wavelength,float speed,float steepness){vec2 d=normalize(direction);float k=6.2831853/wavelength,phase=k*dot(d,p)+time*speed;return vec3(d.x*amplitude*steepness*cos(phase),amplitude*sin(phase),d.y*amplitude*steepness*cos(phase));}
    void main(){vec4 w=modelMatrix*vec4(position,1.);vec2 p=w.xz;w.xyz+=waveStrength*(gerstner(p,vec2(.81,.59),.018,2.05,.89,.55)+gerstner(p,vec2(-.88,.47),.009,1.15,-.66,.48)+gerstner(p,vec2(.82,.57),.004,.53,1.5,.35));wpos=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}
  `,fragmentShader:`
    uniform float time,waveStrength,foamStrength,moon,edgeWidth;uniform float reflection,skyReflection,specularReflection,moonReflection,moonReflectionWidth,waterSparkle;uniform vec3 moonColor;uniform sampler2D depthMap,shorelineMask;uniform vec2 extent,moonCenter;uniform vec3 deep,ocean,shallows,foam,lightDirection,lightColor,skyColor;uniform float sun;
    // Same lights as the land: fillLight = sky/ambient (+ moon fill), keyLight = sun by day, moon by night (colour × intensity).
    uniform vec3 fillLight,keyLight;varying vec3 wpos;
    const float TAU=6.2831853;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
    float shoreDistance(vec2 uv){vec2 rg=texture2D(depthMap,clamp(uv,0.,1.)).rg;return dot(rg,vec2(65280.,255.))*(16./65535.);}
    void main(){
      vec2 p=wpos.xz,uv=p/extent+.5;bool outside=any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)));
      if(abs(p.x)>extent.x*.5||p.y>extent.y*.5||p.y< -extent.y*.5+7.)discard;
      if(!outside&&texture2D(shorelineMask,uv).a<.43137)discard;
      vec3 data=texture2D(depthMap,clamp(uv,0.,1.)).rgb;
      float shoreDist=outside?16.:dot(data.rg,vec2(65280.,255.))*(16./65535.);float exposure=outside?1.:data.b;
      float d=smoothstep(.02,4.5,shoreDist),slow=noise(p*.17+vec2(time*.018,-time*.011));
      float a=dot(p,vec2(3.5,2.4))+time*.89+noise(p*.21)*2.1,b=dot(p,vec2(-5.8,3.1))-time*.66+noise(p*.44)*2.5,c=dot(p,vec2(9.7,6.6))+time*1.5;
      vec2 slope=(vec2(3.5,2.4)*cos(a)*.020+vec2(-5.8,3.1)*cos(b)*.012+vec2(9.7,6.6)*cos(c)*.0045)*waveStrength;
      float coastEnergy=exposure*exp(-shoreDist*.64);
      // A positive advancing phase causes the contour to travel toward distance=0.
      float phase=TAU*(shoreDist/.60+time*.34+noise(p*.48)*.22+noise(p*1.65)*.045);
      float crest=pow(.5+.5*cos(phase),13.);float swell=cos(phase-.95);
      if(coastEnergy>.025){vec2 dp=vec2(.13)/extent;vec2 grad=vec2(shoreDistance(uv+vec2(dp.x,0.))-shoreDistance(uv-vec2(dp.x,0.)),shoreDistance(uv+vec2(0.,dp.y))-shoreDistance(uv-vec2(0.,dp.y)));slope+=normalize(grad+vec2(.0001))*swell*.105*coastEnergy*waveStrength;}
      vec3 N=normalize(vec3(-slope.x,1.,-slope.y));vec3 V=normalize(cameraPosition-wpos),L=normalize(lightDirection),H=normalize(V+L);
      float fresnel=pow(1.-clamp(dot(N,V),0.,1.),3.4),spec=pow(max(dot(N,H),0.),35.);
      vec3 col=mix(shallows,ocean,smoothstep(.015,.64,d));col=mix(col,deep,smoothstep(.58,1.,d)*.76);
      float caustics=pow(.5+.5*sin(p.x*18.+sin(p.y*11.+time*.65)*1.6)*sin(p.y*16.+time*.44),7.);
      col*=.92+.15*slow+(sin(a)*.57+sin(b)*.43)*.027*waveStrength+swell*.075*coastEnergy*waveStrength;
      col=mix(col,foam,caustics*(1.-d)*.042);col=mix(col,skyColor,clamp((.11+fresnel*.27)*reflection*skyReflection,0.,1.));col+=lightColor*(spec*.14+moon*pow(max(dot(N,H),0.),17.)*.20)*sun*waveStrength*reflection*specularReflection;
      // Broad circular reflection using a radial shader falloff, without the old vertical light path.
      if(moon>.01&&reflection>0.&&(moonReflection>0.||waterSparkle>0.)){
        vec2 radial=(p-moonCenter)/(7.0*max(.25,moonReflectionWidth));
        float halo=exp(-dot(radial,radial)*1.7);
        float ripple=.65+.35*sin(a*.8+b*.7+slow*3.);
        vec2 cell=floor(p*vec2(22.,34.));float g=hash(cell+floor(time*2.6+hash(cell)*7.));
        float spark=smoothstep(.965,1.,g)*(.55+.45*sin(time*9.+hash(cell)*TAU));
        col+=moonColor*moon*reflection*(halo*moonReflection*(.65+ripple*.23+spark*.95*waterSparkle)+spark*.12*waterSparkle*(.35+.65*d));
      }
      float broken=smoothstep(.22,.65,noise(p*4.4+vec2(time*.025,-time*.034)));
      float band=crest*coastEnergy*(1.-smoothstep(2.2,3.6,shoreDist))*(.32+.68*broken);
      float trail=pow(.5+.5*cos(phase+.75),6.)*coastEnergy*broken*.20;
      float wash=(1.-smoothstep(.018,.115,shoreDist))*exposure*(.35+.65*pow(.5+.5*cos(time*2.1+noise(p*1.3)*TAU),2.));
      // White aerated crests develop in shallows, then disperse at the wet shoreline.
      float white=clamp((band*.78+trail+wash*.32)*foamStrength*waveStrength,0.,.92);
      col=mix(col,foam,white);col*=sun*(fillLight+keyLight*max(dot(N,L),0.));
      float bx=extent.x*.5-abs(p.x),bz=min(extent.y*.5-p.y,p.y+extent.y*.5-7.),bw=max(edgeWidth,.0001);
      float borderFade=edgeWidth<=0.?1.:smoothstep(0.,bw,bx)*smoothstep(0.,bw,bz);col=mix(skyColor,col,borderFade);
      // The water thins out over the last ~30 m to the shore, so the wet sand under it shows and the edge is soft.
      float edgeAlpha=outside?1.:smoothstep(.43,.62,texture2D(shorelineMask,uv).a)*mix(.15,1.,smoothstep(0.,.5,shoreDist));
      gl_FragColor=vec4(col,edgeAlpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  const segments=260;material.transparent=true;const mesh=new THREE.Mesh(new THREE.PlaneGeometry(WIDTH,DEPTH,segments,Math.max(1,Math.round(segments*DEPTH/WIDTH))),material);mesh.rotation.x=-Math.PI/2;mesh.position.y=-.015;mesh.renderOrder=-1;mesh.name='Animated Gulf of Gökova';scene.add(mesh);return material;
}

// The terrain's own surface height: the same triangle the terrain mesh draws (its cells are split from (i+1, j) to
// (i, j+1)), not the bilinear field height, so a road laid on it never dips under a terrain ridge between samples.
function surfaceHeight(field,x,z){
  const {nx,nz,stride,heights}=field,[u,v]=worldUV(x,z),fx=Math.min(nx-1e-6,Math.max(0,u*nx)),fz=Math.min(nz-1e-6,Math.max(0,v*nz)),i=Math.floor(fx),j=Math.floor(fz),p=fx-i,q=fz-j;
  const a=heights[j*stride+i],b=heights[j*stride+i+1],c=heights[(j+1)*stride+i],d=heights[(j+1)*stride+i+1];
  return p+q<=1?a+(b-a)*p+(c-a)*q:d+(c-d)*(1-p)+(b-d)*(1-q);
}
// Roads as continuous ribbons: every road is one strip with mitred joints (no gaps on the outside of a bend, no
// overlapping quads on the inside), a round cap at its ends and at sharp bends so junctions and hairpins stay
// closed, sampled every ~6 m across three lanes of vertices so it follows the terrain without sinking into it.
const ROAD_LAYERS={'false,true':0,'false,false':1,'true,true':2,'true,false':3};
function roadMesh(field,paths,major,edge=false){
  const verts=[],ids=[];const layer=ROAD_LAYERS[`${major},${edge}`],lift=(edge?.034:.045)+layer*.002;
  const inside=(x,z)=>Math.abs(x)<=WIDTH/2&&Math.abs(z)<=DEPTH/2;
  const yy=(x,z)=>Math.max(.045,surfaceHeight(field,x,z)+lift);
  const dry=(x,z)=>!field.isWater(x,z);
  function cap(x,z,w){
    if(!inside(x,z)||!dry(x,z))return;const base=verts.length/3,n=12;verts.push(x,yy(x,z),z);
    for(let i=0;i<n;i++){const a=i/n*Math.PI*2,px=x+Math.cos(a)*w,pz=z+Math.sin(a)*w;verts.push(px,yy(px,pz),pz);}
    for(let i=0;i<n;i++)ids.push(base,base+1+(i+1)%n,base+1+i);
  }
  function strip(points,width){
    // Densify (keeping the original corners) so the ribbon follows the ground closely.
    const pts=[points[0]];for(let k=1;k<points.length;k++){const [ax,az]=points[k-1],[bx,bz]=points[k],n=Math.max(1,Math.ceil(Math.hypot(bx-ax,bz-az)/.06));for(let j=1;j<=n;j++)pts.push([ax+(bx-ax)*j/n,az+(bz-az)*j/n]);}
    if(pts.length<2)return;
    const dirs=[];for(let k=1;k<pts.length;k++){const dx=pts[k][0]-pts[k-1][0],dz=pts[k][1]-pts[k-1][1],l=Math.hypot(dx,dz)||1;dirs.push([dx/l,dz/l]);}
    const base=verts.length/3;
    for(let k=0;k<pts.length;k++){
      const d1=dirs[Math.max(0,k-1)],d2=dirs[Math.min(dirs.length-1,k)],n1=[-d1[1],d1[0]],n2=[-d2[1],d2[0]];
      let mx=n1[0]+n2[0],mz=n1[1]+n2[1];const ml=Math.hypot(mx,mz);
      const cos=ml>1e-6?(mx*n2[0]+mz*n2[1])/ml:0;
      if(ml<1e-6){mx=n2[0];mz=n2[1];}else{mx/=ml;mz/=ml;}
      // Mitre length, limited to twice the width; a sharper bend gets a round cap that closes the corner.
      const m=width/Math.max(.5,cos);if(cos<.75&&k>0&&k<pts.length-1)cap(pts[k][0],pts[k][1],width);
      const [x,z]=pts[k];for(const s of [1,0,-1]){const px=x+mx*m*s,pz=z+mz*m*s;verts.push(px,yy(px,pz),pz);}
    }
    for(let k=1;k<pts.length;k++){
      const [ax,az]=pts[k-1],[bx,bz]=pts[k];if(!inside(ax,az)||!inside(bx,bz)||(!dry(ax,az)&&!dry(bx,bz)))continue;
      const a=base+(k-1)*3,b=base+k*3;for(let s=0;s<2;s++)ids.push(a+s,b+s,a+s+1,a+s+1,b+s,b+s+1);
    }
    cap(pts[0][0],pts[0][1],width);cap(pts[pts.length-1][0],pts[pts.length-1][1],width);
  }
  for(const road of paths){const big=/trunk|primary|secondary|motorway/.test(road.kind);if(big!==major)continue;const width=(big?.105:.052)*(edge?1.65:1);
    // A gap longer than 1.2 km in the data is not a real road piece: split the road there.
    let run=[road.points[0]];
    for(let k=1;k<road.points.length;k++){const [ax,az]=road.points[k-1],[bx,bz]=road.points[k],len=Math.hypot(bx-ax,bz-az);if(!len)continue;if(len>12){if(run.length>1)strip(run,width);run=[road.points[k]];continue;}run.push(road.points[k]);}
    if(run.length>1)strip(run,width);
  }
  if(!ids.length)return null;
  const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geom.setIndex(ids);geom.computeVertexNormals();
  // Main roads are asphalt (dark grey with a pale shoulder); the others stay sandy tracks.
  // Drawn just in front of the terrain (and the wider verges behind the road beds), so nothing flickers through.
  const material=new THREE.MeshStandardMaterial({color:edge?(major?'#a8a28c':'#b4ad78'):(major?'#5b5e61':'#d3c28f'),roughness:1,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1-layer,polygonOffsetUnits:-2-layer*2});
  const mesh=new THREE.Mesh(geom,material);mesh.receiveShadow=true;mesh.renderOrder=1+layer;return mesh;
}
export function addRoads(scene,field,roads){for(const major of [false,true])for(const edge of [true,false]){const m=roadMesh(field,roads,major,edge);if(m)scene.add(m);}}

const std = (extra={}) => new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,metalness:0,...extra});
function instances(scene,geometry,items,{cast=true,receive=true,material=std()}={}){
  if(!items.length)return null;const mesh=new THREE.InstancedMesh(geometry,material,items.length),dummy=new THREE.Object3D(),color=new THREE.Color();
  items.forEach((p,i)=>{dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(p.rx||0,p.r||0,p.rz||0);dummy.scale.set(p.sx??1,p.sy??1,p.sz??1);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);if(p.c)mesh.setColorAt(i,color.set(p.c));});
  mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.castShadow=cast;mesh.receiveShadow=receive;mesh.computeBoundingSphere();scene.add(mesh);return mesh;
}

const BOX=new THREE.BoxGeometry(1,1,1);
const ROUND=new THREE.IcosahedronGeometry(1,1),OAK=new THREE.IcosahedronGeometry(1,0);
// Houses are placed by hand in the studio (houses.js); the old procedurally scattered villages are gone.

function reedgeometry(){const v=[],r=randomSeed(817);for(let i=0;i<15;i++){const a=r()*Math.PI*2,bx=Math.cos(a)*r()*.12,bz=Math.sin(a)*r()*.12,x=Math.cos(a)*(.12+r()*.20),z=Math.sin(a)*(.12+r()*.20),h=.37+r()*.36,w=.012+r()*.018;v.push(bx-w,0,bz,bx+w,0,bz,x,h,z,bx-w,0,bz,x,h,z,x*.64,h*.53,z*.64+.04);}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.computeVertexNormals();return g;}

function grassTuftGeometry(){const r=randomSeed(359),v=[];for(let i=0;i<7;i++){const a=r()*6.283,dx=Math.cos(a),dz=Math.sin(a),x=(r()-.5)*.08,z=(r()-.5)*.08,h=.10+r()*.14,bend=.04+r()*.07,w=.012+r()*.009;v.push(x-dz*w,0,z+dx*w,x+dz*w,0,z-dx*w,x+dx*bend,h,z+dz*bend);}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.computeVertexNormals();return g;}

// The old eucalyptus avenue is the near-straight OSM tertiary road from
// Akçapınar's junction to the service-road continuation north of it. Resolve
// by endpoints, not array indices, so an updated road export still works.
function eucalyptusRows(field,local,houses){
  const anchors=[toWorld(28.3587431,37.027061),toWorld(28.3586533,37.0343617),toWorld(28.3587753,37.0453953)];
  const near=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.12;
  const path=[];
  for(let j=0;j<2;j++){
    const a=anchors[j],b=anchors[j+1],kind=j===0?'tertiary':'service';
    const road=local.roads.find(r=>r.kind===kind&&((near(r.points[0],a)&&near(r.points.at(-1),b))||(near(r.points[0],b)&&near(r.points.at(-1),a))));
    if(!road)return[];const points=near(road.points[0],a)?road.points:[...road.points].reverse();path.push(...(j?points.slice(1):points));
  }
  const distances=[0];for(let i=1;i<path.length;i++)distances.push(distances[i-1]+Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]));
  const length=distances.at(-1),rows=[],r=randomSeed(28581);let segment=1;
  // Regular, paired trees at ~35 m intervals. Both rows are offset along
  // the perpendicular to the actual road; avoid neighboring carriageways.
  // The rows start past Akçapınar's last houses (~360 m north of the junction and Akçapınar Tostçusu), not in the village.
  for(let d=3.6;d<length-.30;d+=.36){
    while(segment<path.length-1&&distances[segment]<d)segment++;
    const a=path[segment-1],b=path[segment],len=distances[segment]-distances[segment-1];if(len<.0001)continue;
    const t=(d-distances[segment-1])/len,x=mix(a[0],b[0],t),z=mix(a[1],b[1],t),nx=-(b[1]-a[1])/len,nz=(b[0]-a[0])/len;
    for(const side of [-1,1]){
      for(const offset of [.34,.46,.58,.70]){const px=x+nx*offset*side,pz=z+nz*offset*side;
        if(field.isWater(px,pz)||local.roadMask(px,pz)||houses.some(h=>Math.hypot(h.x-px,h.z-pz)<h.s*.6+.13))continue;
        rows.push({x:px,z:pz,y:field.height(px,pz),s:1.35+r()*.26,r:r()*Math.PI*2,c:['#7b985c','#688b55','#8da56a','#5d7d4c'][Math.floor(r()*4)]});break;
      }
    }
  }
  return rows;
}

export function addNature(scene,field,local,houses,lowPower=false,reservations=[],exclude=null){
  const random=randomSeed(1913),pine=[],pine2=[],pine3=[],trunks=[],umbrellas=[],oaks=[],cypress=[],bushes=[],reeds=[],reedHeads=[],grassTufts=[];
  const greens=['#527a49','#66894d','#6b9254','#82a06a','#486e55','#60815b','#71945d'];
  const houseCells=new Map();for(const h of houses){const k=`${Math.floor(h.x/2)},${Math.floor(h.z/2)}`;if(!houseCells.has(k))houseCells.set(k,[]);houseCells.get(k).push(h);}
  const nearHouse=(x,z)=>{const ix=Math.floor(x/2),iz=Math.floor(z/2);for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)for(const h of houseCells.get(`${ix+dx},${iz+dz}`)||[])if(Math.abs(h.x-x)<h.s*.55+.3&&Math.abs(h.z-z)<h.s*.55+.3)return true;return false;};
  const avenue=eucalyptusRows(field,local,houses),avenueCells=new Map(),avenueBounds={minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity};
  for(const p of avenue){const key=`${Math.floor(p.x)},${Math.floor(p.z)}`;if(!avenueCells.has(key))avenueCells.set(key,[]);avenueCells.get(key).push(p);avenueBounds.minX=Math.min(avenueBounds.minX,p.x-.48);avenueBounds.maxX=Math.max(avenueBounds.maxX,p.x+.48);avenueBounds.minZ=Math.min(avenueBounds.minZ,p.z-.48);avenueBounds.maxZ=Math.max(avenueBounds.maxZ,p.z+.48);}
  const nearAvenue=(x,z)=>{if(x<avenueBounds.minX||x>avenueBounds.maxX||z<avenueBounds.minZ||z>avenueBounds.maxZ)return false;const ix=Math.floor(x),iz=Math.floor(z);for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)if(avenueCells.get(`${ix+dx},${iz+dz}`)?.some(p=>Math.hypot(x-p.x,z-p.z)<.48))return true;return false;};
  // A tree's whole crown keeps off the roads (where the cars drive), not just its trunk.
  const roadNear=(x,z,r)=>{if(local.roadMask(x,z))return true;for(let i=0;i<8;i++){const a=i*Math.PI/4;if(local.roadMask(x+Math.cos(a)*r,z+Math.sin(a)*r))return true;}return false;};
  // Trees stay on the farmland too (fields sit among them); only reeds, bushes and grass tufts keep off the fields.
  const good=(x,z,tree=false)=>kiteBeach(field,x,z)<.05&&!field.isWater(x,z)&&!local.roadMask(x,z)&&!nearHouse(x,z)&&!reservations.some(p=>Math.hypot(x-p.x,z-p.z)<p.r)&&!nearAvenue(x,z)&&(tree||!exclude||!exclude(x,z));
  const step=lowPower?.91:.68;
  for(let z=-DEPTH/2+.4;z<DEPTH/2-.3;z+=step)for(let x=-WIDTH/2+.3;x<WIDTH/2-.3;x+=step){
    const px=x+(random()-.5)*step*.9,pz=z+(random()-.5)*step*.9;
    if(!good(px,pz,true))continue;const h=field.elevation(px,pz),slope=field.slope(px,pz),wet=field.isWetland(px,pz),wood=field.isForest(px,pz),coast=field.distance(px,pz);
    if(wet||(h<7&&coast<2.2))continue;
    const patch=fbm(px*.22,pz*.22);let probability=wood?.73:h>100?.46:patch>.64?.19:.065;
    probability*=smooth(.23,.55,patch)*1.15;if(slope>.7)probability*=.16;if(coast<1.8)probability*=.15;
    if(random()>probability)continue;
    const y=field.height(px,pz),size=(.54+random()*.56)*(h>450?.82:1),r=random()*Math.PI*2,c=greens[Math.floor(random()*greens.length)],kind=random(),p={x:px,z:pz,r,c};
    if(roadNear(px,pz,size*.36))continue;
    trunks.push({...p,y:y+size*.17,sx:size*.051,sy:size*.34,sz:size*.051,c:'#795d3b',rz:(random()-.5)*.13});
    if(kind<.13){cypress.push({...p,y:y+size*.54,sx:size*.12,sy:size*.95,sz:size*.13,c:'#3c693c'});}
    else if(kind<.33){umbrellas.push({...p,y:y+size*.56,sx:size*.32,sy:size*.24,sz:size*.29},{...p,x:px+size*.12,y:y+size*.44,z:pz+size*.09,sx:size*.21,sy:size*.19,sz:size*.21,c:greens[Math.floor(random()*greens.length)]});}
    else if(kind<.53){const oakColors=['#78945b','#91a76a','#65834c','#83a369'];oaks.push({...p,y:y+size*.55,sx:size*.33,sy:size*.31,sz:size*.32,c:oakColors[Math.floor(random()*4)]});for(let k=0;k<4;k++){const a=r+k*Math.PI/2;oaks.push({...p,x:px+Math.cos(a)*size*.20,z:pz+Math.sin(a)*size*.20,y:y+size*(.41+random()*.18),sx:size*.23,sy:size*.25,sz:size*.22,c:oakColors[Math.floor(random()*4)]});}}
    else {pine.push({...p,y:y+size*.36,sx:size*.31,sy:size*.48,sz:size*.31});pine2.push({...p,y:y+size*.58,sx:size*.245,sy:size*.43,sz:size*.245,c:greens[Math.floor(random()*greens.length)]});pine3.push({...p,y:y+size*.77,sx:size*.16,sy:size*.35,sz:size*.16,c:greens[Math.floor(random()*greens.length)]});}
  }
  // Tall, slender eucalyptus silhouettes reuse the existing trunk and canopy
  // instancing batches, rather than allocating a new mesh per tree.
  for(const tree of avenue){const {x,y,z,s,r,c}=tree,p={x,z,r};trunks.push({...p,y:y+s*.42,sx:s*.044,sy:s*.84,sz:s*.044,c:'#aaa08a'});umbrellas.push({...p,y:y+s*.89,sx:s*.19,sy:s*.32,sz:s*.17,c},{...p,x:x+Math.cos(r)*s*.10,z:z+Math.sin(r)*s*.10,y:y+s*.68,sx:s*.16,sy:s*.22,sz:s*.15,c},{...p,x:x-Math.cos(r)*s*.08,z:z-Math.sin(r)*s*.08,y:y+s*.76,sx:s*.14,sy:s*.23,sz:s*.14,c});}
  const foliageMat=std({flatShading:true});const cone=new THREE.ConeGeometry(1,1,7,1),trunk=new THREE.CylinderGeometry(.65,1,1,5);
  // Spatially coherent batches trade a few overview draws for much tighter
  // frustum bounds on a zoomed-in orthographic viewport.
  function forestBatch(geometry,items,material){const cells=new Map();for(const p of items){const key=`${Math.floor((p.x+WIDTH/2)/48)},${Math.floor((p.z+DEPTH/2)/48)}`;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(p);}for(const cell of cells.values())instances(scene,geometry,cell,{material});}
  // Ground-level scatter uses stable seed values and actual wetland/woodland masks.
  const groundStep=lowPower?.78:.53;
  for(let z=-DEPTH/2+.3;z<DEPTH/2;z+=groundStep)for(let x=-WIDTH/2+.3;x<WIDTH/2;x+=groundStep){
    const px=x+(random()-.5)*.45,pz=z+(random()-.5)*.45;if(!good(px,pz))continue;
    const h=field.elevation(px,pz),y=field.height(px,pz),slope=field.slope(px,pz),wet=field.isWetland(px,pz),coast=field.distance(px,pz),patch=fbm(px*.61,pz*.61),r=random()*Math.PI*2;
    if(wet||(coast<4.1&&h<12&&px>-17))continue;
    // Steep high slopes get a pine (the map has no boulders any more), built like the forest's pines.
    if(h>120&&slope>.33&&random()<slope*.11){const size=(.54+random()*.56)*(h>450?.82:1),p={x:px,z:pz,r,c:greens[Math.floor(random()*greens.length)]};if(roadNear(px,pz,size*.33))continue;trunks.push({...p,y:y+size*.17,sx:size*.051,sy:size*.34,sz:size*.051,c:'#795d3b',rz:(random()-.5)*.13});pine.push({...p,y:y+size*.36,sx:size*.31,sy:size*.48,sz:size*.31});pine2.push({...p,y:y+size*.58,sx:size*.245,sy:size*.43,sz:size*.245,c:greens[Math.floor(random()*greens.length)]});pine3.push({...p,y:y+size*.77,sx:size*.16,sy:size*.35,sz:size*.16,c:greens[Math.floor(random()*greens.length)]});}
    else if(coast>1.5&&patch>.50&&random()<.18){const s=.12+random()*.23,c=['#78924c','#6f8944','#9daa5b','#60823f'][Math.floor(random()*4)];if(roadNear(px,pz,s*.9))continue;bushes.push({x:px,y:y+s*.37,z:pz,sx:s,sy:s*.57,sz:s*.89,r,c},{x:px+s*.52,y:y+s*.18,z:pz+s*.35,sx:s*.58,sy:s*.44,sz:s*.65,r,c});}
  }
  // Wetlands get their own much finer scatter grid: thick continuous reed banks,
  // with naturally irregular gaps and a mixture of green blades and gold seed heads.
  const reedStep=lowPower?.43:.29,reedRandom=randomSeed(11109);
  for(let z=-DEPTH/2+.25;z<DEPTH/2-.2;z+=reedStep)for(let x=-WIDTH/2+.25;x<WIDTH/2-.2;x+=reedStep){
    const px=x+(reedRandom()-.5)*reedStep*.88,pz=z+(reedRandom()-.5)*reedStep*.88;
    if(!good(px,pz))continue;
    const h=field.elevation(px,pz),coast=field.distance(px,pz),wet=field.isWetland(px,pz),patch=fbm(px*.52,pz*.52);
    if(!(wet||(coast<4.8&&h<14&&px>-17))||h>30||field.slope(px,pz)>.39)continue;
    const chance=wet?.92:mix(.93,.40,smooth(1.5,4.8,coast));if(reedRandom()>chance*mix(.55,1,smooth(.18,.58,patch)))continue;
    const y=Math.max(.03,field.height(px,pz)),s=.66+reedRandom()*.63,r=reedRandom()*6.28,c=['#a7a85c','#969648','#6c8b46','#bbad60','#7f934e'][Math.floor(reedRandom()*5)];
    reeds.push({x:px,y,z:pz,sx:s,sy:s*(.9+reedRandom()*.23),sz:s,r,c});
    if(reedRandom()<.78)for(let k=0;k<2;k++){const angle=reedRandom()*6.28;reedHeads.push({x:px+Math.sin(angle)*.095*s,y:y+(.49+reedRandom()*.18)*s,z:pz+Math.cos(angle)*.095*s,sx:.026*s,sy:.15*s,sz:.026*s,r,c:reedRandom()<.5?'#a99249':'#c2ae67'});}
  }
  // Fine 3D grass is scattered independently of the painted texture, with
  // natural clumps and species tint variation. A stable shuffle makes density uniform.
  const grassRand=randomSeed(51443),grassStep=lowPower?.65:.43;
  for(let z=-DEPTH/2+7;z<DEPTH/2-.2;z+=grassStep)for(let x=-WIDTH/2+.2;x<WIDTH/2-.2;x+=grassStep){
    const px=x+(grassRand()-.5)*grassStep,pz=z+(grassRand()-.5)*grassStep;
    if(field.isWater(px,pz)||field.isWetland(px,pz)||field.distance(px,pz)<2.8||field.slope(px,pz)>.45)continue;
    const patch=fbm(px*.56,pz*.56),wood=field.isForest(px,pz);if(grassRand()>mix(.25,.85,smooth(.15,.70,patch))*(wood?.38:1)||!good(px,pz))continue;
    const scale=.75+grassRand()*1.0;grassTufts.push({x:px,y:field.height(px,pz)+.012,z:pz,sx:scale,sy:scale*.92,sz:scale,r:grassRand()*6.283,c:['#849f4d','#95ad56','#769849','#b0b968','#6f8f43'][Math.floor(grassRand()*5)]});
  }
  for(let i=grassTufts.length-1;i>0;i--){const j=Math.floor(grassRand()*(i+1));[grassTufts[i],grassTufts[j]]=[grassTufts[j],grassTufts[i]];}
  const grassMesh=instances(scene,grassTuftGeometry(),grassTufts,{cast:false,material:std({side:THREE.DoubleSide,flatShading:true})});if(grassMesh){grassMesh.name='Fine meadow grass';grassMesh.userData.capacity=grassTufts.length;}
  forestBatch(trunk,trunks,std());for(const list of [pine,pine2,pine3,cypress])forestBatch(cone,list,foliageMat);forestBatch(ROUND,umbrellas,foliageMat);forestBatch(OAK,oaks,foliageMat);
  instances(scene,ROUND,bushes,{cast:false,material:foliageMat});instances(scene,reedgeometry(),reeds,{cast:false,material:std({side:THREE.DoubleSide,flatShading:true})});instances(scene,new THREE.CylinderGeometry(1,1,1,5),reedHeads,{cast:false});
  return {trees:trunks.length,reeds:reeds.length,bushes:bushes.length,grassMesh};
}

function cloudTexture(seed){
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=320;const ctx=canvas.getContext('2d'),r=randomSeed(seed);
  for(let i=0;i<34;i++){const a=r()*6.28,dist=Math.sqrt(r()),x=256+Math.cos(a)*dist*154,y=160+Math.sin(a)*dist*74,rad=44+r()*75,g=ctx.createRadialGradient(x,y,rad*.08,x,y,rad);g.addColorStop(0,'rgba(253,254,238,.25)');g.addColorStop(.36,'rgba(244,248,235,.20)');g.addColorStop(.72,'rgba(226,238,224,.075)');g.addColorStop(1,'rgba(224,239,229,0)');ctx.fillStyle=g;ctx.fillRect(x-rad,y-rad,rad*2,rad*2);}
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;return tex;
}
export function addClouds(scene){
  const clouds=[],r=randomSeed(383),textures=[cloudTexture(571),cloudTexture(911),cloudTexture(291)];
  function add(x,z,size,y,overNorth=false){const mat=new THREE.SpriteMaterial({map:textures[Math.floor(r()*textures.length)],transparent:true,depthWrite:false,depthTest:!overNorth,opacity:overNorth?.46+r()*.24:.67+r()*.26,rotation:(r()-.5)*.35,fog:false,color:0xffffff});const sprite=new THREE.Sprite(mat);sprite.position.set(x,y,z);sprite.scale.set(size,size*.62,1);sprite.renderOrder=overNorth?15:10;scene.add(sprite);clouds.push({sprite,x,z,phase:r()*Math.PI*2});}
  // Bring the northern cloud bank over the mountain ridges, with translucent edges
  // extending into the playable map, rather than hiding behind the raised terrain.
  for(let x=-WIDTH/2-5;x<WIDTH/2+10;x+=8.8){add(x,-DEPTH/2+9+r()*4,19+r()*10,9+r()*3,true);add(x,DEPTH/2+2+r()*5,16+r()*12,3+r()*3);}
  for(let z=-DEPTH/2+4;z<DEPTH/2+4;z+=8.2){add(-WIDTH/2-2-r()*5,z,17+r()*10,4+r()*5);add(WIDTH/2+2+r()*5,z,17+r()*10,4+r()*6);}
  return clouds;
}

// ---- Farm fields ------------------------------------------------------------------------------
// The open meadow between Kadın Azmağı's reeds (north), the kite beach (west), Gökçe's stream (south) and the
// road (east) is farmland: a patchwork of strip fields on a slightly turned grid, grass margins between them,
// low hedges along some edges, an orchard or two and hay bales on the mown plots. farmFields lays the plots out
// (deterministic); addFields draws them; inFields tells the nature scatter to keep trees, reeds and grass off them.
const FIELD_AREA={x0:-7.2,x1:9.6,z0:-21.6,z1:.9},FIELD_TURN=.1;
// A few large fields in clearly different colours, so the farmland reads as distinct plots rather than a checkerboard.
const CROPS=[
  {key:'wheat',w:.3,c:['#d6bd6c','#cbb262']},{key:'green',w:.26,c:['#6e9d4b','#669545']},{key:'ploughed',w:.18,c:['#8c6a47','#835f3e']},
  {key:'orchard',w:.14,c:['#8fab60','#8aa65b']},{key:'hay',w:.12,c:['#e0d18f','#d6c682']},
];
export function farmFields(field,local,houses=[]){
  const r=randomSeed(6047),c=Math.cos(FIELD_TURN),s=Math.sin(FIELD_TURN),A=FIELD_AREA;
  // The grid is bent by a smooth noise field, so the fields get wavy, organic outlines instead of straight edges.
  const warp=(x,z)=>[x+(noise(x*.42+3.1,z*.42+1.7)-.5)*.95+(noise(x*1.1,z*1.1)-.5)*.22,z+(noise(x*.42+9.4,z*.42+5.2)-.5)*.95+(noise(x*1.1+4,z*1.1+8)-.5)*.22];
  const toW=(u,v)=>warp(u*c-v*s,u*s+v*c),toL=(x,z)=>[x*c+z*s,-x*s+z*c];
  const nearby=houses.filter(h=>h.x>A.x0-1&&h.x<A.x1+1&&h.z>A.z0-1&&h.z<A.z1+1);
  const reedy=(x,z)=>field.isWetland(x,z)||(field.distance(x,z)<4.8&&field.elevation(x,z)<14&&x>-17);
  const road=(x,z)=>{if(local.roadMask(x,z))return true;for(let i=0;i<6;i++){const a=i*Math.PI/3;if(local.roadMask(x+Math.cos(a)*.08,z+Math.sin(a)*.08))return true;}return false;};
  const ok=(x,z)=>x>A.x0&&x<A.x1&&z>A.z0&&z<A.z1&&!field.isWater(x,z)&&!reedy(x,z)&&!field.isForest(x,z)&&field.slope(x,z)<.3&&kiteBeach(field,x,z)<.02&&!road(x,z)&&!nearby.some(h=>Math.abs(h.x-x)<h.s*.6+.3&&Math.abs(h.z-z)<h.s*.6+.3);
  const fits=(u0,v0,u1,v1)=>{const n=Math.max(4,Math.ceil(Math.max(u1-u0,v1-v0)/.25));for(let i=0;i<=n;i++)for(let j=0;j<=n;j++){const [x,z]=toW(mix(u0,u1,i/n),mix(v0,v1,j/n));if(!ok(x,z))return false;}return true;};
  const corners=[[A.x0,A.z0],[A.x1,A.z0],[A.x0,A.z1],[A.x1,A.z1]].map(([x,z])=>toL(x,z));
  const umin=Math.min(...corners.map(p=>p[0])),umax=Math.max(...corners.map(p=>p[0])),vmin=Math.min(...corners.map(p=>p[1])),vmax=Math.max(...corners.map(p=>p[1]));
  const crop=()=>{let k=r();for(const cr of CROPS){if((k-=cr.w)<0)return cr;}return CROPS[0];};
  const plots=[],gap=.12,add=(u0,v0,u1,v1)=>plots.push({u0,v0,u1,v1,crop:crop(),tone:.94+r()*.12});
  // Try a plot; where it does not fit, its halves (and their halves) may, so the patchwork reaches the margins.
  const tryPlot=(u0,v0,u1,v1,depth=0)=>{if(u1-u0<.7||v1-v0<.7)return;if(fits(u0,v0,u1,v1)){add(u0,v0,u1,v1);return;}if(depth>3)return;
    if(u1-u0>v1-v0){const m=(u0+u1)/2;tryPlot(u0,v0,m-gap/2,v1,depth+1);tryPlot(m+gap/2,v0,u1,v1,depth+1);}else{const m=(v0+v1)/2;tryPlot(u0,v0,u1,m-gap/2,depth+1);tryPlot(u0,m+gap/2,u1,v1,depth+1);}};
  for(let u=umin;u<umax;){const w=2.6+r()*1.8;for(let v=vmin;v<vmax;){const h=1.8+r()*1.4;tryPlot(u,v,u+w-gap,v+h-gap);v+=h;}u+=w;}
  // Then smaller (still broad) fields fill the gaps the big ones left at the margins, never overlapping them.
  const free=(u0,v0,u1,v1)=>plots.every(p=>u1+gap<=p.u0||u0>=p.u1+gap||v1+gap<=p.v0||v0>=p.v1+gap);
  for(const [w0,w1] of [[1.5,2.3],[.9,1.4]])for(let u=umin;u<umax;u+=.3)for(let v=vmin;v<vmax;v+=.3){const w=w0+r()*(w1-w0),h=w*(.65+r()*.5);
    if(free(u,v,u+w,v+h)&&fits(u,v,u+w,v+h))add(u,v,u+w,v+h);}
  // A coarse grid of plot indices for fast "is this point on a field" tests.
  const cells=new Map();plots.forEach((p,i)=>{for(const [u,v] of [[p.u0,p.v0],[p.u1,p.v0],[p.u0,p.v1],[p.u1,p.v1]]){const [x,z]=toW(u,v),k=`${Math.floor(x)},${Math.floor(z)}`;if(!cells.has(k))cells.set(k,new Set());cells.get(k).add(i);}});
  const inFields=(x,z,m=.3)=>{const ix=Math.floor(x),iz=Math.floor(z);const [u,v]=toL(x,z);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const i of cells.get(`${ix+a},${iz+b}`)||[]){const p=plots[i];if(u>p.u0-m&&u<p.u1+m&&v>p.v0-m&&v<p.v1+m)return true;}return false;};
  return {plots,toW,inFields};
}
export function addFields(scene,field,farm){
  const {plots,toW}=farm;if(!plots.length)return null;const r=randomSeed(7121),pos=[],col=[],color=new THREE.Color();
  // Each field fades into the meadow: see-through over the ground, more so towards a ragged, noisy edge.
  const alpha=(x,z,d)=>.82*smooth(0,.34,d+(noise(x*3.1,z*3.1)-.5)*.22)*(.86+.14*noise(x*1.3+7,z*1.3));
  const hedges=[],trees=[],trunks=[],bales=[];
  const y=(x,z)=>surfaceHeight(field,x,z)+.014;
  for(const p of plots){
    const du=p.u1-p.u0,dv=p.v1-p.v0,alongU=du>=dv,L=alongU?du:dv,W=alongU?dv:du;
    const flat=p.crop.key==='orchard'||p.crop.key==='hay',stripe=.09,n=Math.max(1,Math.round(W/stripe)),m=Math.max(1,Math.ceil(L/.1));
    const at=(a,b)=>alongU?toW(p.u0+b*du,p.v0+a*dv):toW(p.u0+a*du,p.v0+b*dv);   // a: across, b: along (0..1)
    for(let i=0;i<n;i++){color.set(p.crop.c[flat?0:i%2]).multiplyScalar(p.tone);
      for(let j=0;j<m;j++){const ab=[[i/n,j/m],[(i+1)/n,j/m],[(i+1)/n,(j+1)/m],[i/n,(j+1)/m]],q=ab.map(([a,b])=>{const [x,z]=at(a,b);return [x,y(x,z),z,alpha(x,z,Math.min(a*W,(1-a)*W,b*L,(1-b)*L))];});
        for(const k of [0,1,2,0,2,3]){pos.push(q[k][0],q[k][1],q[k][2]);col.push(color.r,color.g,color.b,q[k][3]);}}}
    // Low hedges of round shrubs along some edges.
    const edges=[[[0,0],[1,0]],[[1,0],[1,1]],[[1,1],[0,1]],[[0,1],[0,0]]];
    for(const [[a0,b0],[a1,b1]] of edges){if(r()>.3)continue;const len=Math.hypot((a1-a0)*du,(b1-b0)*dv),k=Math.ceil(len/.11);
      for(let t=0;t<=k;t++){if(r()<.18)continue;const f=t/k,[x,z]=toW(p.u0+mix(a0,a1,f)*du,p.v0+mix(b0,b1,f)*dv),sz=.03+r()*.025;hedges.push({x,y:y(x,z)+sz*.35,z,sx:sz,sy:sz*.75,sz,r:r()*6.28,c:['#4f7a3f','#5a8445','#466f3a'][Math.floor(r()*3)]});}}
    if(p.crop.key==='orchard'){for(let a=.06;a<.96;a+=.2/W)for(let b=.05;b<.96;b+=.2/L){const [x,z]=at(a,b),g=y(x,z),sz=.045+r()*.02;trunks.push({x,y:g+.025,z,sx:.008,sy:.05,sz:.008,c:'#6b553e'});trees.push({x,y:g+.05+sz*.6,z,sx:sz,sy:sz*.85,sz,r:r()*6.28,c:['#4d7c3d','#5b8a45','#557f41'][Math.floor(r()*3)]});}}
    if(p.crop.key==='hay'){const k=14+Math.floor(r()*14);for(let i=0;i<k;i++){const [x,z]=at(.12+r()*.76,.1+r()*.8);bales.push({x,y:y(x,z)+.022,z,sx:.024,sy:.034,sz:.024,rx:Math.PI/2,r:r()*6.28,c:r()<.5?'#d9c27c':'#ccb46d'});}}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(col,4));geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,std({vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));mesh.receiveShadow=true;mesh.name='Farm fields';scene.add(mesh);
  instances(scene,OAK,hedges,{cast:false,material:std({flatShading:true})});instances(scene,ROUND,trees,{material:std({flatShading:true})});instances(scene,new THREE.CylinderGeometry(.65,1,1,5),trunks,{cast:false});instances(scene,new THREE.CylinderGeometry(1,1,1,10),bales);
  return {plots:plots.length};
}
