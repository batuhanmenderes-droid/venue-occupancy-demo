import { rockPixels, size as rockSize } from './rock-texture.js';
import * as THREE from 'three';
import { pierLanding } from './yachts.js';
import { applySculpt } from './terrain-sculpt.js';
import { CLOUD_GLSL, cloudUniforms } from './clouds.js';
import { installWind, setWindAttribute, windDepthMaterial, windUniforms } from './wind.js';
import { DISC, WIDTH, DEPTH, worldUV, toWorld, noise, fbm, randomSeed, AVENUE_HIGHWAY, AVENUE_ROWS, offsetLine, inDeltaMarsh, inAkyakaBankClear, westCoastWarp, gokceStream, streamBounds, GOKCE_LINES } from './geo.js';

const C = hex => new THREE.Color(hex);
// Kite beach (Kitebeach Akyaka, south of the town): a stretch of open sand along the shore with no reeds, trees or
// bushes, where the kite schools stand. 1 = sand, fading out over the ellipse's outer quarter and inland.
const [KITE_X,KITE_Z]=toWorld(28.3294399,37.037453);
// MOY Beach (Akyaka'nın batısı): kayalık yar burada alçalıp kumsala döner.
const MOY_X=-35,MOY_Z=-17.2;
// Akyaka Halk Plajı: the sand spit on the Azmak mouth's west bank, joined to the town (geo.js LANDFILL).
const HALK_X=-10.95,HALK_Z=-16.75;
// The pier now starts at the halk plajı cape's tip and points west; the sand right round its root stands ~2 m high
// (rising from the waterline), the rest of the beach is level with the water.
export const HALK_PIER={x:-10.55,z:-16.3};
// The beach's low sand stands a little (~50 cm) above the water; ~2 m round the pier's root.
function halkPierBank(x,z,signed){const h=((x-HALK_X)/.95)**2+((z-HALK_Z)/1.75)**2,low=h>=1?0:.008*(1-smooth(.5,1,h));
  return Math.max(low*smooth(0,.05,signed),.027*(1-smooth(.28,.7,Math.hypot(x-HALK_PIER.x,z-HALK_PIER.z)))*smooth(0,.1,signed));}
// The Azmak delta meadow east of the mouth (between the Azmak, its branch and the sea) lies flat ~20 cm above the water.
// The Azmak delta meadow (round the reed marsh, then on northeast along the Azmak's branch toward İnişdibi) is brought
// down to the level of its lowest stretch (~.12), rising to it smoothly from the water over ~250 m.
// The Akyaka–Azmak area drawn from the real elevation data (2026-12-11), easing into the rest of the map over ~100 m.
function realArea(x,z){return smooth(-17,-16,x)*(1-smooth(3,4,x))*smooth(-30,-29,z)*(1-smooth(-12,-11,z));}
function deltaMeadow(x,z){const east=mix(3.2,7.5,smooth(-19,-22.5,z));return smooth(-9.8,-9.2,x)*(1-smooth(east,east+2.2,x))*(1-smooth(-12.5,-10.5,z))*smooth(-26.2,-25,z);}
// Water depths (world units; ~.0136 ≈ 1 m, exaggerated): the sea is the deepest, the Azmak ~3.3 m, the reed marsh ~30 cm,
// each easing into the next: the Azmak deepens into the sea over its mouth, the marsh shelves down into the Azmak.
const WATER_Y=-.015;  // the water plane's height (waterMesh)
const AZMAK_BED=WATER_Y-.2,  /* 2026-12-12: deeper, ~5 m (was -.12) */MARSH_BED=WATER_Y+.0012;  // 2026-12-11: just above the water plane, so no mirroring surface under the reeds; the
// bed is painted the shallow water's colour (marshBed), and the water shows where it shelves into the Azmak
  // the Azmak ~3.2 m deep (deepened 2026-12-11), the marsh bed level with the water surface
function waterBed(x,z,sea){
  if(x<-12.5||x>9||z<-28||z>-15.5)return sea;
  const river=smooth(-15.8,-18.2,z)*smooth(-12.4,-11.2,x);  // inland of the mouth
  let bed=mix(sea,Math.max(sea,AZMAK_BED),river);
  if(x>-10.6&&x<-1.2&&z>-25.2&&z<-12){let m=0;for(const [dx,dz] of [[0,0],[.35,0],[-.35,0],[0,.35],[0,-.35],[.25,.25],[-.25,.25],[.25,-.25],[-.25,-.25]])m+=inDeltaMarsh(x+dx,z+dz)?1:0;
    bed=mix(bed,MARSH_BED,smooth(0,1,m/9));}
  return bed;
}
// ...with its relief made stronger: the low ground sinks to near sea level, the rises stand ~25% higher.
function deltaRelief(h,signed){const t=smooth(.12,.42,h);return mix(.004,Math.max(h*1.25,.12),t)*smooth(.02,1.2,signed)+.002;}
function moyArea(x,z){const e=((x-MOY_X)/2.6)**2+((z-MOY_Z)/1.7)**2,h=((x-HALK_X)/.95)**2+((z-HALK_Z)/1.75)**2;return Math.max(e>=1?0:1-smooth(.45,1,e),h>=1?0:1-smooth(.5,1,h));}
export function moyBeach(field,x,z){const w=moyArea(x,z);if(!w)return 0;const c=field.shoreDistance?field.shoreDistance(x,z):field.distance(x,z);return w*(1-smooth(.9,1.8,c));}
export function kiteBeach(field,x,z){const e=((x-KITE_X)/2.6)**2+((z-KITE_Z)/4.2)**2;if(e>=1)return 0;const c=field.shoreDistance?field.shoreDistance(x,z):field.distance(x,z);return (1-smooth(.5,1,e))*(1-smooth(1.5,2.6,c));}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,v)=>{let x=clamp((v-a)/(b-a),0,1);return x*x*(3-2*x);};
export const terrainDaylight={value:1};
// The land's shoreline blend colour; main.js points it at the scene background so it follows day and night.
export const shoreTint={value:new THREE.Color('#bacbb2')};
const underwaterShallow={value:new THREE.Color('#9fd8cc')},underwaterDeep={value:new THREE.Color('#1f8f95')};
// Shared by the terrain and the water shader, so the three shore layers move together: on top the waves' foam runs up
// onto the land and dissolves, under it the water (see-through at the shore), at the bottom the land melting under it.
export const shoreUniforms={time:{value:0},foam:{value:new THREE.Color('#d7ebc3')},foamStrength:{value:1},landFoamCap:{value:.85},foamReach:{value:1},underwaterDepth:{value:.88},flowMap:{value:null},flowSpeed:{value:1},feather:{value:1},underwaterShallow,underwaterDeep};
// How high the land stands at the water's edge (world units; .034 ≈ 2–3 m, exaggerated). Applied when the field is built.
let shoreBank=.034;export function setShoreBank(v){shoreBank=v;}
// Kıyı yüksekliği her yerde aynı değil: kite sahili (Gökçe–Akyaka doğu kıyısı) suyla aynı düzeyde, sıfır; başka
// kıyılarda ayar değeri, geniş ölçekli gürültüyle ~0,25×–1,9× arasında değişir (alçak koylar, yüksek yarlar).
const BEACH_A=[-7.6,3.4],BEACH_AB=[-2.1,-18.6];  // Gökçe sahilinden (güneyde) Azmak ağzına
function bankAt(x,z){const ab2=BEACH_AB[0]**2+BEACH_AB[1]**2,t=Math.max(0,Math.min(1,((x-BEACH_A[0])*BEACH_AB[0]+(z-BEACH_A[1])*BEACH_AB[1])/ab2));
  const d=Math.hypot(x-BEACH_A[0]-BEACH_AB[0]*t,z-BEACH_A[1]-BEACH_AB[1]*t),beach=(1-smooth(2.2,5.5,d));
  const n=fbm(x*.28+3.1,z*.28-7.4),uneven=.25+1.65*Math.pow(smooth(.25,.75,n),1.3);
  return Math.max(.004,shoreBank*uneven*(1-beach)*(1-moyArea(x,z)));}
// Akyaka'nın batı kıyısı (iskeleden MOY Beach'e, kaya dokulu yar): iskelenin yanı (Akyaka) normal yükseklikte; batıda
// kıyı yarı ~1,5× yükselir, MOY Beach'ten önce eski seviyesine iner; MOY Beach'ten hemen önce kıyıda küçük, daha yüksek bir tepe.
const WEST_SHORE=[-12.5,-35],MOY_HILL=[-30.6,-18.3];
function westCliff(x,z,signed){
  if(z<-23||z>-12)return 0;const t=(x-WEST_SHORE[0])/(WEST_SHORE[1]-WEST_SHORE[0]);if(t<-.05||t>1)return 0;
  return .55*smooth(.14,.28,t)*(1-smooth(.45,.78,t))*(1-smooth(.35,1.3,signed));
}
function moyHill(x,z){const d2=((x-MOY_HILL[0])/1.05)**2+((z-MOY_HILL[1])/.8)**2;return d2>9?0:.42*Math.exp(-d2*1.6);}


// Polygonal land (2026-12-20): the whole ground is one mesh of flat facets of one size, 3 grid cells (~42 m) across, right
// up to the bank. Only the blocks the waterline's steep bank runs through, and the stream beds, keep the grid's own cells,
// smoothly lit, so the shore follows the coast's curve (so does ground touched by the studio's terrain brush). Every
// lookup uses the same heights, so houses, trees, roads and cars stand on exactly the surface that is drawn.
// Each block's diagonal follows the ground's own ridge or valley. split, per block: 0 fine, 1 split b–c, 2 split a–d.
const FACET=3,BANK_CELLS=1.4,BED=1.6;  // facet size and the bank's width in grid cells; how far out the bed stays fine (in 100 m)
function facetLand(heights,unsculpted,nx,nz,stride,signed){
  const n=FACET,bank=BANK_CELLS*WIDTH/nx,bx=Math.ceil(nx/n),bz=Math.ceil(nz/n),split=new Uint8Array(bx*bz);
  for(let bj=0;bj<bz;bj++)for(let bi=0;bi<bx;bi++){const i0=bi*n,j0=bj*n;if(i0+n>nx||j0+n>nz)continue;  // a cut-off block at the map's edge stays fine
    let fine=false;for(let j=0;j<=n&&!fine;j++)for(let i=0;i<=n;i++){const k=(j0+j)*stride+i0+i,sd=signed(k);if((sd<bank&&sd>-BED)||heights[k]!==unsculpted[k]){fine=true;break;}}
    if(fine)continue;
    split[bj*bx+bi]=1;}
  // Corners: the block lattice, each moved by up to a third of a block so the facets come out irregular (on a plain
  // lattice the slopes showed as straight columns in the app, which always looks north). Corners of fine blocks stay.
  const cs=bx+1,corner=new Int32Array(cs*(bz+1)),J=Math.floor(n/3),at=(bi,bj)=>bi<0||bj<0||bi>=bx||bj>=bz?0:split[bj*bx+bi];
  for(let bj=0;bj<=bz;bj++)for(let bi=0;bi<=bx;bi++){let i=Math.min(nx,bi*n),j=Math.min(nz,bj*n);
    if(at(bi,bj)&&at(bi-1,bj)&&at(bi,bj-1)&&at(bi-1,bj-1)){const h=Math.sin(bi*127.1+bj*311.7)*43758.5453,g=Math.sin(bi*269.5+bj*183.3)*43758.5453;i+=Math.round((h-Math.floor(h))*2*J-J);j+=Math.round((g-Math.floor(g))*2*J-J);}
    corner[bj*cs+bi]=j*stride+i;}
  const cross=(a,b,c)=>{const ax=a%stride,ay=(a-ax)/stride,bx_=b%stride,by=(b-bx_)/stride,cx=c%stride,cy=(c-cx)/stride;return (bx_-ax)*(cy-ay)-(by-ay)*(cx-ax);};
  // how far the ground lies from the straight line between two corners
  const off=(a,b)=>{const ax=a%stride,ay=(a-ax)/stride,ex=b%stride-ax,ey=Math.floor(b/stride)-ay;let sum=0;for(let t=1;t<n;t++)sum+=Math.abs(heights[a]+(heights[b]-heights[a])*t/n-heights[Math.round(ay+ey*t/n)*stride+Math.round(ax+ex*t/n)]);return sum;};
  for(let bj=0;bj<bz;bj++)for(let bi=0;bi<bx;bi++){const o=bj*bx+bi;if(!split[o])continue;const q=bj*cs+bi,a=corner[q],b=corner[q+1],c=corner[q+cs],d=corner[q+cs+1];
    const bc=cross(a,b,c)>0&&cross(b,d,c)>0,ad=cross(a,d,c)>0&&cross(a,b,d)>0;  // which diagonals keep both triangles the right way up
    split[o]=ad&&(!bc||off(a,d)<off(b,c))?2:1;}
  const facets={n,bx,bz,cs,split,corner};
  const flat=Float32Array.from(heights);
  for(let bj=0;bj<bz;bj++)for(let bi=0;bi<bx;bi++)for(const [a,b,c] of facetTriangles(facets,bi,bj)){
    const ax=a%stride,ay=(a-ax)/stride,bxx=b%stride,by=(b-bxx)/stride,cx=c%stride,cy=(c-cx)/stride,area=(bxx-ax)*(cy-ay)-(by-ay)*(cx-ax);
    for(let j=Math.min(ay,by,cy);j<=Math.max(ay,by,cy);j++)for(let i=Math.min(ax,bxx,cx);i<=Math.max(ax,bxx,cx);i++){
      const v=((i-ax)*(cy-ay)-(j-ay)*(cx-ax))/area,w=((bxx-ax)*(j-ay)-(by-ay)*(i-ax))/area;if(v<-1e-9||w<-1e-9||v+w>1+1e-9)continue;
      flat[j*stride+i]=heights[a]+(heights[b]-heights[a])*v+(heights[c]-heights[a])*w;}}
  heights.set(flat);return facets;
}
// A facet block's two triangles, as grid points in the order a b c (right way up in the grid's own x–z plane).
function facetTriangles(F,bi,bj){const s=F.split[bj*F.bx+bi];if(!s)return [];const q=bj*F.cs+bi,a=F.corner[q],b=F.corner[q+1],c=F.corner[q+F.cs],d=F.corner[q+F.cs+1];
  return s===1?[[a,b,c],[b,d,c]]:[[a,d,c],[a,b,d]];}
// The facets' exact height at a grid position; null where the mesh is fine.
function facetHeight(F,heights,stride,fx,fz){const bi=Math.min(F.bx-1,Math.floor(fx/F.n)),bj=Math.min(F.bz-1,Math.floor(fz/F.n));if(!F.split[bj*F.bx+bi])return null;
  for(const [ox,oz] of FACET_NEAR){const x=bi+ox,z=bj+oz;if(x<0||z<0||x>=F.bx||z>=F.bz)continue;
    for(const [a,b,c] of facetTriangles(F,x,z)){const ax=a%stride,ay=(a-ax)/stride,bx=b%stride-ax,by=Math.floor(b/stride)-ay,cx=c%stride-ax,cy=Math.floor(c/stride)-ay,area=bx*cy-by*cx,px=fx-ax,py=fz-ay;
      const v=(px*cy-py*cx)/area,w=(bx*py-by*px)/area;if(v>=-1e-6&&w>=-1e-6&&v+w<=1+1e-6)return heights[a]+(heights[b]-heights[a])*v+(heights[c]-heights[a])*w;}}
  return null;}
const FACET_NEAR=[[0,0],[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]];
// The triangles: fine cells as they were, one pair per facet block. Where a facet block meets a fine one, its edge takes
// the fine mesh's points, so there is no crack between them.
function terrainIndex(field){
  const {nx,nz,stride,facets:{n,bx,bz,cs,split,corner}}=field,out=[],at=(bi,bj)=>bi<0||bj<0||bi>=bx||bj>=bz?1:split[bj*bx+bi];
  // triangle r,s,t whose sides r–s and r–t may carry extra points: strips between the two sides, away from r
  const wedge=(r,s,t,ds,dt,cutS,cutT)=>{const S=[],T=[];for(let i=1;i<n;i++){if(cutS)S.push(r+ds*i);if(cutT)T.push(r+dt*i);}S.push(s);T.push(t);
    if(S.length===T.length){let ps=r,pt=r;for(let i=0;i<S.length;i++){out.push(ps,S[i],T[i]);if(i)out.push(ps,T[i],pt);ps=S[i];pt=T[i];}}
    else if(cutS){let ps=r;for(const q of S){out.push(ps,q,t);ps=q;}}
    else{let pt=r;for(const q of T){out.push(pt,s,q);pt=q;}}};
  for(let bj=0;bj<bz;bj++)for(let bi=0;bi<bx;bi++){const s=split[bj*bx+bi],i0=bi*n,j0=bj*n;
    if(!s){for(let j=j0;j<Math.min(nz,j0+n);j++)for(let i=i0;i<Math.min(nx,i0+n);i++){const a=j*stride+i,b=a+1,c=a+stride,d=c+1;out.push(a,c,b,b,c,d);}continue;}
    const q=bj*cs+bi,a=corner[q],b=corner[q+1],c=corner[q+cs],d=corner[q+cs+1],N=!at(bi,bj-1),S=!at(bi,bj+1),W=!at(bi-1,bj),E=!at(bi+1,bj);
    if(s===1){wedge(a,c,b,stride,1,W,N);wedge(d,b,c,-stride,-1,E,S);}
    else{wedge(c,d,a,1,-stride,S,W);wedge(b,a,d,-1,stride,N,E);}}
  return new Uint32Array(out);
}

// A single high-resolution heightfield is shared by terrain, shorelines, roads and
// every prop. Elevation is exaggerated artistically, but coordinates never drift.
export function makeField(dem, geo, resolution=340) {
  const nx=resolution,nz=Math.round(resolution*DEPTH/WIDTH),count=(nx+1)*(nz+1),stride=nx+1;
  const heights=new Float32Array(count), raw=new Float32Array(count), water=new Uint8Array(count),forest=new Uint8Array(count),wetland=new Uint8Array(count);
  const xAt=i=>(i/nx-.5)*WIDTH,zAt=j=>(j/nz-.5)*DEPTH;
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
    const k=j*stride+i,x=xAt(i),z=zAt(j),h=dem.sample(x,z-westCoastWarp(x,z));  // Akyaka's west coast carried out (geo.js)
    raw[k]=Math.max(0,Number.isFinite(h)?h:0);water[k]=geo.water(x,z)?1:0;forest[k]=geo.forest(x,z)?1:0;wetland[k]=geo.wetland(x,z)?1:0;
  }
  // Distance fields make beaches, shallow turquoise lagoons and reeds follow coastlines.
  function distance(target){
    const d=new Float32Array(count);for(let k=0;k<count;k++)d[k]=water[k]===target?0:10000;
    for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const k=j*stride+i;if(i)d[k]=Math.min(d[k],d[k-1]+1);if(j)d[k]=Math.min(d[k],d[k-stride]+1);if(i&&j)d[k]=Math.min(d[k],d[k-stride-1]+1.414);}
    for(let j=nz;j>=0;j--)for(let i=nx;i>=0;i--){const k=j*stride+i;if(i<nx)d[k]=Math.min(d[k],d[k+1]+1);if(j<nz)d[k]=Math.min(d[k],d[k+stride]+1);if(i<nx&&j<nz)d[k]=Math.min(d[k],d[k+stride+1]+1.414);}
    return d;
  }
  // Signed geography replaces both distance transforms in the full map.
  const coast=geo.signedDistance?new Float32Array(count):distance(1);
  const offshore=geo.signedDistance?new Float32Array(count):distance(0),spacing=WIDTH/nx;
  const bankCap=Math.max(.004,shoreBank*1.9)*1.55+.43,signedAt=new Float32Array(count);  // bankAt's most (uneven ≤ 1.9) × the west cliff's + the MOY hill's
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
    const k=j*stride+i,x=xAt(i),z=zAt(j);
    const signed=geo.signedDistance?geo.signedDistance(x,z):(water[k]?-offshore[k]:coast[k])*spacing;
    coast[k]=Math.max(0,signed/spacing);offshore[k]=Math.max(0,-signed/spacing);signedAt[k]=signed;
    if(water[k])heights[k]=waterBed(x,z,Math.max(-1.6,Math.min(-.024,signed*.55-.025)));
    else {
      const h=raw[k]*.0235; // approximately 2.35× vertical exaggeration (was 1.55×; 2026-12-21: hills and valleys stronger)
      const shore=smooth(0,.58,Math.max(0,signed));
      // The coast sits a little above the water (about 2–3 m, exaggerated) so every shore reads as a low bank that then
      // runs down under the water; never flooded by minor DEM registration errors.
      // Inland, above the highest bank the shore floor can reach, the floor changes nothing: skip its noise.
      if(shore>=1&&h>=bankCap)heights[k]=h;
      else{const bank=bankAt(x,z)*(1+westCliff(x,z,signed))+moyHill(x,z)*(1-smooth(1.4,2.4,signed));heights[k]=Math.max(bank,mix(Math.min(h,Math.max(bank,signed*.54+bank-.004)),h,shore));}
      heights[k]=Math.max(heights[k],halkPierBank(x,z,signed));
      const dm=deltaMeadow(x,z);if(dm>0)heights[k]=mix(heights[k],deltaRelief(heights[k],signed),dm);
      // Levees: like the stream banks round Gökçe, the Azmak's banks stand as low ridges (~2.5 m) right at the water,
      // falling back to the meadow behind them; not round the reed marsh, which shelves gently into the land.
      // ...also along its northern stretch up to İnişdibi, on both banks, and on the Akyaka (west) bank down to the mouth.
      const lw=Math.max(dm,smooth(-7.5,-5.5,x)*(1-smooth(7.5,9.5,x))*smooth(-28.2,-27.2,z)*(1-smooth(-22.4,-21.2,z)),smooth(-12.2,-11.4,x)*(1-smooth(-7.5,-6.5,x))*smooth(-27,-26,z)*(1-smooth(-17.8,-17,z)));
      if(lw>0&&signed<1){let nearMarsh=0;for(const [ox,oz] of [[0,0],[.5,0],[-.5,0],[0,.5],[0,-.5]])if(inDeltaMarsh(x+ox,z+oz))nearMarsh=1;
        if(!nearMarsh)heights[k]=Math.max(heights[k],.034*smooth(0,.09,signed)*(1-smooth(.28,.85,signed))*lw*(.75+.5*fbm(x*.7,z*.7)));}
      if(raw[k]>4)heights[k]+=Math.max(0,fbm(x*.55,z*.55)-.45)*.14*shore*(1-dm);
      // Akyaka, the Azmak and its delta follow the real elevation data (30 m DEM, same 2.35× scale as everywhere):
      // none of the artistic shore floor, meadow shaping or levees there, only a ~1.3 m bank at the water's edge.
      const ra=realArea(x,z);if(ra>0)heights[k]=mix(heights[k],Math.max(h,halkPierBank(x,z,signed),.02*(1-smooth(0,.4,signed))),ra);
      // The reed marsh's ground sits ~30 cm lower than the land round it (2026-12-11), easing in over ~35 m.
      if(x>-11&&x<-3.5&&z>-25.5&&z<-11.5){let m=0;for(const [ox,oz] of [[0,0],[.35,0],[-.35,0],[0,.35],[0,-.35],[.25,.25],[-.25,.25],[.25,-.25],[-.25,-.25]])m+=inDeltaMarsh(x+ox,z+oz)?1:0;
        if(m)heights[k]=Math.max(WATER_Y+.0015,heights[k]-.0047*smooth(0,1,m/9));}
    }
  }
  // Soften the step at every water's edge (2026-12-12): the bed under the water and the bank above it met between two
  // grid points, so the bank stood as a cliff whose top and foot zigzagged along the grid's triangles (worst along the
  // narrow streams). Two smoothing passes over a band ~2 cells either side turn it into an even slope.
  for(let pass=0;pass<3;pass++){const src=Float32Array.from(heights);
    for(let j=1;j<nz;j++)for(let i=1;i<nx;i++){const k=j*stride+i,sd=signedAt[k];if(sd<-.3||sd>.3)continue;
      let sum=0,wsum=0;for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){const w=a||b?(a&&b?.5:1):2;sum+=src[k+b*stride+a]*w;wsum+=w;}
      const t=.75*(1-smooth(.18,.3,Math.abs(sd)));let v=mix(src[k],sum/wsum,t);
      v=water[k]?Math.min(v,WATER_Y-.003):Math.max(v,WATER_Y+.0015);heights[k]=v;}}
  // The Azmak stands apart from the land (2026-12-12): its banks rise ~2.5 m higher, straight up from the water within
  // about one grid cell, and the water drops off deeper right at the edge, so the river reads as cut into the ground.
  // Not round the reed marsh, which keeps shelving gently into the water.
  for(let j=1;j<nz;j++){const z=zAt(j);if(z<-28.5||z>-15)continue;
    for(let i=1;i<nx;i++){const x=xAt(i);if(x<-12.6||x>9.5)continue;const k=j*stride+i,sd=signedAt[k];if(sd<-.3||sd>.55)continue;
      const az=smooth(-15.6,-17.6,z)*smooth(-12.4,-11.4,x);if(az<=0)continue;
      let marsh=0;for(const [ox,oz] of [[0,0],[.12,0],[-.12,0],[0,.12],[0,-.12]])if(inDeltaMarsh(x+ox,z+oz))marsh=1;  /* tight: the marsh across the narrow river must not cancel this bank */if(marsh)continue;
      if(water[k])heights[k]=Math.min(heights[k],mix(heights[k],WATER_Y-.13,az*(1-smooth(.1,.3,-sd))));
      else heights[k]+=.06*az*smooth(-.02,.1,sd)*(1-smooth(.3,.55,sd));  /* ~4.4 m above the water */}}
  // Round waterline (2026-12-16). The rock banks and cliffs rose from the water to their full height within about one
  // grid cell, a step; a step drawn across a grid of triangles zigzags, so the rock–water edge (its foot and its top)
  // ran as triangular teeth. Now every shore takes one rounded profile measured from the coastline: the bank leaves the
  // water steeply and rounds over to its own height ~2.5 cells inland, and the bed shelves down over ~1.5 cells, so every
  // height line on the bank follows the coast's curve. The distance to the coast is the geography's signed distance
  // eased over ~1 cell (it comes from a pixel grid about as coarse as this one, so its own steps would show as bumps).
  // On top of that, every vertex within half a cell of the coast slides onto it at the water's height (addTerrain moves
  // the mesh by shoreShift; heights and every lookup stay on the grid), so the waterline itself runs through a chain of
  // vertices on the curve. Each grid row and column the coast crosses has such a vertex, so the chain never breaks.
  const shoreShift=geo.signedDistance?new Float32Array(count*2):null;
  if(shoreShift){const R=2.5*spacing,Rw=1.5*spacing,reach=.5*spacing,dz=DEPTH/nz,src=Float32Array.from(heights),S=Float32Array.from(signedAt);
    for(let pass=0;pass<3;pass++){const P=Float32Array.from(S);
      for(let j=1;j<nz;j++)for(let i=1;i<nx;i++){const k=j*stride+i;if(Math.abs(P[k])>6*spacing)continue;
        S[k]=(4*P[k]+2*(P[k-1]+P[k+1]+P[k-stride]+P[k+stride])+P[k-stride-1]+P[k-stride+1]+P[k+stride-1]+P[k+stride+1])/16;}}
    const lerpGrid=(F,x,z)=>{const fx=clamp((x/WIDTH+.5)*nx,0,nx),fz=clamp((z/DEPTH+.5)*nz,0,nz),i=Math.min(nx-1,Math.floor(fx)),j=Math.min(nz-1,Math.floor(fz)),p=fx-i,q=fz-j,k=j*stride+i;
      return mix(mix(F[k],F[k+1],p),mix(F[k+stride],F[k+stride+1],p),q);};
    for(let j=2;j<nz-1;j++)for(let i=2;i<nx-1;i++){const k=j*stride+i,sd=S[k];if(sd>=R||sd<=-Rw)continue;
      const x0=xAt(i),z0=zAt(j),gx=(S[k+1]-S[k-1])/(2*spacing),gz=(S[k+stride]-S[k-stride])/(2*dz),gl=Math.hypot(gx,gz);if(gl<.2)continue;
      if(sd>=0){const reachIn=R-sd,top=Math.max(WATER_Y+.004,lerpGrid(src,x0+gx/gl*reachIn,z0+gz/gl*reachIn)),t=sd/R;heights[k]=WATER_Y+(top-WATER_Y)*t*(2-t);}  // steep at the water, rounding over at the top (a steeper face is finer than the grid and zigzags again)
      else{const reachOut=Rw+sd,bed=Math.min(WATER_Y-.004,lerpGrid(src,x0-gx/gl*reachOut,z0-gz/gl*reachOut)),t=-sd/Rw;heights[k]=WATER_Y-(WATER_Y-bed)*t*(2-t);}
      if(Math.abs(sd)>reach)continue;
      let x=x0,z=z0;for(let step=0;step<3;step++){const d=lerpGrid(S,x,z),hx=(lerpGrid(S,x+spacing,z)-lerpGrid(S,x-spacing,z))/(2*spacing),hz=(lerpGrid(S,x,z+dz)-lerpGrid(S,x,z-dz))/(2*dz),g2=hx*hx+hz*hz;if(g2<.04)break;x-=d*hx/g2;z-=d*hz/g2;}
      const ox=x-x0,oz=z-z0;if(ox*ox+oz*oz>(.75*spacing)**2||Math.abs(lerpGrid(S,x,z))>.08*spacing)continue;  // a pinched spot (a channel narrower than a cell): leave it
      shoreShift[k*2]=ox;shoreShift[k*2+1]=oz;heights[k]=WATER_Y;}}
  const unsculpted=Float32Array.from(heights);
  applySculpt(heights,nx,nz,stride,xAt,zAt,WIDTH,DEPTH);  // the studio's terrain brush (terrain-sculpt.js)
  const facets=facetLand(heights,unsculpted,nx,nz,stride,k=>geo.signedDistance?signedAt[k]:(coast[k]-offshore[k])*spacing);
  function sample(field,x,z,nearest=false){const [u,v]=worldUV(x,z),fx=clamp(u*nx,0,nx),fz=clamp(v*nz,0,nz),i=Math.floor(fx),j=Math.floor(fz),i2=Math.min(nx,i+1),j2=Math.min(nz,j+1);if(nearest)return field[Math.round(fz)*stride+Math.round(fx)];const p=fx-i,q=fz-j;return mix(mix(field[j*stride+i],field[j*stride+i2],p),mix(field[j2*stride+i],field[j2*stride+i2],p),q);}
  const height=(x,z)=>sample(heights,x,z);
  return {nx,nz,stride,count,heights,facets,raw,water,shoreShift,forest,wetland,coast,offshore,xAt,zAt,height,elevation:(x,z)=>sample(raw,x,z),isWater:(x,z)=>geo.water(x,z),isForest:(x,z)=>!!sample(forest,x,z,true),isWetland:(x,z)=>!!sample(wetland,x,z,true),shoreDistance:(x,z)=>geo.signedDistance?geo.signedDistance(x,z):(sample(coast,x,z)-sample(offshore,x,z))*spacing,distance:(x,z)=>geo.signedDistance?Math.max(0,geo.signedDistance(x,z)/spacing):sample(coast,x,z),slope:(x,z)=>Math.hypot(height(x+.35,z)-height(x-.35,z),height(x,z+.35)-height(x,z-.35))/.7};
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

// Lawn detail from a black-and-white grass photo (data/grass-detail.jpg, 512 px), multiplied into the terrain's own
// biome colour by the shader, so grass keeps its tint by day and night. It is loaded once; until then (and if it
// fails) the texture is a flat mid-grey. On load: levels set to the same mean brightness as before, and the tile
// made seamless by cross-fading it with a half-offset copy of itself. One-time 512² pass, no per-frame cost.
function grassDetailTexture(){
  const n=512,canvas=document.createElement('canvas');canvas.width=canvas.height=n;const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='rgb(184,184,184)';ctx.fillRect(0,0,n,n);
  const tex=new THREE.CanvasTexture(canvas);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.colorSpace=THREE.NoColorSpace;tex.anisotropy=8;
  const image=new Image();image.onload=()=>{
    ctx.drawImage(image,0,0,n,n);const src=ctx.getImageData(0,0,n,n).data,out=ctx.createImageData(n,n),d=out.data;
    let sum=0,sq=0;for(let i=0;i<src.length;i+=4){sum+=src[i];sq+=src[i]*src[i];}const count=src.length/4,mean=sum/count,sd=Math.sqrt(Math.max(1,sq/count-mean*mean));
    const level=v=>clamp(.72+(v-mean)/sd*.13,0,1);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      // Weight towards the half-offset copy near the tile edges, so opposite edges match.
      const wx=Math.abs(x/(n-1)*2-1),wy=Math.abs(y/(n-1)*2-1),w=smooth(.55,1,Math.max(wx,wy));
      const v=level(src[(y*n+x)*4])*(1-w)+level(src[(((y+n/2)%n)*n+(x+n/2)%n)*4])*w,k=(y*n+x)*4;
      d[k]=d[k+1]=d[k+2]=Math.round(v*255);d[k+3]=255;
    }
    ctx.putImageData(out,0,0);tex.needsUpdate=true;
  };
  image.src=new URL('./data/grass-detail.jpg',import.meta.url).href;
  return tex;
}

// Tileable limestone: irregular rock faces, mineral bands and thin dark fissures.
// Triplanar sampling below lets the same paint follow vertical cliffs without stretching.
// Arnavut kaldırımı (cobbled "Roman road") for every road except the highways: one small tiling texture of
// rounded, irregular stones with dark joints, mapped by world position. Made once; no extra layer.
let cobbleTex=null;
function cobbleTexture(){
  if(cobbleTex)return cobbleTex;
  const n=256,grid=5,canvas=document.createElement('canvas');canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d'),img=ctx.createImageData(n,n),r=randomSeed(52817),cells=Array.from({length:grid*grid},()=>({x:.2+r()*.6,y:.2+r()*.6,tone:r(),warm:r()}));
  const wrap=v=>((v%grid)+grid)%grid;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const px=x/n*grid,py=y/n*grid,ix=Math.floor(px),iy=Math.floor(py);let first=100,second=100,cell=cells[0];
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const cx=ix+dx,cy=iy+dy,c=cells[wrap(cy)*grid+wrap(cx)],dd=(px-cx-c.x)**2+(py-cy-c.y)**2;if(dd<first){second=first;first=dd;cell=c;}else if(dd<second)second=dd;}
    const edge=Math.sqrt(second)-Math.sqrt(first),joint=1-smooth(.02,.08,edge),dome=smooth(.0,.4,edge);
    // Grey limestone setts, lightly domed, in pale grey joints: reads as a grey stone road from afar, not a dark one.
    const v=clamp((.84+(cell.tone-.5)*.22)*(.86+.14*dome)*(1-joint*.32)+(r()-.5)*.035,.3,1),i=(y*n+x)*4;
    img.data[i]=Math.round(v*(238+cell.warm*8));img.data[i+1]=Math.round(v*(236+cell.warm*4));img.data[i+2]=Math.round(v*(230-cell.warm*6));img.data[i+3]=255;
  }
  ctx.putImageData(img,0,0);cobbleTex=new THREE.CanvasTexture(canvas);cobbleTex.wrapS=cobbleTex.wrapT=THREE.RepeatWrapping;cobbleTex.colorSpace=THREE.SRGBColorSpace;cobbleTex.anisotropy=8;return cobbleTex;
}
const COBBLE_TILE=.12;  // one texture tile = 12 m, 5 stones across

let rockImage,rockMap;
export function prepareRock(){
  if(rockImage||!globalThis.Worker)return Promise.resolve();
  return new Promise(resolve=>{
    let worker,timer;
    function finish(image){
      clearTimeout(timer);
      worker?.terminate();
      rockImage=image;
      resolve();
    }
    try {
      worker=new Worker(new URL('./rock-texture.js',import.meta.url),{type:'module'});
      worker.onmessage=e=>finish(e.data);
      worker.onerror=()=>finish(null);
      timer=setTimeout(()=>finish(null),1500);
    } catch {finish(null);}
  });
}
function rockDetailTexture(){
  if(rockMap)return rockMap;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=rockSize;
  canvas.getContext('2d').putImageData(rockImage||rockPixels(),0,0);
  rockImage=null;
  rockMap=new THREE.CanvasTexture(canvas);
  rockMap.wrapS=rockMap.wrapT=THREE.RepeatWrapping;
  rockMap.colorSpace=THREE.NoColorSpace;rockMap.anisotropy=8;
  return rockMap;
}

export function makeShoreTexture(geo){const tex=new THREE.CanvasTexture(geo.waterCanvas);tex.flipY=false;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;return tex;}

export function addTerrain(scene,field,shoreTexture) {
  const {nx,nz,stride,count,heights,water,coast,raw,forest,wetland,xAt,zAt}=field;
  const vertices=new Float32Array(count*3),colors=new Float32Array(count*3),dayColors=new Float32Array(count*3),uvs=new Float32Array(count*2),grassWeights=new Float32Array(count),rockWeights=new Float32Array(count),indices=terrainIndex(field);
  // Only the points the triangles use need colours and weights; faceted is 1 where the land is cut into flat facets.
  const used=new Uint8Array(count),faceted=new Float32Array(count).fill(1);for(const k of indices)used[k]=1;
  {const {n,bx,bz,split}=field.facets;for(let bj=0;bj<bz;bj++)for(let bi=0;bi<bx;bi++)if(!split[bj*bx+bi])for(let j=bj*n;j<=Math.min(nz,bj*n+n);j++)for(let i=bi*n;i<=Math.min(nx,bi*n+n);i++)faceted[j*stride+i]=0;}
  const pier=pierLanding(field),shoreStones=new Float32Array(count),shoreRockWeights=new Float32Array(count),azmakRock=new Float32Array(count);
  const meadow=C('#a9bd70'),olive=C('#79984d'),forestShade=C('#5f7945'),pineShade=C('#547340'),dry=C('#b5a975'),wet=C('#8d9d5f'),sand=C('#d7c18b'),limestone=C('#9d8b72'),rockDark=C('#74604a'),grass=new THREE.Color(),scratch=new THREE.Color();
  // Daylight reflects Akyaka's evergreen landscape. The old pigments remain
  // available unchanged for the restored night look.
  const greenMeadow=C('#86b96c'),greenOlive=C('#57934e'),greenForest=C('#477b47'),greenPine=C('#386746'),greenDry=C('#85ad69'),greenWet=C('#719b5b'),neutralSand=C('#c9c0a2'),neutralRock=C('#8a8580'),brownRock=C('#6e6258'),day=new THREE.Color(),dayScratch=new THREE.Color();
  // Soft edges: the forest, wetland and water masks are on/off per grid point, so their colours are blended through
  // blurred copies (about 60 m wide) instead of switching from one vertex to the next.
  const blur=(mask,r)=>{let a=Float32Array.from(mask),b=new Float32Array(count);const n=2*r+1;for(let pass=0;pass<2;pass++){for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){let sum=0;for(let t=-r;t<=r;t++)sum+=a[j*stride+Math.min(nx,Math.max(0,i+t))];b[j*stride+i]=sum/n;}for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){let sum=0;for(let t=-r;t<=r;t++)sum+=b[Math.min(nz,Math.max(0,j+t))*stride+i];a[j*stride+i]=sum/n;}}return a;};
  const forestSoft=blur(forest,2),wetSoft=blur(wetland,2);
  const bankGreen=C('#4c6a2c'),bedGreen=C('#3f5a24');  // the Azmak's and the Gökçe streams' banks, and the ground under their water
  const marshBed=new THREE.Color('#93c79c');  // the colour the shallow water itself shows, so the see-through marsh water reads as one even sheet
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
    const k=j*stride+i,x=xAt(i),z=zAt(j),y=heights[k],h=raw[k];vertices[k*3]=x;vertices[k*3+1]=y;vertices[k*3+2]=z;uvs[k*2]=i/nx;uvs[k*2+1]=j/nz;
    if(field.shoreShift){const dx=field.shoreShift[k*2],dz=field.shoreShift[k*2+1];if(dx||dz){vertices[k*3]+=dx;vertices[k*3+2]+=dz;uvs[k*2]+=dx/WIDTH;uvs[k*2+1]+=dz/DEPTH;}}  // the round waterline (makeField)
    if(!used[k])continue;
    if(pier)shoreRockWeights[k]=shoreRockAt(field,pier,x,z);
    // Every shore (2026-12-12; first only the Akyaka–Azmak banks): the same earth-toned shore texture where the land
    // meets the water, by its height: a raised bank is covered, a low beach (sand) and the reed marsh are left alone.
    // 2026-12-12: used more widely: a broader band along the water (~80 m), and further up where the bank is steep.
    if(!water[k]&&y<1.4&&shoreRockWeights[k]<=0){const bank=Math.abs(field.shoreDistance(x,z));
      if(bank<1.15&&(bank<.45||!inDeltaMarsh(x,z))){/* the reed marsh only at its very edge (the south Azmak bank) */let kb=kiteBeach(field,x,z);
        // The Gökçe stream mouths cut through the kite beach: along a stream (land again just across the water) the bank
        // takes the rock too; only the sand facing the open sea stays bare.
        if(kb>0){const e=.05,gx=field.shoreDistance(x+e,z)-field.shoreDistance(x-e,z),gz=field.shoreDistance(x,z+e)-field.shoreDistance(x,z-e),gl=Math.hypot(gx,gz)||1,r=bank+1.7;
          if(!field.isWater(x-gx/gl*r,z-gz/gl*r))kb=0;}
        const beach=Math.max(kb,moyBeach(field,x,z),moyArea(x,z));
        const near=1-smooth(.22,.8,bank),steep=smooth(.22,.55,field.slope(x,z))*(1-smooth(.7,1.15,bank));
        shoreRockWeights[k]=-Math.min(1,Math.max(near,steep))*smooth(-.014,.008,y)*(1-beach);}}  // negative: earth-toned (see the terrain shader)
    // The Azmak's raised banks (2026-12-12): rock all the way up the bank, wherever it stands above the water (the reed
    // marsh excepted), like the cut banks makeField raises there.
    let azGreen=0,azDark=0;
    if(z>-28.5&&z<-15&&x>-12.6&&x<9.5){const az=smooth(-15.6,-17.6,z)*smooth(-12.4,-11.4,x);
      if(az>0){const bank=Math.abs(field.shoreDistance(x,z));let marsh=0;if(water[k])marsh=inDeltaMarsh(x,z)?1:0;else if(y<.03)for(const [ox,oz] of [[0,0],[.12,0],[-.12,0],[0,.12],[0,-.12]])if(inDeltaMarsh(x+ox,z+oz))marsh=1;
        /* the reed marsh is low ground (or its own film of water): a raised bank inside its outline, e.g. the town bank the shifted Azmak left behind, still counts as bank */
        if(!water[k]&&bank<1.6){azGreen=az*smooth(.0,.05,bank);azDark=az*(1-smooth(.04,.3,bank));shoreRockWeights[k]*=1-az;}  // both banks, the reed side too: green, deepening toward the water, no sand
        if(!marsh){
          if(water[k]){shoreRockWeights[k]*=1-az;azmakRock[k]=az;azGreen=az;azDark=az;}  /* under the water too: the bank's dark green, no yellow earth stone showing through the clear edge */  /* azmakRock: only a flag now (the bed is drawn and keeps its stone under the water) */  // the submerged bank and the bed: the coast's stone all the way down
          else if(bank<1.6&&shoreRockWeights[k]<=0){shoreRockWeights[k]*=1-az;}  /* above the water the banks stay green, deepening toward the water (2026-12-12); the stone is only under the water */}}}  /* only the bank's lip is stone (below -1: the darker, finer Azmak rock); the land above it is green, no sand */
    // The Gökçe streams like the Azmak (2026-12-12): green banks deepening to dark green at the water, dark green under it, no earth-toned stone or sand.
    {const gk=gokceStream(x,z);if(gk>0){const bank=Math.abs(field.shoreDistance(x,z));
      if(water[k]){shoreRockWeights[k]*=1-gk;azGreen=Math.max(azGreen,gk);azDark=Math.max(azDark,gk);}
      else if(bank<1.6){shoreRockWeights[k]*=1-gk;azGreen=Math.max(azGreen,gk*smooth(.0,.05,bank));azDark=Math.max(azDark,gk*(1-smooth(.04,.3,bank)));}}}
    // The mountains' rock on two north shores (2026-12-21): the Azmak's town (north) bank and the gulf's north coast
    // from the pier west to Moy. A land vertex counts as a north shore when the water lies just south of it.
    // 2026-12-21: a narrow band right at the water (it no longer reaches past the shore roads), and on the gulf coast the
    // old photo shore texture is gone altogether, under the water too.
    let northRock=0;
    if(pier){const dx=x-pier.x,dz=z-pier.z,along=-.75*dx-.66*dz,radius=Math.hypot(dx,dz);
      if(along>.25&&radius<32){const region=smooth(.25,.55,along)*(1-smooth(29,32,radius))*(1-moyArea(x,z));shoreRockWeights[k]*=1-region;
        {const bank=Math.abs(field.shoreDistance(x,z));
          if(!water[k]&&y>-.01){if(bank<.5&&[.2,.45,.8].some(d=>field.isWater(x,z+d)))northRock=(1-smooth(.16,.42,bank))*region;}
          else if(bank<.45&&[.15,.35,.6].some(d=>!field.isWater(x,z-d)))northRock=(1-smooth(.2,.45,bank))*region;}}}  // and on down the bank under the water (2026-12-21)
    if(z>-28.5&&z<-15&&x>-12.6&&x<9.5&&!inDeltaMarsh(x,z)){const bank=Math.abs(field.shoreDistance(x,z)),dry=!water[k]&&y>-.01;
      if(bank<.4&&(dry?[.15,.35,.6].some(d=>field.isWater(x,z+d)):[.1,.25,.45].some(d=>!field.isWater(x,z-d))))northRock=Math.max(northRock,smooth(-15.6,-17.6,z)*smooth(-12.4,-11.4,x)*(1-smooth(.1,.3,bank)));}
    northRock=clamp(northRock*(.85+noise(x*1.3+4.1,z*1.3-2.7)*.3),0,1);
    if(northRock>0){azGreen*=1-northRock;azDark*=1-northRock;shoreRockWeights[k]*=1-northRock;}
    const bw=water[k]?0:Math.max(kiteBeach(field,x,z),moyBeach(field,x,z))*(1-azGreen),fw=Math.max(smooth(.15,.85,forestSoft[k]),smooth(95,125,h))*(1-bw),ww=smooth(.1,.8,wetSoft[k])*(1-bw);
    const macro=fbm(x*.115,z*.115),fine=fbm(x*.58,z*.58),slope=field.slope(x,z);
    grass.copy(meadow).lerp(olive,smooth(.25,.76,macro));
    day.copy(greenMeadow).lerp(greenOlive,smooth(.25,.76,macro));
    grass.lerp(forestShade,(smooth(.18,.78,macro)*.74+.16)*fw).lerp(pineShade,smooth(160,700,h)*.22*fw);
    day.lerp(greenForest,(smooth(.18,.78,macro)*.74+.16)*fw).lerp(greenPine,smooth(160,700,h)*.22*fw);
    grass.lerp(dry,smooth(.48,.79,macro)*.65*(1-fw)*(1-smooth(30,50,h)));
    day.lerp(greenDry,smooth(.48,.79,macro)*.65*(1-fw)*(1-smooth(30,50,h)));
    grass.lerp(wet,.65*ww);
    day.lerp(greenWet,.65*ww);
    const stone=Math.max(smooth(.28,.72,slope)*smooth(100,240,h)*(.8+fine*.2),northRock);
    scratch.copy(limestone).lerp(rockDark,noise(x*.37,z*.32)*.63);grass.lerp(scratch,stone);
    dayScratch.copy(neutralRock).lerp(brownRock,noise(x*.37,z*.32)*.63);day.lerp(dayScratch,stone);
    if(!water[k]&&coast[k]<3.4)grass.lerp(sand,(1-smooth(.6,3.4,coast[k]))*.94*(1-ww)*(1-azGreen)*(1-northRock));  // the Azmak's raised banks: green up to the stone lip
    if(!water[k]&&coast[k]<3)day.lerp(neutralSand,(1-smooth(.4,3,coast[k]))*.90*(1-ww)*(1-azGreen)*(1-northRock));
    grass.lerp(sand,bw);day.lerp(neutralSand,bw*.95);
    if(azDark>0){scratch.copy(bankGreen);grass.lerp(scratch,azDark*.8);day.lerp(scratch,azDark*.8);}  // the Azmak's banks darken to a deep green toward the water
    if(water[k]){const m=inDeltaMarsh(x,z);  // the reed marsh's bed is dark green silt, not sand, as it shows through its hand-deep water
      grass.copy(sand).multiplyScalar(.64);day.copy(neutralSand).multiplyScalar(.64);
      if(m){grass.copy(marshBed).multiplyScalar(.9+fine*.2);day.copy(marshBed).multiplyScalar(.9+fine*.2);}
      else if(azDark>0){scratch.copy(bedGreen).multiplyScalar(.9+fine*.2);grass.lerp(scratch,azDark);day.lerp(scratch,azDark);}
      if(northRock>0){scratch.copy(limestone).lerp(rockDark,noise(x*.37,z*.32)*.63);grass.lerp(scratch,northRock);dayScratch.copy(neutralRock).lerp(brownRock,noise(x*.37,z*.32)*.63);day.lerp(dayScratch,northRock);}}  // the north shores' rock goes on under the water  // under the Azmak's water: the bank's dark green, not sand
    // A thin film of water under the reeds (2026-12-11): the marsh ground is painted wet, in the shallow water's colour,
    // patchy, without a mirroring water surface over it.
    let film=0;if(!water[k]&&x>-11&&x<-3.5&&z>-25.5&&z<-11.5){let m=0;for(const [ox,oz] of [[0,0],[.25,0],[-.25,0],[0,.25],[0,-.25]])m+=inDeltaMarsh(x+ox,z+oz)?1:0;
      if(m){film=(1-azDark)*clamp(m/5*(.55+.45*smooth(.3,.62,noise(x*2.3+1.7,z*2.3-4.1))),0,1)*.82;scratch.copy(marshBed).multiplyScalar(.86+fine*.18);grass.lerp(scratch,film);day.lerp(scratch,film);}}
    grassWeights[k]=water[k]?0:clamp((1-bw)*(1-stone)*(1-.45*fw)*(1-.52*ww)*Math.max(smooth(.2,3.2,coast[k]),azGreen)*(1-film),0,1);
    rockWeights[k]=water[k]?northRock:clamp(stone*1.45,0,1);shoreStones[k]=northRock;
    grass.multiplyScalar(.94+fine*.13);colors[k*3]=grass.r;colors[k*3+1]=grass.g;colors[k*3+2]=grass.b;
    day.multiplyScalar(.94+fine*.13);dayColors[k*3]=day.r;dayColors[k*3+1]=day.g;dayColors[k*3+2]=day.b;
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(vertices,3));geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));geometry.setAttribute('uv',new THREE.BufferAttribute(uvs,2));geometry.setAttribute('grassWeight',new THREE.BufferAttribute(grassWeights,1));geometry.setAttribute('rockWeight',new THREE.BufferAttribute(rockWeights,1));geometry.setAttribute('shoreStone',new THREE.BufferAttribute(shoreStones,1));geometry.setIndex(new THREE.BufferAttribute(indices,1));geometry.computeVertexNormals();
  geometry.setAttribute('shoreRockWeight',new THREE.BufferAttribute(shoreRockWeights,1));
  geometry.setAttribute('azmakRock',new THREE.BufferAttribute(azmakRock,1));  // the Azmak's darker, finer stone: its own channel, so it never blends through the yellow shore tone
  geometry.setAttribute('dayColor',new THREE.BufferAttribute(dayColors,3));
  geometry.setAttribute('faceted',new THREE.BufferAttribute(faceted,1));
  const material=new THREE.MeshStandardMaterial({vertexColors:true,map:groundTexture(),roughness:1,metalness:0});
  const grassTexture=grassDetailTexture(),rockTexture=rockDetailTexture();material.userData.grassTexture=grassTexture;material.userData.rockTexture=rockTexture;material.userData.grassDensity={value:1.5};
  const shoreRock=new THREE.TextureLoader().load(new URL('./data/akyaka-shore-rock.jpg',import.meta.url).href);
  shoreRock.colorSpace=THREE.SRGBColorSpace;
  shoreRock.wrapS=shoreRock.wrapT=THREE.MirroredRepeatWrapping;
  material.userData.shoreRock=shoreRock;
  material.onBeforeCompile=shader=>{
    shader.uniforms.shoreRock={value:shoreRock};
    shader.uniforms.shorelineMask={value:shoreTexture};shader.uniforms.grassDetail={value:grassTexture};shader.uniforms.rockDetail={value:rockTexture};shader.uniforms.grassDensity=material.userData.grassDensity;
    shader.vertexShader='attribute float grassWeight,rockWeight,shoreStone; varying float vGrassWeight,vRockWeight,vShoreStone; varying vec2 vShoreUV; varying vec3 vRockPosition,vRockNormal,vShoreWorld;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvShoreUV=uv;vGrassWeight=grassWeight;vRockWeight=rockWeight;vShoreStone=shoreStone;vRockPosition=position;vShoreWorld=(modelMatrix*vec4(position,1.)).xyz;vRockNormal=normal;');
    shader.fragmentShader='uniform sampler2D shorelineMask,grassDetail,rockDetail; uniform float grassDensity; varying vec2 vShoreUV; varying float vGrassWeight,vRockWeight,vShoreStone; varying vec3 vRockPosition,vRockNormal,vShoreWorld;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(texture2D(shorelineMask,vShoreUV).a>=0.43137&&vRockPosition.y< -underwaterDepth&&vAzRock<.5)discard;').replace('#include <map_fragment>',`#include <map_fragment>
      vec2 guv=vShoreUV*vec2(23.,20.)*(.72+grassDensity*.34);float gw=clamp(vGrassWeight*grassDensity,0.,1.);if(gw>.002){float g1=texture2D(grassDetail,guv).r;float g2=g1;
      #if !defined(TERRAIN_DETAIL) || TERRAIN_DETAIL >= 2
      g2=texture2D(grassDetail,mat2(.82,-.57,.57,.82)*guv*2.31).r;
      #endif
      float grassTone=.43+.74*(g1*.72+g2*.28);diffuseColor.rgb*=mix(1.,grassTone,gw);}
      if(vRockWeight>.002){vec3 rv=vRockPosition*mix(.38,1.,vShoreStone);  /* the north shores' stones: ~2.6x smaller, so many more show */vec3 blend=pow(abs(normalize(vRockNormal)),vec3(4.));blend/=max(dot(blend,vec3(1.)),.0001);
      float shoreMask=smoothstep(0.,.04,vShoreStone),rockW=vRockWeight,rockTone;
      if(shoreMask>0.){  /* 2026-12-21: on the shore stones every face takes the projection that faces it (the facet's own normal, all three axes), so none is stretched */
        vec3 fn=normalize(cross(dFdx(vRockPosition),dFdy(vRockPosition)));vec3 fb=pow(abs(fn),vec3(6.));fb/=max(dot(fb,vec3(1.)),.0001);
        /* each face samples the stones twice, the second copy turned and rescaled, so the texture's bands never line up into stripes */
        mat2 tr=mat2(.6,-.8,.8,.6);vec2 ux=rv.yz,uy=rv.xz,uz=rv.xy;
        rockTone=min(texture2D(rockDetail,ux).r,texture2D(rockDetail,tr*ux*1.37+.31).r+.08)*fb.x+min(texture2D(rockDetail,uy).r,texture2D(rockDetail,tr*uy*1.37+.31).r+.08)*fb.y+min(texture2D(rockDetail,uz).r,texture2D(rockDetail,tr*uz*1.37+.31).r+.08)*fb.z;
        /* the edge to the grass follows the stones: higher stones stand out of the grass first, no straight triangle edge */
        rockW=mix(rockW,smoothstep(.12,.62,rockW+(rockTone-.5)*.8),shoreMask);
      } else {
      #if defined(TERRAIN_DETAIL) && TERRAIN_DETAIL == 0
      rockTone=texture2D(rockDetail,rv.xz).r;
      #elif defined(TERRAIN_DETAIL) && TERRAIN_DETAIL < 3
      rockTone=mix(texture2D(rockDetail,rv.xz).r,texture2D(rockDetail,rv.xy).r,blend.z);
      #else
      rockTone=texture2D(rockDetail,rv.yz).r*blend.x+texture2D(rockDetail,rv.xz).r*blend.y+texture2D(rockDetail,rv.xy).r*blend.z;
      #endif
      }
      diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.46,.41,.38),mix(vec3(1.12,.98,.88),vec3(1.16,1.1,1.04),smoothstep(.52,.80,texture2D(rockDetail,rv.xy*.17+rv.zx*.11).r)),mix(smoothstep(.22,.88,rockTone),smoothstep(.3,.68,rockTone),shoreMask)),min(rockW*(1.+.35*vShoreStone),1.));}  // only where rock shows: the three samples are skipped elsewhere`);
    shader.uniforms.terrainDaylight=terrainDaylight;
    // Facets are lit flat, each by its own plane; the fine mesh along the water stays smooth.
    shader.vertexShader='attribute float faceted; varying float vFaceted;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFaceted=faceted;');
    shader.fragmentShader='varying float vFaceted;\n'+shader.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\n if(vFaceted>.002){vec3 fn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));normal=normalize(mix(normal,fn,vFaceted));float fh=fract(sin(dot(fn.xy,vec2(127.1,311.7)))*43758.5453);diffuseColor.rgb*=mix(1.,.84+fh*.32,vFaceted);normal=normalize(mix(normal,normalize(vec3(fn.xy*2.2,fn.z)),vFaceted*.6));}');
    shader.vertexShader='attribute vec3 dayColor; attribute float shoreRockWeight,azmakRock; varying float vShoreRock,vAzRock; varying vec3 vDayTerrain;\n'+shader.vertexShader.replace('#include <color_vertex>','#include <color_vertex>\nvDayTerrain=dayColor;vShoreRock=shoreRockWeight;vAzRock=azmakRock;');
    shader.fragmentShader='uniform float terrainDaylight; uniform sampler2D shoreRock; varying float vShoreRock,vAzRock; varying vec3 vDayTerrain;\n'+shader.fragmentShader.replace('#include <color_fragment>','diffuseColor.rgb *= mix(vColor.rgb,vDayTerrain,terrainDaylight); if(abs(vShoreRock)>.001){vec3 rk=min(texture2D(shoreRock,vShoreWorld.xz*2.8).rgb*1.55+.07,vec3(1.));if(vShoreRock<0.)rk=mix(vec3(.49,.39,.16),vec3(.86,.74,.40),dot(rk,vec3(.3,.59,.11)));diffuseColor.rgb=mix(diffuseColor.rgb,rk,min(abs(vShoreRock),1.));}  // negative weight: the same texture in yellowish earth tones (all the shores)');
    // Soft land edge: over the last few metres before the shoreline cut, the lit land eases into the colour the
    // water's transparent rim shows (the scene background), so the land line blurs instead of ending hard.
    // Same pass, one mask sample: no extra layer.
    // Under the water the land keeps going down the bank and melts into the water colour with depth (the water above
    // is see-through at the shore), so land fades out under the water instead of ending at a cut. Wet sand at the line.
    // shoreNoise() samples the same lattice texture as the water shader's noise(), so the swash keeps time with the waves.
    Object.assign(shader.uniforms,{shoreNoiseTex:cloudUniforms.uCloudNoise,shoreTint,underwaterShallow,underwaterDeep,underwaterDepth:shoreUniforms.underwaterDepth,shoreTime:shoreUniforms.time,shoreFoam:shoreUniforms.foam,shoreFoamStrength:shoreUniforms.foamStrength,landFoamCap:shoreUniforms.landFoamCap,shoreFoamReach:shoreUniforms.foamReach,shoreFlow:shoreUniforms.flowMap,shoreFlowSpeed:shoreUniforms.flowSpeed,shoreFeather:shoreUniforms.feather});
    shader.fragmentShader='uniform vec3 shoreTint,underwaterShallow,underwaterDeep,shoreFoam;uniform float underwaterDepth,shoreTime,shoreFoamStrength,landFoamCap,shoreFoamReach,shoreFlowSpeed,shoreFeather;uniform sampler2D shoreFlow;\nuniform sampler2D shoreNoiseTex;\nfloat shoreNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return texture2D(shoreNoiseTex,(i+f+.5)/256.).r;}\n'+shader.fragmentShader.replace('#include <fog_fragment>',`{float m=texture2D(shorelineMask,vShoreUV).a,depth=clamp(-vRockPosition.y/underwaterDepth,0.,1.);
      // Feathered waterline: wet sand, the underwater tint and the foam all fade across a band either side of the
      // line (Render › Shoreline feather) instead of switching at it.
      // 2026-12-12: a wider band, so a rocky bank and the water melt into each other instead of meeting at a line.
      float fw=.03+.07*shoreFeather,under=smoothstep(.43137-fw*.6,.43137+fw*1.4,m);
      gl_FragColor.rgb*=1.-.24*smoothstep(.36-fw,.43137,m);  // wet sand / wet rock along the waterline
      {float azr=min(vAzRock,1.);vec3 tint=mix(gl_FragColor.rgb*mix(vec3(1.),underwaterShallow,.35+.5*depth),underwaterDeep,smoothstep(.08,1.,depth)),azT=gl_FragColor.rgb*mix(vec3(.92,1.,.95),vec3(.6,.74,.72),smoothstep(0.,.8,depth));gl_FragColor.rgb=mix(gl_FragColor.rgb,mix(tint,azT,azr),under);}  /* the Azmak's stone stays readable under its water */  // layer 3: land melting under the water
      if(under<.999&&m>.43137-.13*shoreFoamReach-.002){  // layer 1 (only near the waterline; inland the swash adds nothing): the waves' foam washing up the land and soaking away
        // Same wave as the water shader: f=0 the moment a crest reaches the waterline here, then the swash runs up the
        // sand and drains back before the next one. Along rivers the foam instead streams downstream with the current.
        vec2 P=vShoreWorld.xz;float x=1.-smoothstep(.43137-.13*shoreFoamReach,.43137,m);
        float f=fract(shoreTime*.34+shoreNoise(P*.48)*.22+shoreNoise(P*1.65)*.045);
        /* 2026-12-21: the swash runs up, then stays where it reached and soaks away (fades out) instead of drawing back down */
        float soak=1.-smoothstep(.32,.72,f);
        float front=pow(sin(1.5708*min(f/.35,1.)),.8)*(.55+.45*shoreNoise(P*3.1));
        float sea=smoothstep(front,front-.05,x)*(.35+.65*smoothstep(front-.3,front,x))*soak;
        vec4 fl=texture2D(shoreFlow,vShoreUV,4.);float river=smoothstep(.04,.3,fl.a);
        vec2 dir=normalize(fl.rg*2.-1.+vec2(.0001)),q=P-dir*shoreTime*.217*shoreFlowSpeed;
        float rf=fract(shoreTime*.25*shoreFlowSpeed-dot(P,dir)*1.6-x*.35),rfront=.6*pow(sin(1.5708*min(rf/.35,1.)),.8)*(.6+.4*shoreNoise(P*3.1));
        float bank=smoothstep(rfront,rfront-.05,x)*(.35+.65*smoothstep(rfront-.25,rfront,x))*(1.-smoothstep(.32,.72,rf))*(.6+.4*smoothstep(.35,.75,shoreNoise(vec2(dot(q,dir)*2.5,dot(q,vec2(-dir.y,dir.x))*12.))));
        /* 2026-12-12: the foam follows the ground's slope. On flat ground it runs up and back over the surface (above);
           on a steep face the wave slaps up the rock, higher the moment it arrives, and the foam then pours back down
           in streaks that travel down the face. High flat ground stays dry. */
        vec3 nW=normalize(vRockNormal);float steep=smoothstep(.3,.75,1.-abs(nW.y)),hgt=max(vRockPosition.y+.015,0.);
        sea*=1.-smoothstep(.012,.05,vRockPosition.y)*(1.-steep);
                float slap=(.014+.034*smoothstep(0.,.15,f))*(.7+.6*shoreNoise(P*2.3));
        float streak=smoothstep(.42,.8,shoreNoise(P*38.+vec2(hgt*16.+shoreTime*1.8)))*(.6+.4*shoreNoise(P*9.+vec2(hgt*5.+shoreTime*.9)));  /* no absolute-position phase (moiré) */
        float cliff=(1.-smoothstep(slap*.55,slap,hgt))*(.35+.65*streak)+(1.-smoothstep(0.,.012,hgt))*.5;
        sea=mix(sea,clamp(cliff,0.,1.)*soak,steep);
        float edge=mix(sea,bank,river)*(.6+.4*smoothstep(.3,.75,shoreNoise(P*26.)))*smoothstep(-24.,-19.,P.y);  /* no swash on the northern shores (2026-12-21) */
        gl_FragColor.rgb=mix(gl_FragColor.rgb,mix(gl_FragColor.rgb*1.15,shoreFoam,.8),min(edge*.9*shoreFoamStrength*(1.-under),.85)*(landFoamCap/.85));}}  // foam over the sand: clear, with a crisp front (2026-12-11)
#include <fog_fragment>`);
  };
  const terrain=new THREE.Mesh(geometry,material);terrain.castShadow=true;terrain.receiveShadow=true;terrain.name='Georeferenced terrain';scene.add(terrain);addEarthSkirt(scene,field);return terrain;
}

// The map as a cut slab of earth (2026-12-21): under every edge a wall drops from the ground to a base, in the
// mountains' rock (topsoil, then banded stone darkening with depth); where the edge crosses the sea the cut shows the
// water as a teal face down to the sea floor. Sits on the clip planes (north edge 7 units in), so it is never clipped.
const SKIRT_BASE=-4.2;
// 2026-12-21: the map is a round disc (DISC in geo.js) and under it a bowl of earth, like a cut-out piece of a globe:
// from the ground at the rim the wall curves down and in to a point under the centre, in the mountains' rock
// (topsoil, then banded stone darkening with depth); where the rim crosses the sea the cut shows the water down to
// the sea floor.
function addEarthSkirt(scene,field){
  const R=DISC.r,cx=DISC.x,cz=DISC.z,D=R*.5,seg=Math.ceil(2*Math.PI*R/(WIDTH/field.nx)),rows=28;
  const soil=new THREE.Color('#6e5238'),rockA=new THREE.Color('#b0916e'),rockB=new THREE.Color('#8f7357'),deep=new THREE.Color('#6b5643'),c=new THREE.Color();
  const pos=[],col=[],uv=[],idx=[],wpos=[],wcol=[],widx=[],wTop=new THREE.Color('#4f9c97'),wDeep=new THREE.Color('#1f4d55');
  for(let p=0;p<=seg;p++){const a=p/seg*Math.PI*2,dx=Math.cos(a),dz=Math.sin(a),x=cx+dx*R,z=cz+dz*R,ground=surfaceHeight(field,x,z),s=a*R;
    for(let r=0;r<=rows;r++){const t=r/rows,th=t*t*Math.PI/2,rad=R*Math.cos(th),y=r===0?ground:Math.min(ground,-.02)+(-D-Math.min(ground,-.02))*Math.sin(th);
      pos.push(cx+dx*rad,y,cz+dz*rad);uv.push(s*.38,y*.38);
      const dep=ground-y;
      if(r===0)c.copy(soil).lerp(rockA,.25);else if(dep<.12)c.copy(soil);
      else{const band=.5+.5*Math.sin(y*7.3+noise(s*.21,y*.9)*3.1);c.copy(rockA).lerp(rockB,band*.7).lerp(deep,smooth(2,D*.8,dep)*.8);c.multiplyScalar(.9+noise(s*.6+3.7,y*2.1)*.2);}
      col.push(c.r,c.g,c.b);}
    if(p){const A=(p-1)*(rows+1),B=p*(rows+1);for(let r=0;r<rows;r++)idx.push(A+r,A+r+1,B+r,B+r,A+r+1,B+r+1);}
    const sea=ground<-.02,base=wpos.length/3;wpos.push(x,-.015,z,x,sea?ground:-.015,z);wcol.push(wTop.r,wTop.g,wTop.b);c.copy(wTop).lerp(wDeep,clamp((-.015-ground)/1.2,0,1));wcol.push(c.r,c.g,c.b);
    if(p&&sea&&surfaceHeight(field,cx+Math.cos((p-1)/seg*Math.PI*2)*R,cz+Math.sin((p-1)/seg*Math.PI*2)*R)<-.02)widx.push(base-2,base-1,base,base,base-1,base+1);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({vertexColors:true,map:rockDetailTexture(),roughness:.95,side:THREE.DoubleSide,emissive:new THREE.Color('#3a2c20'),emissiveIntensity:.6});material.userData.noClip=true;
  const wall=new THREE.Mesh(g,material);wall.receiveShadow=true;wall.name='Earth bowl';scene.add(wall);
  const wg=new THREE.BufferGeometry();wg.setAttribute('position',new THREE.Float32BufferAttribute(wpos,3));wg.setAttribute('color',new THREE.Float32BufferAttribute(wcol,3));wg.setIndex(widx);
  const wm=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.88,side:THREE.DoubleSide,depthWrite:false});wm.userData.noClip=true;
  const waterWall=new THREE.Mesh(wg,wm);waterWall.name='Sea cut face';waterWall.renderOrder=2;scene.add(waterWall);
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

// waternormals.jpg from three.js' own repository (the release the map's three module comes from), tiled.
// Uzun ölü dalga (swell): ~240 m dalga boyunda, körfezden Gökova sahiline doğru ilerleyen, kıyıya yaklaşınca kıyının
// biçimine dönen, asimetrik (dik ön yüz) yumuşak kabarma. Su yüzeyi bununla gerçekten alçalıp yükselir (vertex) ve
// ışığı da aynı yüzeyden gelir (fragment, sayısal türev). Her iki shader aynı fonksiyonu kullanır.
export const SWELL_GLSL=`
    float swHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
    float swNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(swHash(i),swHash(i+vec2(1,0)),f.x),mix(swHash(i+vec2(0,1)),swHash(i+vec2(1,1)),f.x),f.y);}
    float swShore(vec2 p){vec2 uv=p/extent+.5;if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return 16.;vec2 rg=texture2D(depthMap,uv).rg;return dot(rg,vec2(65280.,255.))*(16./65535.);}
    // Kite sahili (Gökçe–Akyaka doğu kıyısı) çevresi: dalgalar yalnızca burada kıyının biçimine döner ve ona paralel vurur.
    // Kuzey ve güney kıyılarında dönmez; açıktan geldiği gibi genişleyerek akar ve karayla buluştuğu yerde biter.
    float eastShore(vec2 p){vec2 a=vec2(-7.6,3.4),ab=vec2(-2.1,-18.6);float t=clamp(dot(p-a,ab)/dot(ab,ab),0.,1.);
      return smoothstep(4.,2.4,length(p-a-ab*t))*smoothstep(-.05,.1,t)*(1.-smoothstep(.9,1.05,t));}
    // Dalga cepheleri geniş yaylar: körfezin ortasında kıyıya doğru öne çıkan, kenarlarda geride kalıp kuzey ve güney
    // kıyılarına açıyla değen kavisler (parabol; R ≈ 700 m). Merkezi yok, halka oluşmaz.
    const vec2 ARC_C=vec2(-9.,-7.),ARC_N=vec2(.9912,-.1329),ARC_T=vec2(.1329,.9912);const float ARC_R=7.;
    float arcD(vec2 p){float q=dot(p-ARC_C,ARC_T);return dot(vec2(-7.5,1.2)-p,ARC_N)-q*q/(2.*ARC_R);}
    vec2 arcDir(vec2 p){return normalize(ARC_N+ARC_T*dot(p-ARC_C,ARC_T)/ARC_R);}
    // Karadan açığa dalga boyu büyür: kıyıda aynı, ~600 m açıkta 2 kat uzun (sonra sabit). Faz, dalga boyunun
    // tersinin integrali; kıyıda türev 1, vuruş saati değişmez. WAVE_GROW = açıktaki fazladan büyüme.
    const float WAVE_GROW=1.,WAVE_SPAN=6.;
    float waveDist(float d){if(d<=0.)return d;float k=WAVE_GROW/WAVE_SPAN;
      return d<WAVE_SPAN?log(1.+k*d)/k:log(1.+WAVE_GROW)/k+(d-WAVE_SPAN)/(1.+WAVE_GROW);}
    float seaSwell(vec2 p){float sd=swShore(p);vec2 sn=vec2(.9912,-.1329);float planeD=arcD(p),r=mix(1.,smoothstep(.3,3.,sd),eastShore(p));
      float w=swNoise(p*.11+vec2(time*.006,0.))*1.1+swNoise(p*.37-vec2(0.,time*.01))*.3;
      float ph=6.2831853*(waveDist(mix(sd,planeD,r))/2.4+time*.09+w),a=ph-.5*(1.-cos(ph));
      // ikinci, yandan gelen kısa kabarma: tepeler birbirini keser, düz şerit kalıbı oluşmaz
      vec2 s2=mat2(.82,.57,-.57,.82)*sn;float ph2=6.2831853*(dot(p,s2)/1.3-time*.13+swNoise(p*.3+5.)*1.4);
      float env=.45+.75*swNoise(p*.16-vec2(time*.012,time*.008));
      return (cos(a)*.75*env+cos(ph2)*.4*(1.2-env))*smoothstep(.25,1.2,sd);}
`;
let rippleTexture=null;
function flowTexture(canvas){if(!canvas){const c=document.createElement('canvas');c.width=c.height=1;canvas=c;}const t=new THREE.CanvasTexture(canvas);t.flipY=false;t.premultiplyAlpha=false;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;return t;}  // mips: the land reads a blurred copy near the banks
function waterNormals(){if(!rippleTexture){rippleTexture=new THREE.TextureLoader().load(new URL('./vendor/three/textures/waternormals.jpg',import.meta.url).href);rippleTexture.wrapS=rippleTexture.wrapT=THREE.RepeatWrapping;}return rippleTexture;}
const MAX_REFLECTING_BOATS=21; // Three yachts, six boats off the beach and twelve boats at the pier.
export function addWater(scene,field,shoreTexture,flowCanvas=null){
  shoreUniforms.flowMap.value?.dispose();shoreUniforms.flowMap.value=flowTexture(flowCanvas);

  const material=new THREE.ShaderMaterial({defines:{PIER_TAPS:4,FLOW_TAPS:2,MAX_REFLECTING_BOATS,GK_N:GOKCE_LINES.reduce((n,l)=>n+l.length,0)},uniforms:{
    sunReflection:{value:0},sunReflectionCenter:{value:new THREE.Vector2()},
    sunReflectionColor:{value:new THREE.Color()},sunReflectionSize:{value:1},sunReflectionAngle:{value:0},
    boatReflectionCount:{value:0},pierSeg:{value:new THREE.Vector4()},beaconPos:{value:new THREE.Vector3()},beaconLight:{value:0},beaconDir:{value:new THREE.Vector2(1,0)},pierWidth:{value:0},pierTint:{value:new THREE.Color('#c9c6be')},
    boatReflectionBounds:{value:new THREE.Vector4()},
    boatReflectionFootprints:{value:Array.from({length:MAX_REFLECTING_BOATS},()=>new THREE.Vector4())},
    boatReflectionTints:{value:Array.from({length:MAX_REFLECTING_BOATS},()=>new THREE.Vector4())},
    colorPass:{value:false},
    streamBounds:{value:new THREE.Vector4(...streamBounds).add(new THREE.Vector4(-1.31,-1.31,1.31,1.31))},
    gkPts:{value:GOKCE_LINES.flatMap((l,li)=>l.map(([x,z],i)=>new THREE.Vector3(x,z,i<l.length-1?1:0)))},  // the Gökçe streams' centre lines (z: 1 = a segment starts here)
    boatReflectionPose:{value:Array.from({length:MAX_REFLECTING_BOATS},()=>new THREE.Vector4())},
    ...cloudUniforms,uWindTime:windUniforms.uWindTime,uWindStrength:windUniforms.uWindStrength,uWindGust:windUniforms.uWindGust,time:shoreUniforms.time,moon:{value:0},moonCenter:{value:new THREE.Vector2()},moonColor:{value:C('#d6e4ff')},edgeWidth:{value:8},waveStrength:{value:1},foamStrength:shoreUniforms.foamStrength,reflection:{value:1},skyReflection:{value:1},specularReflection:{value:1},moonReflection:{value:1},moonReflectionWidth:{value:1},waterSparkle:{value:1},shorelineMask:{value:shoreTexture},depthMap:{value:depthTexture(field)},extent:{value:new THREE.Vector2(WIDTH,DEPTH)},deep:{value:C('#0d6a78')},ocean:{value:C('#1f9599')},shallows:{value:C('#6cc0b4')},rippleMap:{value:waterNormals()},rippleStrength:{value:1},flowMap:shoreUniforms.flowMap,flowSpeed:shoreUniforms.flowSpeed,rippleScale:{value:1},waterContrast:{value:1},glintStrength:{value:1},glintSharpness:{value:110},shoreClear:{value:.04},clearWidth:{value:1.2},feather:shoreUniforms.feather,foam:shoreUniforms.foam,sun:{value:1},lightDirection:{value:new THREE.Vector3(-.4,.8,.4)},lightColor:{value:C('#ffd08a')},fillLight:{value:new THREE.Color(1,1,1)},keyLight:{value:new THREE.Color(0,0,0)},skyColor:{value:C('#bacbb2')}},vertexShader:`
    uniform float time,waveStrength;varying vec3 wpos;uniform sampler2D depthMap;uniform vec2 extent;
`+SWELL_GLSL+`
    // Rüzgâr (wind.js): hız ve hamle dalgaları büyütür; rüzgâr yönünde ek bir kısa dalga treni koşar.
    uniform float uWindStrength,uWindGust;uniform vec2 uCloudDir;
    vec3 gerstner(vec2 p,vec2 direction,float amplitude,float wavelength,float speed,float steepness){vec2 d=normalize(direction);float k=6.2831853/wavelength,phase=k*dot(d,p)+time*speed;return vec3(d.x*amplitude*steepness*cos(phase),amplitude*sin(phase),d.y*amplitude*steepness*cos(phase));}
    void main(){vec4 w=modelMatrix*vec4(position,1.);vec2 p=w.xz;float wf=clamp(uWindStrength*(.9+.35*uWindGust),.25,3.);vec2 wd=normalize(uCloudDir+vec2(.0001)),w1=mat2(.866,.5,-.5,.866)*wd,w2=mat2(.906,-.423,.423,.906)*wd;  // rüzgâr yönü ve ±25–30° yan dalgalar
      w.xyz+=waveStrength*wf*(gerstner(p,wd,.018,2.05,-.89,.55)+gerstner(p,w1,.009,1.15,-.66,.48)
      #ifndef SIMPLE_WAVES
        +gerstner(p,w2,.004,.53,-1.5,.35)+gerstner(p,wd,.005,.9,-1.6,.5)
      #endif
      );
      #ifdef SWELL_FIELD
        float height=sampleSwell(p).z;
      #else
        float height=seaSwell(p);
      #endif
      w.y+=height*.014*smoothstep(1.,2.5,swShore(p));/* ölü dalga: su yüzeyi alçalır, yükselir; kıyıda kumla kesişmesin diye düz */wpos=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}
  `,fragmentShader:CLOUD_GLSL+`
    uniform float time,waveStrength,foamStrength,moon,edgeWidth;uniform float reflection,skyReflection,specularReflection,moonReflection,moonReflectionWidth,waterSparkle;uniform vec3 moonColor;uniform sampler2D depthMap,shorelineMask;uniform vec2 extent,moonCenter;uniform vec3 deep,ocean,shallows,foam,lightDirection,lightColor,skyColor;uniform float sun;
    uniform float sunReflection,sunReflectionSize,sunReflectionAngle;
    uniform vec2 sunReflectionCenter;
    uniform vec3 sunReflectionColor;
    uniform int boatReflectionCount;
    uniform vec4 pierSeg;uniform float pierWidth;uniform vec3 pierTint;uniform vec3 beaconPos;uniform float beaconLight;uniform vec2 beaconDir;
    uniform vec4 boatReflectionBounds;
    uniform vec4 boatReflectionFootprints[MAX_REFLECTING_BOATS],boatReflectionTints[MAX_REFLECTING_BOATS],boatReflectionPose[MAX_REFLECTING_BOATS];
    // Same lights as the land: fillLight = sky/ambient (+ moon fill), keyLight = sun by day, moon by night (colour × intensity).
    uniform bool colorPass;
    uniform vec3 fillLight,keyLight;varying vec3 wpos;
    uniform float uWindTime,uWindStrength,uWindGust;  // rüzgâr (wind.js); yönü CLOUD_GLSL'deki uCloudDir
    uniform vec4 streamBounds;uniform vec3 gkPts[GK_N];uniform sampler2D rippleMap,flowMap;uniform float waterContrast,rippleStrength,flowSpeed,rippleScale,glintStrength,glintSharpness,shoreClear,clearWidth,feather;
`+SWELL_GLSL+`
    // three.js Water's ripples: four drifting samples of waternormals.jpg (normal in .xzy), summed like Water.js getNoise.
    // Tekrar eden desen olmasın: örnekler birbirinin katı olmayan ölçeklerde ve döndürülmüş alınır.
    vec3 rippleAt(vec2 u,vec2 sh){vec2 r1=mat2(.8,.6,-.6,.8)*u,r2=mat2(.28,-.96,.96,.28)*u;vec4 n=texture2D(rippleMap,u/1.03-sh)+texture2D(rippleMap,r1/.71-sh+.37)+texture2D(rippleMap,u/2.63-sh+.11)+texture2D(rippleMap,r2/3.77-sh+.73);return n.xyz*.5-1.;}
    float gOrbit=0.;  // dalganın o noktadaki yüzü (sin aph): main() ripples()'tan önce yazar
    vec3 ripples(vec2 p,vec2 toShore,float riverOnly){p*=rippleScale;vec2 u=p*.55;
      // Açık su akmaz, çalkalanır: dalgacık dokusu sahile doğru kaymaz (nehir gibi akıyordu); her dalga geçerken yerinde
      // ileri geri sallanır (su parçacığının yörüngesi) ve iki katman çok yavaş, ters yönlere süzülür.
      vec2 sway=toShore*rippleScale*.05*gOrbit,drift=vec2(time*.004,-time*.003);
      vec3 still=rippleAt(u,sway+drift)*.78+rippleAt(mat2(.8,-.6,.6,.8)*u*.83+.21,sway*.6-drift*1.4)*.3;
      // Rivers and streams: the ripples run downstream along the flow map (Water2's flow-map method: two copies
      // pushed along the current half a cycle apart, cross-faded so neither visibly resets).
      if(riverOnly<=0.)return still;
      vec4 f=texture2D(flowMap,clamp(p/extent+.5,0.,1.));float w=smoothstep(.15,.6,f.a)*riverOnly;  // akıntı yalnızca dar nehir yatağında; körfeze taşmaz
      if(w<.01)return still;
      vec2 dir=normalize(f.rg*2.-1.+vec2(.0001));  // the canvas upload un-premultiplies rg
      float c0=fract(time*.16*flowSpeed),c1=fract(time*.16*flowSpeed+.5);vec2 r=p*1.4,step=dir*1.9;
      vec3 a=(texture2D(rippleMap,r-step*c0).xyz+texture2D(rippleMap,r*.63-step*c0*.63+.31).xyz)-1.;
      vec3 b=(texture2D(rippleMap,r-step*c1+.47).xyz+texture2D(rippleMap,r*.63-step*c1*.63+.78).xyz)-1.;
      vec3 running=mix(a,b,abs(c0-.5)*2.)*1.25;
      return mix(still,running,w);}
    const float TAU=6.2831853;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
    // Value noise from the lattice texture (clouds.js): one sample instead of four hashes; ~60 calls per water pixel.
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return texture2D(uCloudNoise,(i+f+.5)/256.).r;}
    float shoreDistance(vec2 uv){vec2 rg=texture2D(depthMap,clamp(uv,0.,1.)).rg;return dot(rg,vec2(65280.,255.))*(16./65535.);}
    vec2 outwardAt(vec2 uv){vec2 dp=vec2(.13)/extent;return normalize(vec2(shoreDistance(uv+vec2(dp.x,0.))-shoreDistance(uv-vec2(dp.x,0.)),shoreDistance(uv+vec2(0.,dp.y))-shoreDistance(uv-vec2(0.,dp.y)))+vec2(.0001));}
    void windWaves(vec2 p,vec2 wdir,vec2 wd2,out vec2 openSlope,out float openBand){
      vec2 wq=p+vec2(noise(p*.085+vec2(time*.02,0.)),noise(p*.085+vec2(5.2,-time*.018)))*4.4-2.2;
      float ph1=TAU*(dot(wq,wdir)/1.55-time*.15+noise(wq*.19)*.9+noise(wq*.7)*.2);
      float ph2=TAU*(dot(wq,wd2)/.95-time*.21+noise(wq*.31+3.1)*.8);
      float m1=smoothstep(.2,.75,noise(wq*.2-wdir*time*.07)),m2=smoothstep(.3,.85,noise(wq*.33+9.7-wd2*time*.1));
      openSlope=-(wdir*cos(ph1)*.046*m1+wd2*cos(ph2)*.024*m2+wdir*cos(ph1*1.9+1.3)*.009*m1);
      openBand=(sin(ph1)*.75*m1+sin(ph2)*.4*m2)*1.35;  // büyük, belirgin dalga sırtları
    }
    vec3 riverBands(vec3 col,vec2 p,vec2 uv,vec2 rvDir,float rvW,float gkW,float shoreDist,vec2 outward){
      vec2 bandDir=rvDir;float bandW=rvW;
      if(gkW>.01&&gkW>rvW){vec2 o=outward,t=vec2(-o.y,o.x),dt=t*.25/extent;if(texture2D(depthMap,clamp(uv+dt,0.,1.)).b<texture2D(depthMap,clamp(uv-dt,0.,1.)).b)t=-t;bandDir=t;bandW=gkW;}
      if(bandW>.01){vec2 rvDir=bandDir;float rvW=bandW;float mid=smoothstep(.02,.35,shoreDist),c0=fract(time*.26*flowSpeed),c1=fract(time*.26*flowSpeed+.5);vec2 rvN=vec2(-rvDir.y,rvDir.x),st=rvDir*(.18+.22*mid);
        /* 2026-12-12: the sea's soft wave bands, smaller and faster, turned to run down the river: crests lie across the
           stream and travel with the current. Contour bands of a noise that is smeared across the flow and pushed
           downstream with Water2's flow-map method (two copies half a cycle apart, cross-faded); no absolute-position
           phase, so no moiré where the river bends. */
        float hA=0.,hB=0.,sA=0.,sB=0.;for(int k=-FLOW_TAPS;k<=FLOW_TAPS;k++){vec2 o=rvN*float(k)*.05,q=rvDir*float(k)*.03;
          hA+=noise((p-st*c0+o)*5.5);hB+=noise((p-st*c1+o)*5.5+5.3);sA+=noise((p-st*c0*1.3+q)*16.+2.1);sB+=noise((p-st*c1*1.3+q)*16.+8.7);}
        float bl=abs(c0-.5)*2.,H=mix(hA,hB,bl)/float(2*FLOW_TAPS+1),S=mix(sA,sB,bl)/float(2*FLOW_TAPS+1);
        float band=.5+.5*cos(TAU*H*2.4),crest=pow(band,4.),trough=pow(1.-band,2.);
        col*=1.+(crest*.13-trough*.07+smoothstep(.58,.8,S)*.05)*rvW*mix(.6,1.,1.-moon);
        col=mix(col,foam*sun,pow(band,30.)*.10*rvW*(1.-.5*moon));}
      return col;
    }
    void shoreline(inout vec3 col,vec2 p,float shoreDist,float coastEnergy,float exposure,float riverOnly,
                   float phase,float crest,vec2 outward,vec2 rvDir,float rvW,out float white,out float crestWhite){
      float broken=smoothstep(.22,.65,noise(p*4.4+vec2(time*.025,-time*.034)));
      float band=crest*coastEnergy*(1.-smoothstep(2.2,3.6,shoreDist))*(.32+.68*broken);
      float trail=pow(.5+.5*cos(phase+.75),6.)*coastEnergy*broken*.20;
      float arrive=fract(time*.34+noise(p*.48)*.22+noise(p*1.65)*.045);  // 0 when a crest reaches the waterline (the land's swash uses the same clock)
      float wash=(1.-smoothstep(.016,.075,shoreDist))*exposure*(.35+.65*pow(1.-arrive,3.));
      {float rw=rvW;
       if(rw>.01){vec2 rdir=rvDir;float rph=fract(time*.25*flowSpeed-dot(p,rdir)*1.6+shoreDist*1.2);
        float wake=pow(.5+.5*cos(TAU*rph),8.)*(.45+.55*broken)*(1.-smoothstep(.2,.9,shoreDist));
        col=mix(col,foam,clamp(wake*.10*rw*foamStrength,0.,.25));}}  /* 2026-12-12: was .32, white blotches across the stream */
      // White aerated crests develop in shallows, then disperse at the wet shoreline.
      white=clamp((band*.9+trail+wash*.5)*foamStrength*waveStrength,0.,.95);  // surf round the whole bay again (2026-12-12)
      // Kıyıya yaklaşan sırtlar köpürür, asimetrik: sırtın kıyı tarafında keskin bir köpük cephesi, deniz tarafında
      // giderek sönen bir köpük izi. Köpük sırt boyunca parça parça kırılır (rüzgârla kayan lekeler, ince çizgiler) ve
      // kıyıya yaklaştıkça yoğunlaşıp birleşir. Aynı phase: köpüklü sırt karaya vurduğu an sahildeki köpük çıkar.
      crestWhite=0.;
      if(shoreDist<2.4&&exposure>0.&&riverOnly<1.)
      {float q=fract(phase/TAU);  // 0 sırtın tepesi; küçük q deniz tarafı (iz), 1'e yakın q kıyı tarafı (cephe)
       float profile=smoothstep(.955,1.,q)*.9+exp(-q*7.5)*(.75+.25*noise(p*9.+vec2(time*.3,0.)));
       float near=1.-smoothstep(.12,2.4,shoreDist),grow=near*near*(3.-2.*near);
       float patchy=smoothstep(.3,.7,noise(p*2.1+vec2(time*.05,-time*.04))*.75+noise(p*6.3-vec2(time*.09,0.))*.25+near*.3)*smoothstep(.2,.55,noise(p*.7+vec2(-time*.03,time*.02)+floor(phase/TAU)*3.7));  // her sırt kendi yerinde kırılır, kesik ve farklı uzunlukta
       float streak=.55+.45*smoothstep(.35,.65,noise(vec2(dot(p,outward.yx*vec2(1.,-1.))*9.,shoreDist*2.)));
       float crestFoam=profile*grow*patchy*streak*exposure*(1.-riverOnly);
       // Yalnız Gökçe ile Akyaka (Azmak ağzı) arasındaki sahil: körfezin doğu kıyısı, kite sahili boyunca. Azmak'ın ve
       // Gökçe'nin ağızları ile körfezin öteki kıyıları köpürmez; dalgalar oraya tek yönden, körfezden gelir.
       vec2 sa=vec2(-7.6,3.4),sb=vec2(-9.7,-15.2),ab=sb-sa;/* Gökçe sahili dahil */float st=clamp(dot(p-sa,ab)/dot(ab,ab),0.,1.);
       float stretch=smoothstep(3.2,2.2,length(p-sa-ab*st))*smoothstep(.14,.22,st)*(1.-smoothstep(.7,.8,st))/* 2026-12-11: not onto Gökçe sahili nor the Akyaka cape */*step(p.x,sa.x+ab.x*st+.8);
       crestWhite=clamp(pow(crestFoam,.7)*1.35*foamStrength,0.,.95)*stretch;}
      white*=1.-.5*moon;  // at night the white surf shows at half strength (2026-12-12)
      // No surf on the bay's northern shores (Akyaka's coast and west of it, north of the Azmak mouth): 2026-12-21.
      {float northKeep=smoothstep(-24.,-19.,p.y);white*=northKeep;crestWhite*=northKeep;}
    }
    void main(){
      vec2 p=wpos.xz,uv=p/extent+.5;bool outside=any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)));
      if(abs(p.x)>extent.x*.5||p.y>extent.y*.5||p.y< -extent.y*.5+7.)discard;
      if(!outside&&texture2D(shorelineMask,uv).a<.43137)discard;
      float waterCloud=cloudShadeAt(p);
      vec3 data=texture2D(depthMap,clamp(uv,0.,1.)).rgb;
      float shoreDist=outside?16.:dot(data.rg,vec2(65280.,255.))*(16./65535.);float exposure=outside?1.:data.b;
      float riverOnly=1.-smoothstep(.15,.6,exposure);
      if(all(greaterThanEqual(p,streamBounds.xy))&&all(lessThanEqual(p,streamBounds.zw))){float gd=1e3;for(int i=0;i<GK_N-1;i++){if(gkPts[i].z<.5)continue;vec2 a=gkPts[i].xy,b=gkPts[i+1].xy,ab=b-a;float t=clamp(dot(p-a,ab)/dot(ab,ab),0.,1.);gd=min(gd,length(p-a-ab*t));}
        riverOnly=max(riverOnly,1.-smoothstep(.9,1.3,gd));}  /* the Gökçe streams: river water, no sea swell rolling in (2026-12-12) */
      riverOnly=max(riverOnly,smoothstep(-15.6,-17.6,p.y)*smoothstep(-12.4,-11.4,p.x)*(1.-step(9.5,p.x))*step(-28.5,p.y));  /* the whole Azmak, İnişdibi's wide pool too, is river: no sea swell rolling in there (2026-12-12) */  // dar kanal (nehir) = 1, körfez/açık su = 0
      float d=smoothstep(.02,4.5,shoreDist),slow=noise(p*.17+vec2(time*.018,-time*.011));
      float a=dot(p,vec2(3.5,2.4))+time*.89+noise(p*.21)*2.1,b=dot(p,vec2(-5.8,3.1))-time*.66+noise(p*.44)*2.5,c=dot(p,uCloudDir)*11.8-time*1.5+noise(p*.9)*3.4+noise(p*2.7)*1.2;
      float coastEnergy=exposure*exp(-shoreDist*.64);
      // A positive advancing phase causes the contour to travel toward distance=0.
      // Dalgalar tek yönden gelir: açıkta körfezden Gökova sahiline (doğu kıyısı, Gökçe–Akyaka) doğru, ona paralel düz
      // sırtlar; kıyıya ~250 m kala kıyının biçimine döner (kırılma), böylece her kıyıya paralel vurur ve sahildeki köpükle
      // aynı saatte kalır (su çizgisinde mesafe yine kıyı mesafesi). Eskiden sırtlar her yerde kıyı mesafesini izliyordu,
      // körfezin ortasından dışa yayılan halkalar gibi görünüyordu.
      vec2 sn=vec2(.9912,-.1329);float planeD=arcD(p),refr=mix(1.,smoothstep(.4,2.6,shoreDist),eastShore(p));
      // Açıkta sırtlar düz çizgi değil: yavaş kayan gürültüyle bükülür, aralıkları yer yer açılıp daralır (kıyıya yakın
      // refr=0, orada karaya vuruş saati değişmez).
      float warp=refr*(noise(p*.23+vec2(time*.012,0.))*1.2+noise(p*.85-vec2(0.,time*.02))*.35);
      // Kıyıda da düzenli bantlar olmasın: sırtlar kıyıya hafif açıyla gelir (düz dalganın bir kısmı korunur), aralıkları
      // ve kıvrımları yavaş kayan gürültüyle rastgele değişir. Hepsi su çizgisinde sıfırlanır: vuruş saati değişmez.
      float nearR=smoothstep(.04,.9,shoreDist)*(1.-refr);
      float refrA=max(refr,.32*nearR);
      float jitter=smoothstep(.04,.9,shoreDist)*(1.-smoothstep(9.,14.,shoreDist))*(noise(p*.75+vec2(time*.025,-time*.018))*1.15+noise(p*2.3-vec2(time*.04,0.))*.3+noise(p*.31-vec2(0.,time*.012))*.6);  // bütün kıyılarda
      float phase=TAU*(waveDist(mix(shoreDist,planeD,refrA))/.60+time*.34+noise(p*.48)*.22+noise(p*1.65)*.045+warp+jitter);
      vec2 outward=shoreDist<14.?outwardAt(uv):vec2(0.);vec2 travel=normalize(mix(-outward,arcDir(p),refr)+vec2(.0001));
      float crest=pow(.5+.5*cos(phase),13.);float swell=cos(phase-.95);

      // Açık deniz: dalga tepeleri rüzgâra dik, rüzgâr yönünde (varsayılan batıdan doğuya) ilerler; kıyıya ~150 m kala
      // kıyıya koşan dalgalara (phase) geçer, böylece karaya vuruş ve köpük eskisi gibi senkron kalır.
      // Kıyıya koşan dalga sırtları (phase) bütün körfezde (~0,9–1,4 km açığa kadar) görünür ve karaya vuruşla aynı
      // saatte ilerler; rüzgâr dalgaları onların üstünde hafif bir katman, ancak daha açıkta baskın olur.
      float openSea=smoothstep(9.,14.,shoreDist),windMix=smoothstep(.8,3.,shoreDist),windW=mix(.45*windMix,1.,openSea);
      // Düzensiz açık deniz: konum gürültüyle bükülür (tepeler kıvrılır), iki dalga treni (rüzgâr yönü ve ~35° yan) farklı
      // boy ve hızda akar, rüzgârla kayan gürültü maskeleri tepeleri yer yer söndürür; böylece düz çizgiler yerine dağınık dalgalar.
      vec2 wdir=normalize(uCloudDir+vec2(.0001)),wd2=mat2(.819,.574,-.574,.819)*wdir;
      vec2 openSlope=vec2(0.);
      float openBand=0.;
      if(windW>0.) windWaves(p,wdir,wd2,openSlope,openBand);
      vec2 waveDir=normalize(mix(travel,wdir,openSea)+vec2(.0001));
      float broken0=smoothstep(.2,.7,noise(p*1.3+vec2(time*.02,-time*.015)));
      // The surface pattern rides on the same crests that run in to the shore (was two fixed diagonal wave trains).
      // Rüzgâr: wf ≈ 1 varsayılan esintide (görünüm aynı kalır), fırtınada ~3. Rüzgâr yönünde kısa dalgacıklar (chop),
      // hamle lekeleri (catspaw: rüzgârla kayan, daha pürüzlü koyu yamalar) ve kuvvetli rüzgârda açık denizde beyaz köpük.
      float wf=clamp(uWindStrength*(.9+.35*uWindGust),.25,3.);
      // Rüzgârla asimetrik dalga: kıyı tarafında dik ön yüz, arkada yatık sırt; rüzgâr arttıkça daha asimetrik.
      float aph=phase-(.45+.2*clamp(wf,0.,2.)+.25*(1.-refr)*noise(p*.6+9.))*(1.-cos(phase));
      // Çalkantı: sırtlar parça parça (rüzgârla kayan maske yer yer söndürür) ve ~20° yandan gelen, daha kısa ve hızlı
      // ikinci bir dalga takımı onlarla kesişir; su sahile doğru düzensizce çalkalanarak akar.
      vec2 sn2=mat2(.94,.34,-.34,.94)*sn;
      float ph2b=TAU*(dot(vec2(-7.5,1.2)-p,sn2)/.37+time*.47+noise(p*.6+3.3)*.9+noise(p*1.9)*.2);
      float segA=mix(.35+.65*smoothstep(.15,.75,noise(p*.9-sn*time*.05+3.)),.25+.75*smoothstep(.2,.7,noise(p*.45-sn*time*.06)),refr);  // kıyıda da sırtlar parça parça: sürekli şerit deseni olmaz
      float segB=smoothstep(.35,.8,noise(p*.6+7.1-sn2*time*.08))*refr;
      float cat=noise(p*.32-uCloudDir*uWindTime*.55*max(uWindStrength,.2));cat=smoothstep(.35,.8,cat)*(.4+uWindGust);
      float chopPh=dot(p,uCloudDir)*8.-uWindTime*2.4+noise(p*.9)*2.;
      vec2 slope=((-travel*(cos(aph)*.042+cos(aph*1.9+1.3)*.012)*segA-sn2*cos(ph2b)*.022*segB)*(1.-openSea)+openSlope*windW+uCloudDir*11.8*cos(c)*.0045)*waveStrength*mix(1.,wf,d);
      slope+=uCloudDir*cos(chopPh)*.010*wf*(.6+.8*cat)*d*waveStrength;
      #ifndef NO_COAST
      slope+=outward*swell*.105*coastEnergy*waveStrength;
      #else
      slope*=smoothstep(.02,2.6,shoreDist);
      #endif
      // Ölü dalganın eğimi: tepeler güneşe dönük yüzde aydınlık, arka yüzde gölgeli; dalga ayarından bağımsız.
      #ifdef SWELL_FIELD
      vec3 sea=sampleSwell(p);
      float swH=sea.z;
      vec2 swG=sea.xy;
      #else
      float swH=seaSwell(p);
      #ifdef FAST_SWELL
        // Change basis from screen derivatives to world x/z. Guard edge-on triangles.
        vec2 dx=dFdx(p),dy=dFdy(p);
        float det=dx.x*dy.y-dx.y*dy.x;
        vec2 swG=vec2(dy.y,-dy.x)*dFdx(swH)+vec2(-dx.y,dx.x)*dFdy(swH);
        swG=clamp(swG*sign(det)/max(abs(det),.0000001),vec2(-6.),vec2(6.));
      #else
        vec2 swG=vec2(seaSwell(p+vec2(.07,0.))-seaSwell(p-vec2(.07,0.)),seaSwell(p+vec2(0.,.07))-seaSwell(p-vec2(0.,.07)))/.14;
      #endif
      #endif
      slope+=swG*.065*(1.-riverOnly);
      // Azmak ve dereler: denizdeki gibi dalga sırtları, ama akış haritasının yönünde (Azmak'ın OSM çizgisi akış yönünde
      // çizilir) akıntıyla aşağı doğru ilerler; asimetrik (dik ön yüz), parça parça, yer yer kıvrılır.
      vec4 rvF=riverOnly>0.?texture2D(flowMap,clamp(uv,0.,1.)):vec4(0.);float rvW=smoothstep(.15,.6,rvF.a)*riverOnly;vec2 rvDir=normalize(rvF.rg*2.-1.+vec2(.0001));
      /* 2026-12-12: the old criss-cross ridges are gone: their phase grew with the absolute position (dot(p,dir)), so every small turn of the flow squeezed them into moiré contour lines along the banks */
      gOrbit=sin(aph);
      vec3 rn=ripples(p,waveDir,riverOnly)*mix(1.,.45+.9*noise(p*.13+vec2(time*.01,0.)),openSea)*mix(1.,.7,smoothstep(.5,2.,shoreDist)*(1.-riverOnly));
      // Dalgacıklar kıyıya koşan sırtlarda toplanır, aralarda söner: dalga gibi okunan bantlar, karaya vuruşla aynı saatte.
      float crestMod=clamp(pow(.5+.5*cos(aph-.35),3.)*segA+pow(.5+.5*cos(ph2b),3.)*segB*.75,0.,1.2);rn*=mix(1.,.6+.85*crestMod,(1.-openSea)*(1.-riverOnly));  // geniş ölçekte dalgacık yoğunluğu değişir
      vec3 N=normalize(vec3(-slope.x,1.,-slope.y)+vec3(rn.x,0.,rn.y)*.55*rippleStrength*clamp(.55+.45*wf,.4,1.8)*(.8+.5*cat));vec3 V=normalize(cameraPosition-wpos),L=normalize(lightDirection),H=normalize(V+L);
      float fresnel=pow(1.-clamp(dot(N,V),0.,1.),3.4),spec=pow(max(dot(N,H),0.),35.);
      // Sharp sun glitter on the ripples (Water.js: reflect the light about the surface normal, shininess ~100).
      float rdot=max(dot(V,reflect(-L,N)),0.);
      // Daha yoğun ışık kırılmaları: keskin parıltının yanında daha geniş bir parıltı; ikisi de ölü dalganın güneşe dönük
      // tepelerinde toplanır, çukurlarda söner.
      float glint=(pow(rdot,glintSharpness)+pow(rdot,glintSharpness*.3)*.35*smoothstep(1.,2.5,shoreDist))*(1.-moon)*glintStrength*(.55+.9*smoothstep(-.4,.8,swH));
      // Pırıltı: güneşin yansıdığı bölgede küçük, keskin beyaz noktalar yanıp söner (dalgacık yüzlerinden gelen ışık).
      vec2 gq=p*vec2(8.,10.)+rn.xy*1.2,gc=floor(gq);float gh=hash(gc),gt=fract(time*(1.3+gh*1.7)+gh*9.);
      float spark=step(.94,gh)*smoothstep(.4,.1,length(fract(gq)-.5))*smoothstep(.0,.15,gt)*(1.-smoothstep(.25,.5,gt))*(pow(max(dot(N,H),0.),14.)*.5+pow(rdot,6.)*2.5)*(1.-moon)*glintStrength*smoothstep(-.2,.6,swH+.3);
      vec3 col=mix(shallows,ocean,smoothstep(0.,.36,d));col=mix(col,deep,smoothstep(.58,1.,d)*.76);
      /* 2026-12-12: the Azmak takes the open sea's deep-water colour (it is ~3 m deep), shallowing only right at its banks */
      float azW=rvW*smoothstep(-15.6,-17.6,p.y)*smoothstep(-12.4,-11.4,p.x)*(1.-step(9.5,p.x))*step(-28.5,p.y);
      float gkW=riverOnly*(1.-smoothstep(.05,.3,rvF.a))*(1.-smoothstep(.25,.7,shoreDist));  /* the Gökçe streams (no flow map) */
      float azL=max(azW,gkW);  /* the Azmak's water look, shared with the Gökçe streams */
      col=mix(col,mix(shallows,ocean,.55)*vec3(1.,1.12,1.1)+vec3(0.,.04,.045),azL*smoothstep(.01,.09,shoreDist));  /* clear, bright turquoise (was the deep sea colour: too dark) */
      col=mix(col,mix(ocean,deep,.45)*vec3(.95,1.06,1.06),gkW*smoothstep(.05,.28,shoreDist)*.75);
      col=mix(col,mix(ocean,deep,.8)*vec3(.9,1.04,1.06),azW*smoothstep(.01,.07,shoreDist)*.9);  /* 2026-12-12: the Azmak deep from its mouth to İnişdibi: only a thin light rim at the banks, a dark deep teal across the rest */  /* the Azmak is narrower: its middle is reached sooner */  /* 2026-12-12: depth across the channel, as in the Gökçe streams: light at the banks, a deep teal in the middle */vec3 baseCol=col;
      float caustics=pow(.5+.5*sin(p.x*18.+sin(p.y*11.+time*.65)*1.6)*sin(p.y*16.+time*.44),7.);
      col*=.92+.15*slow+(((sin(aph)*.57+sin(aph*1.9+1.3)*.43)*segA+sin(ph2b)*.5*segB)*(1.-openSea)*1.9*mix(.5,1.,smoothstep(.2,1.6,shoreDist))+openBand*windW)*.027*waveStrength+swell*.075*coastEnergy*waveStrength;
      // Dalga sırtı: her sırtın tepesi hafifçe parlar, kıyıya yaklaştıkça belirginleşir ve kıyıdaki köpük bandına bağlanır.
      float ridge=(pow(.5+.5*cos(aph-.35),7.)*segA+pow(.5+.5*cos(ph2b),9.)*segB*.5)*(1.-openSea)*.6*mix(.5,1.,smoothstep(.2,1.6,shoreDist))*(.6+.4*broken0);  // kıyı dibinde sırt parlaması yumuşak
      col*=1.+ridge*.11*clamp(rippleStrength,0.,2.)*(1.-riverOnly);
      col*=1.+dot(rn.xy,normalize(L.xz+vec2(.0001)))*.07*rippleStrength;
      col*=1.+swH*.11*(1.-riverOnly);  /* Azmak sırtları: tepe aydınlık, çukur gölgeli */col=baseCol*pow(max(col/baseCol,vec3(.01)),vec3(waterContrast));  /* Render › Water contrast: dalga, dalgacık ve gölge farkını büyütür/küçültür */  // ölü dalga tepesi açık, çukuru koyu (gölge)  // ripples catch the light (independent of the swell setting)
      col=mix(col,col*vec3(.8,1.14,.88)+vec3(0.,.04,.015),rvW*.85*(1.-azW));  // the Azmak and the streams: a brighter, greener water
      /* 2026-12-12: the current shows as long, thin streaks drawn out along the flow and sliding downstream, faster mid-stream than by the banks */
      /* The Gökçe streams have no flow map: their current runs along the banks (the shore's tangent), toward wider water. */
      if(riverOnly>0.)col=riverBands(col,p,uv,rvDir,rvW,gkW,shoreDist,outward);
      col=mix(col,foam,caustics*(1.-d)*.042);col=mix(col,skyColor,clamp((.11+fresnel*.27)*reflection*skyReflection*(1.-.5*rvW*(1.-azW)),0.,1.));glint*=1.-.9*rvW*(1.-azW);spark*=1.-rvW*(1.-azW);spec*=1.-.7*rvW*(1.-azW);  /* the Azmak sparkles like the Gökçe streams; only the narrow streams stay calm */  /* the Azmak sparkles again; the narrow streams stay calm */col+=lightColor*(spec*.14+moon*pow(max(dot(N,H),0.),17.)*.20)*sun*waveStrength*reflection*specularReflection+mix(lightColor,vec3(1.),.6)*(glint*2.1+spark*4.)*sun*specularReflection*(.35+.65*d)*waterCloud;
      // Extend the hull silhouette toward the camera and break it up with the surface ripples.
      if((reflection>0.||moon>.01)&&all(greaterThanEqual(p,boatReflectionBounds.xy))
         &&all(lessThanEqual(p,boatReflectionBounds.zw))){
        for(int i=0;i<MAX_REFLECTING_BOATS;i++){
          if(i>=boatReflectionCount)break;
          vec4 hull=boatReflectionFootprints[i],tint=boatReflectionTints[i],pose=boatReflectionPose[i];
          vec2 offset=p-hull.xy;
          if(dot(offset,offset)>12.25*hull.w*hull.w)continue;
          vec2 towardEye=normalize(cameraPosition.xz-hull.xy+vec2(.0001));
          // Mirror image: each part of the boat at height h shows h·cot(view elevation) toward the viewer, so the
          // reflection's reach follows the boat's own height and the camera's angle, and its shape the hull's heading;
          // a heeling or pitching hull leans its image the same way.
          vec3 eye=normalize(cameraPosition-vec3(hull.x,0.,hull.y));float cotE=clamp(length(eye.xz)/max(eye.y,.12),.15,4.);
          float reach=max(pose.x*cotE,hull.w*.12);
          float travel=clamp(dot(offset,towardEye),0.,reach);
          float fade=1.-smoothstep(reach*.25,reach,travel);
          vec2 bow=vec2(sin(hull.z),cos(hull.z)),across=vec2(bow.y,-bow.x);
          float hgt=travel/max(cotE,.15);
          vec2 lean=(across*sin(pose.y)+bow*-sin(pose.z))*hgt;
          vec2 ripple=rn.xy*min(rippleStrength,2.)*hull.w*(.08+.18*travel/reach);
          vec2 local=offset-towardEye*travel+ripple+lean;
          vec2 shape=vec2(dot(local,bow)/hull.w,dot(local,across)/(tint.w*1.9));
          float silhouette=1.-smoothstep(.35,1.,dot(shape,shape));
          float bands=.64+.36*sin(dot(p,towardEye)*52.+time*3.+rn.x*8.);
          float amount=silhouette*fade*bands*mix(.30,.34,moon)*clamp(reflection,0.,1.);
          vec3 nightTint=mix(moonColor,vec3(.70,.79,.89),.72)*mix(.43,.80,max(tint.r,max(tint.g,tint.b)));
          col=mix(col,mix(tint.rgb,nightTint,moon),amount);
          // Warm window light falls onto the water on both sides of the hull.
          vec2 spillOffset=offset+rn.xy*hull.w*.13;
          vec2 spill=vec2(dot(spillOffset,bow)/(hull.w*1.9),dot(spillOffset,across)/(hull.w*.85));
          float lightFalloff=1.-smoothstep(.06,1.,dot(spill,spill));
          float spillStrength=mix(.13,.28,smoothstep(.15,.48,hull.w));
          col+=vec3(1.,.55,.23)*moon*spillStrength*lightFalloff*bands;
        }
      }
      // The concrete pier sits in the water: a soft dark contact band along its sides, the sun's shadow cast beside
      // it, and its pale deck mirrored toward the viewer, broken up by the ripples.
      if(pierWidth>0.){
        vec2 pa=pierSeg.xy,ab=pierSeg.zw-pierSeg.xy;float ab2=dot(ab,ab);
        vec2 c0=p-pa;float d0=length(c0-ab*clamp(dot(c0,ab)/ab2,0.,1.));
        if(d0<pierWidth*6.){
          vec2 sunDir=normalize(L.xz+vec2(.0001)),c1=p+sunDir*pierWidth*.9-pa;float d1=length(c1-ab*clamp(dot(c1,ab)/ab2,0.,1.));
          float contact=1.-smoothstep(pierWidth*.95,pierWidth*2.4,d0+rn.x*.02);
          float castShade=(1.-smoothstep(pierWidth*.7,pierWidth*1.25,d1+rn.y*.03))*(1.-moon*.7);
          col*=1.-clamp(contact*.32+castShade*.26,0.,.5);
          vec2 tE=normalize(cameraPosition.xz-(pa+ab*.5)+vec2(.0001));
          vec3 pEye=normalize(cameraPosition-vec3(p.x,0.,p.y));float pReach=.075*clamp(length(pEye.xz)/max(pEye.y,.12),.15,4.);
          vec2 cB=p+rn.xy*min(rippleStrength,2.)*pierWidth*.35-pa;float d2=1e3;
          for(int s=1;s<=PIER_TAPS;s++){vec2 c2=cB-tE*pReach*float(s)/float(PIER_TAPS);d2=min(d2,length(c2-ab*clamp(dot(c2,ab)/ab2,0.,1.)));}
          float mirror=(1.-smoothstep(pierWidth*.8,pierWidth*1.15,d2))*(.6+.4*noise(p*30.+rn.xy*4.+time*.3));
          vec3 nightPier=mix(moonColor,vec3(.70,.79,.89),.72)*.45;
          col=mix(col,mix(pierTint*sun*.92,nightPier,moon),mirror*.42*clamp(reflection,0.,1.));
        }
      }
      // Harbour light at the pier head: a warm pool of light on the water round it and its reflection, a rippling
      // path of light running from the light's foot toward the viewer (as the street lamps' light on the ground).
      if(beaconLight>0.){
        vec2 bo=p-beaconPos.xz;float br2=dot(bo,bo);
        if(br2<36.){
          vec2 bE=normalize(cameraPosition.xz-beaconPos.xz+vec2(.0001)),bS=vec2(bE.y,-bE.x);
          vec3 bEye=normalize(cameraPosition-vec3(beaconPos.x,0.,beaconPos.z));float bCot=clamp(length(bEye.xz)/max(bEye.y,.12),.15,4.);
          float bAlong=dot(bo,bE),bSide=dot(bo,bS)+rn.x*.025*min(rippleStrength,2.),bReach=beaconPos.y*bCot*1.5+.1;
          float bWidth=.045+.05*clamp(bAlong/bReach,0.,1.);  /* a little blurred */
          float bStreak=smoothstep(-.06,.04,bAlong)*(1.-smoothstep(bReach*.4,bReach,bAlong))*smoothstep(bWidth+fwidth(bSide)*12.,max(bWidth-fwidth(bSide)*12.,0.),abs(bSide))
            *(.88+.12*noise(p*8.+rn.xy*1.5+vec2(0.,time*.3)));
          float bPool=exp(-br2/.07)*.5+exp(-br2/.5)*.14;
          // The turning beam sweeps over the water: where it falls, the surface lights up in a band broken into
          // glints and pieces by the ripples, fading with distance from the light.
          // Mirror image of the beam: it lies under the beam, shifted toward the viewer by the light's height ×
          // cot(view angle), and reaches far over the bay; it is strongest where the water faces the eye (Fresnel).
          vec2 bq=bo+rn.xy*.06*min(rippleStrength,2.);  /* starts at the beacon's foot on the water */
          float bDist=length(bq),bCos=abs(dot(bq/max(bDist,.0001),beaconDir));
          float bFresnel=.55+.45*pow(1.-clamp(V.y,0.,1.),2.);
          float bEdge=max(fwidth(bCos)*6.,.0002),bCore=.9972-.002*clamp(bDist/3.,0.,1.);  /* 6 px soft edge across the beam's angle */
          float bFan=smoothstep(bCore-bEdge,bCore+bEdge,bCos)*smoothstep(.05,.3,bDist)*(1.-smoothstep(.9,3.,bDist))*bFresnel;
          float bBreak=.85+.15*noise(p*5.+rn.xy*1.5+vec2(time*.2,-time*.15))+pow(max(dot(N,normalize(normalize(vec3(bo.x,beaconPos.y*1.5,bo.y)*-1.)+V)),0.),40.)*.5;
          /* a smooth glowing band: bright near the light, fading out along the beam */
          col+=vec3(1.,.89,.66)*beaconLight*(bPool*1.5+bStreak*1.2+bFan*bBreak*(1.-smoothstep(.2,3.,bDist)*.7)*1.4);  /* the lantern's own pale warm light */
        }
      }
      // A broad daylight reflection, anchored to the bay and broken up by the moving surface.
      if(moon<.999&&reflection>0.&&sunReflection>0.){
        vec2 axis=vec2(sin(sunReflectionAngle),-cos(sunReflectionAngle));
        vec2 delta=p-sunReflectionCenter;
        vec2 reflectionUV=vec2(dot(delta,vec2(-axis.y,axis.x)),dot(delta,axis))
          /(vec2(4.2,8.2)*sunReflectionSize);
        float halo=1.-smoothstep(.04,1.,length(reflectionUV+rn.xy*.08));
        float shimmer=.64+.36*noise(p*6.+rn.xy*2.5+vec2(time*.12,-time*.08));  /* irregular, no stripes */
        col+=sunReflectionColor*sunReflection*reflection*(1.-moon)*halo*(.11+.23*shimmer)*waterCloud;
      }
      // Broad circular reflection using a radial shader falloff, without the old vertical light path.
      if(moon>.01&&reflection>0.&&(moonReflection>0.||waterSparkle>0.)){
        vec2 radial=(p-moonCenter)/(7.0*max(.25,moonReflectionWidth));
        float halo=exp(-dot(radial,radial)*1.7);
        float ripple=.65+.35*sin(a*.8+b*.7+slow*3.);
        vec2 cell=floor(p*vec2(22.,34.));float g=hash(cell+floor(time*2.6+hash(cell)*7.));
        float spark=smoothstep(.965,1.,g)*(.55+.45*sin(time*9.+hash(cell)*TAU));
        col+=moonColor*moon*reflection*(halo*moonReflection*(.65+ripple*.23+spark*.95*waterSparkle)+spark*.12*waterSparkle*(.35+.65*d));
      }
      float white=0.,crestWhite=0.;
      if(shoreDist<10.&&foamStrength>0.)
        shoreline(col,p,shoreDist,coastEnergy,exposure,riverOnly,phase,crest,outward,rvDir,rvW,white,crestWhite);
      col=mix(col,foam,white);col*=sun*(fillLight+keyLight*waterCloud*max(dot(N,L),0.));  // bulut gölgesi suyun da güneşini keser
      // Dalga köpüğü gerçek beyaz: ışıklandırmadan sonra, mavimsi köpük rengi yerine kırık beyaz; bulut gölgesinde biraz
      // söner, gece ay ışığının rengini alıp kararır.
      vec3 whiteFoam=mix(vec3(.97,.985,1.),moonColor*.55+vec3(.12),moon)*sun*(.82+.18*waterCloud);
      col=mix(col,whiteFoam,crestWhite*(1.-.5*moon));
      if(length(p-vec2(${DISC.x.toFixed(2)},${DISC.z.toFixed(2)}))>${DISC.r.toFixed(2)})discard;  // the round map (DISC)
      float bx=extent.x*.5-abs(p.x),bz=min(extent.y*.5-p.y,p.y+extent.y*.5-7.),bw=max(edgeWidth,.0001);
      float borderFade=edgeWidth<=0.?1.:smoothstep(0.,bw,bx)*smoothstep(0.,bw,bz);col=mix(skyColor,col,borderFade);
      // The water thins out over the last ~30 m to the shore, so the wet sand under it shows and the edge is soft.
      float edgeAlpha=outside?1.:smoothstep(.425,.43+.045+.12*feather,texture2D(shorelineMask,uv).a)*mix(shoreClear,1.,smoothstep(0.,clearWidth,shoreDist));
      gl_FragColor=vec4(col,colorPass?1.:edgeAlpha);  // the Azmak is clear enough to show its stone bed (2026-12-12)
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  const segments=360;material.transparent=true;  // ~0.3 world units a quad: enough for the low swell, half the vertices of 260
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(WIDTH,DEPTH,segments,Math.max(1,Math.round(segments*DEPTH/WIDTH))),material);mesh.rotation.x=-Math.PI/2;mesh.position.y=-.015;mesh.renderOrder=-1;mesh.name='Animated Gulf of Gökova';scene.add(mesh);return material;
}

// The terrain's own surface height: the same triangle the terrain mesh draws (its cells are split from (i+1, j) to
// (i, j+1)), not the bilinear field height, so a road laid on it never dips under a terrain ridge between samples.
export function surfaceHeight(field,x,z){
  const {nx,nz,stride,heights}=field,[u,v]=worldUV(x,z),fx=Math.min(nx-1e-6,Math.max(0,u*nx)),fz=Math.min(nz-1e-6,Math.max(0,v*nz)),i=Math.floor(fx),j=Math.floor(fz),p=fx-i,q=fz-j;
  const a=heights[j*stride+i],b=heights[j*stride+i+1],c=heights[(j+1)*stride+i],d=heights[(j+1)*stride+i+1];
  if(field.facets){const y=facetHeight(field.facets,heights,stride,fx,fz);if(y!==null)return y;}
  return p+q<=1?a+(b-a)*p+(c-a)*q:d+(c-d)*(1-p)+(b-d)*(1-q);
}
// Roads as continuous ribbons: every road is one strip with mitred joints (no gaps on the outside of a bend, no
// overlapping quads on the inside), a round cap at its ends and at sharp bends so junctions and hairpins stay
// closed, sampled every ~6 m across three lanes of vertices so it follows the terrain without sinking into it.
const ROAD_LAYERS={'false,true':0,'false,false':1,'true,true':2,'true,false':3};
// Painted shore rock: from the pier westward along the whole shore (~3 km), following the shoreline. Roads give way to it.
function shoreRockAt(field,pier,x,z){
  if(!pier)return 0;const dx=x-pier.x,dz=z-pier.z,along=-.75*dx-.66*dz,radius=Math.hypot(dx,dz);
  // Starts just west of the pier: the islet on the pier's east side (toward the Azmak mouth) keeps its own ground.
  if(along<=.25||radius>=32)return 0;const bank=Math.abs(field.shoreDistance(x,z));
  return (1-smooth(.08,.36,bank))*smooth(.25,.55,along)*(1-smooth(29,32,radius))*(1-moyArea(x,z));
}
function roadMesh(field,paths,major,edge=false){
  const verts=[],ids=[];const layer=ROAD_LAYERS[`${major},${edge}`],lift=(edge?.034:.045)+layer*.002;
  const inside=(x,z)=>Math.abs(x)<=WIDTH/2&&Math.abs(z)<=DEPTH/2;
  const yy=(x,z)=>Math.max(.045,surfaceHeight(field,x,z)+lift);
  const pier=pierLanding(field),dry=(x,z)=>!field.isWater(x,z)&&shoreRockAt(field,pier,x,z)<.35;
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
  const cobbled=!major&&!edge;if(cobbled){const uv=[];for(let i=0;i<verts.length;i+=3)uv.push(verts[i]/COBBLE_TILE,verts[i+2]/COBBLE_TILE);geom.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));}
  // Main roads are asphalt (dark grey with a pale shoulder); the others are cobbled (arnavut kaldırımı).
  // Drawn just in front of the terrain (and the wider verges behind the road beds), so nothing flickers through.
  const material=new THREE.MeshStandardMaterial({color:edge?(major?'#8a877d':'#aaa58e'):(major?'#48494c':'#d9d5cb'),map:cobbled?cobbleTexture():null,roughness:1,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1-layer,polygonOffsetUnits:-2-layer*2});
  // The cobbled roads and their verges are see-through, so the ground's colour and grass show through the stones.
  // A stencil mark per layer lets each pixel be blended once, so the overlapping pieces of a ribbon (bends, caps,
  // junctions) do not stack into darker spots. Material flags only: no extra pass.
  if(!major){Object.assign(material,{transparent:true,opacity:edge?.42:.68,depthWrite:false,stencilWrite:true,stencilRef:layer+1,stencilFunc:THREE.NotEqualStencilFunc,stencilZPass:THREE.ReplaceStencilOp});}
  const mesh=new THREE.Mesh(geom,material);mesh.receiveShadow=true;mesh.renderOrder=1+layer;return mesh;
}
export function addRoads(scene,field,roads){for(const major of [false,true])for(const edge of [true,false]){const m=roadMesh(field,roads,major,edge);if(m)scene.add(m);}const line=centreLines(field,roads);if(line)scene.add(line);}

// Dashed yellow centre line on the main roads: its own thin ribbon (one quad strip per dash, 1.3 m wide) laid just
// above the road bed in a muted, half-transparent paint that takes the scene light (no glow at night), so it reads as a
// worn line on the asphalt instead of popping out.
// Where two carriageways run side by side (the divided D400) only one of them draws the line, half-way between the
// two, so it stays a single line.
function centreLines(field,roads){const rockPier=pierLanding(field);
  const MAJOR_KIND=/trunk|primary|secondary|motorway/,HALF=.0065,DASH=.12,GAP=.10,STEP=.03;
  const majors=roads.filter(r=>MAJOR_KIND.test(r.kind)),segs=[];
  majors.forEach((r,ri)=>{for(let k=1;k<r.points.length;k++)segs.push({ri,a:r.points[k-1],b:r.points[k]});});
  const cells=new Map(),key=(x,z)=>`${Math.floor(x)},${Math.floor(z)}`;
  for(const s of segs){const n=Math.ceil(Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1])/.5)+1;for(let i=0;i<=n;i++){const k=key(s.a[0]+(s.b[0]-s.a[0])*i/n,s.a[1]+(s.b[1]-s.a[1])*i/n);if(!cells.has(k))cells.set(k,new Set());cells.get(k).add(s);}}
  const twin=(x,z,dx,dz,ri)=>{let best=null,bd=.3;for(let ox=-1;ox<=1;ox++)for(let oz=-1;oz<=1;oz++)for(const s of cells.get(key(x+ox,z+oz))||[]){if(s.ri===ri)continue;const ex=s.b[0]-s.a[0],ez=s.b[1]-s.a[1],l=Math.hypot(ex,ez);if(!l)continue;if(Math.abs((ex*dx+ez*dz)/l)<.85)continue;let t=((x-s.a[0])*ex+(z-s.a[1])*ez)/(l*l);t=Math.max(0,Math.min(1,t));const cx=s.a[0]+ex*t,cz=s.a[1]+ez*t,d=Math.hypot(cx-x,cz-z);if(d<bd){bd=d;best={ri:s.ri,x:cx,z:cz};}}return best;};
  const verts=[],ids=[],inside=(x,z)=>Math.abs(x)<=WIDTH/2&&Math.abs(z)<=DEPTH/2;
  const y=(x,z)=>Math.max(.045,surfaceHeight(field,x,z)+.045+3*.002)+.003;
  majors.forEach((road,ri)=>{
    let run=[road.points[0]];const runs=[];
    for(let k=1;k<road.points.length;k++){const [ax,az]=road.points[k-1],[bx,bz]=road.points[k];if(Math.hypot(bx-ax,bz-az)>12){if(run.length>1)runs.push(run);run=[road.points[k]];}else run.push(road.points[k]);}
    if(run.length>1)runs.push(run);
    for(const pts0 of runs){
      const pts=[pts0[0]];for(let k=1;k<pts0.length;k++){const [ax,az]=pts0[k-1],[bx,bz]=pts0[k],n=Math.max(1,Math.ceil(Math.hypot(bx-ax,bz-az)/STEP));for(let j=1;j<=n;j++)pts.push([ax+(bx-ax)*j/n,az+(bz-az)*j/n]);}
      let along=0,strip=null;
      const close=()=>{if(strip&&strip.length>=2){const base=verts.length/3;for(const v of strip)verts.push(...v);for(let k=1;k<strip.length/2;k++){const a=base+(k-1)*2,b=base+k*2;ids.push(a,b,a+1,a+1,b,b+1);}}strip=null;};
      for(let k=0;k<pts.length;k++){
        if(k)along+=Math.hypot(pts[k][0]-pts[k-1][0],pts[k][1]-pts[k-1][1]);
        let p=pts[k];const q=pts[Math.min(pts.length-1,k+1)],o=pts[Math.max(0,k-1)];let dx=q[0]-o[0],dz=q[1]-o[1];const l=Math.hypot(dx,dz)||1;dx/=l;dz/=l;
        const other=twin(p[0],p[1],dx,dz,ri);if(other)p=[(p[0]+other.x)/2,(p[1]+other.z)/2];
        const on=along%(DASH+GAP)<DASH&&(!other||ri<other.ri)&&inside(p[0],p[1])&&!field.isWater(p[0],p[1])&&shoreRockAt(field,rockPier,p[0],p[1])<.35;
        if(!on){close();continue;}
        strip??=[];const nx=-dz*HALF,nz=dx*HALF;strip.push([p[0]+nx,y(p[0]+nx,p[1]+nz),p[1]+nz],[p[0]-nx,y(p[0]-nx,p[1]-nz),p[1]-nz]);
      }
      close();
    }
  });
  if(!ids.length)return null;
  const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geom.setIndex(ids);
  const mesh=new THREE.Mesh(geom,new THREE.MeshLambertMaterial({color:'#cfae5a',transparent:true,opacity:.55,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-10}));
  mesh.renderOrder=6;mesh.name='Road centre lines';return mesh;
}

export const REED_THIN=.3;   // share of reed clumps left out everywhere (2026-12-11: %30 seyrek)
export const REED_SCALE=.6;   // sazlık boyu (2026-12-11: %60)
export const TREE_HEIGHT=2*.85, TREE_WIDTH=1.5*.85;   // ağaç modellerinin boy ve genişlik çarpanı (2026-12-11: hepsi %85) (orman, okaliptüs yolu, elle yerleştirilen ağaçlar)
const std = (extra={}) => new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,metalness:0,...extra});
function instances(scene,geometry,items,{cast=true,receive=true,material=std(),scatter}={}){
  if(!items.length)return null;const mesh=new THREE.InstancedMesh(geometry,material,items.length),dummy=new THREE.Object3D(),color=new THREE.Color();
  items.forEach((p,i)=>{dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(p.rx||0,p.r||0,p.rz||0);dummy.scale.set(p.sx??1,p.sy??1,p.sz??1);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);if(p.c)mesh.setColorAt(i,color.set(p.c));});
  // Bitkiler (w = [zemin y, boy, esneklik] taşıyan örnekler) rüzgârla eğilir; gölgeleri de onlarla birlikte (wind.js).
  if(scatter)mesh.userData.scatter=scatter;
  if(items.some(p=>p.w)){setWindAttribute(mesh,items);installWind(material);if(cast)mesh.customDepthMaterial=windDepthMaterial();}
  mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.castShadow=cast;mesh.receiveShadow=receive;mesh.computeBoundingSphere();scene.add(mesh);return mesh;
}


const ROUND=new THREE.IcosahedronGeometry(1,1),OAK=new THREE.IcosahedronGeometry(1,0);
// Houses are placed by hand in the studio (houses.js); the old procedurally scattered villages are gone.

function reedgeometry(){const v=[],r=randomSeed(817);for(let i=0;i<15;i++){const a=r()*Math.PI*2,bx=Math.cos(a)*r()*.12,bz=Math.sin(a)*r()*.12,x=Math.cos(a)*(.12+r()*.20),z=Math.sin(a)*(.12+r()*.20),h=.37+r()*.36,w=.0028+r()*.0035;v.push(bx-w,0,bz,bx+w,0,bz,x,h,z,bx-w,0,bz,x,h,z,bx+(x-bx)*.6,h*.55,bz+(z-bz)*.6+.0045);}  /* ince yapraklar (2026-12-11: yarı kalınlık) */const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.computeVertexNormals();
  /* darker toward the foot of the clump, so it settles into the ground */const c=[];for(let i=1;i<v.length;i+=3){const t=Math.min(1,v[i]/.45);c.push(...Array(3).fill(.42+.58*t*(2-t)));}g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));return g;}

function grassTuftGeometry(){const r=randomSeed(359),v=[];for(let i=0;i<7;i++){const a=r()*6.283,dx=Math.cos(a),dz=Math.sin(a),x=(r()-.5)*.08,z=(r()-.5)*.08,h=.10+r()*.14,bend=.04+r()*.07,w=.012+r()*.009;v.push(x-dz*w,0,z+dx*w,x+dz*w,0,z-dx*w,x+dx*bend,h,z+dz*bend);}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.computeVertexNormals();return g;}

// The eucalyptus avenue (Ağaçlı Yol) along the D400's straight north stretch, from the junction north of Akçapınar
// to where the highway turns east: two rows east of the highway with the footpath between them (see geo.js).
function eucalyptusRows(field,local,houses){
  const highway=AVENUE_HIGHWAY.map(([lon,lat])=>toWorld(lon,lat)),rows=[],r=randomSeed(28581);
  for(const offset of AVENUE_ROWS){const line=offsetLine(highway,offset),distances=[0];
    for(let i=1;i<line.length;i++)distances.push(distances[i-1]+Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]));
    let segment=1;
    // Trees ~30 m apart; the second row is staggered half a step.
    for(let d=.12+(offset===AVENUE_ROWS[1]?.15:0);d<distances.at(-1);d+=.30){
      while(segment<line.length-1&&distances[segment]<d)segment++;
      const a=line[segment-1],b=line[segment],t=(d-distances[segment-1])/((distances[segment]-distances[segment-1])||1),px=mix(a[0],b[0],t),pz=mix(a[1],b[1],t);
      // No road-mask test: the rows sit at set distances from the highway and the footpath, just off both.
      if(field.isWater(px,pz)||houses.some(h=>Math.hypot(h.x-px,h.z-pz)<h.s*.6+.13))continue;
      rows.push({x:px,z:pz,y:field.height(px,pz),s:1.35+r()*.26,r:r()*Math.PI*2,c:['#7b985c','#688b55','#8da56a','#5d7d4c'][Math.floor(r()*4)]});
    }
  }
  return rows;
}

export function addNature(scene,field,local,houses,lowPower=false,reservations=[],batching=true){
  const random=randomSeed(1913),pine=[],pine2=[],pine3=[],trunks=[],umbrellas=[],oaks=[],cypress=[],bushes=[],reeds=[],reedHeads=[],grassTufts=[];
  const greens=['#527a49','#66894d','#6b9254','#82a06a','#486e55','#60815b','#71945d'];
  const houseCells=new Map();for(const h of houses){const k=`${Math.floor(h.x/2)},${Math.floor(h.z/2)}`;if(!houseCells.has(k))houseCells.set(k,[]);houseCells.get(k).push(h);}
  const nearHouse=(x,z)=>{const ix=Math.floor(x/2),iz=Math.floor(z/2);for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)for(const h of houseCells.get(`${ix+dx},${iz+dz}`)||[])if(Math.abs(h.x-x)<h.s*.55+.3&&Math.abs(h.z-z)<h.s*.55+.3)return true;return false;};
  const avenue=eucalyptusRows(field,local,houses),avenueCells=new Map(),avenueBounds={minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity};
  for(const p of avenue){const key=`${Math.floor(p.x)},${Math.floor(p.z)}`;if(!avenueCells.has(key))avenueCells.set(key,[]);avenueCells.get(key).push(p);avenueBounds.minX=Math.min(avenueBounds.minX,p.x-.48);avenueBounds.maxX=Math.max(avenueBounds.maxX,p.x+.48);avenueBounds.minZ=Math.min(avenueBounds.minZ,p.z-.48);avenueBounds.maxZ=Math.max(avenueBounds.maxZ,p.z+.48);}
  const nearAvenue=(x,z)=>{if(x<avenueBounds.minX||x>avenueBounds.maxX||z<avenueBounds.minZ||z>avenueBounds.maxZ)return false;const ix=Math.floor(x),iz=Math.floor(z);for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)if(avenueCells.get(`${ix+dx},${iz+dz}`)?.some(p=>Math.hypot(x-p.x,z-p.z)<.48))return true;return false;};
  // A tree's whole crown keeps off the roads (where the cars drive), not just its trunk.
  const roadNear=(x,z,r)=>{if(local.roadMask(x,z))return true;for(let i=0;i<8;i++){const a=i*Math.PI/4;if(local.roadMask(x+Math.cos(a)*r,z+Math.sin(a)*r))return true;}return false;};
  // Reserved spots (hand-placed trees, village details) in a 1-unit grid: each scatter point checks only the few
  // spots around it instead of every spot on the map (that full scan was most of the map's build time).
  const reservedCells=new Map();
  for(const p of reservations)for(let cz=Math.floor(p.z-p.r);cz<=Math.floor(p.z+p.r);cz++)for(let cx=Math.floor(p.x-p.r);cx<=Math.floor(p.x+p.r);cx++){const k=cx*4096+cz;let a=reservedCells.get(k);if(!a)reservedCells.set(k,a=[]);a.push(p);}
  const nearReserved=(x,z)=>{const a=reservedCells.get(Math.floor(x)*4096+Math.floor(z));if(!a)return false;for(const p of a)if(Math.hypot(x-p.x,z-p.z)<p.r)return true;return false;};
  const good=(x,z)=>kiteBeach(field,x,z)<.05&&moyBeach(field,x,z)<.05&&!field.isWater(x,z)&&!local.roadMask(x,z)&&!nearHouse(x,z)&&!nearReserved(x,z)&&!nearAvenue(x,z);
  const step=lowPower?.91:.68;
  for(let z=-DEPTH/2+.4;z<DEPTH/2-.3;z+=step)for(let x=-WIDTH/2+.3;x<WIDTH/2-.3;x+=step){
    const px=x+(random()-.5)*step*.9,pz=z+(random()-.5)*step*.9;
    if(!good(px,pz))continue;const h=field.elevation(px,pz),slope=field.slope(px,pz),wet=field.isWetland(px,pz),wood=field.isForest(px,pz),coast=field.distance(px,pz);
    if(wet||(h<7&&coast<2.2))continue;
    const patch=fbm(px*.22,pz*.22);let probability=wood?.73:h>100?.46:patch>.64?.19:.065;
    probability*=smooth(.23,.55,patch)*1.15;if(slope>.7)probability*=.16;if(coast<1.8)probability*=.15;
    if(random()>probability)continue;
    const y=field.height(px,pz),size=(.54+random()*.56)*(h>450?.82:1),r=random()*Math.PI*2,c=greens[Math.floor(random()*greens.length)],kind=random(),p={x:px,z:pz,o:[px,pz],r,c,w:[y,size,kind<.13?.45:kind<.53?.6:.75]};
    if(roadNear(px,pz,size*.36))continue;
    trunks.push({...p,y:y+size*.17,sx:size*.051,sy:size*.34,sz:size*.051,c:'#795d3b',rz:(random()-.5)*.13});
    if(kind<.13){cypress.push({...p,y:y+size*.54,sx:size*.12,sy:size*.95,sz:size*.13,c:'#3c693c'});}
    else if(kind<.33){umbrellas.push({...p,y:y+size*.56,sx:size*.32,sy:size*.24,sz:size*.29},{...p,x:px+size*.12,y:y+size*.44,z:pz+size*.09,sx:size*.21,sy:size*.19,sz:size*.21,c:greens[Math.floor(random()*greens.length)]});}
    else if(kind<.53){const oakColors=['#78945b','#91a76a','#65834c','#83a369'];oaks.push({...p,y:y+size*.55,sx:size*.33,sy:size*.31,sz:size*.32,c:oakColors[Math.floor(random()*4)]});for(let k=0;k<4;k++){const a=r+k*Math.PI/2;oaks.push({...p,x:px+Math.cos(a)*size*.20,z:pz+Math.sin(a)*size*.20,y:y+size*(.41+random()*.18),sx:size*.23,sy:size*.25,sz:size*.22,c:oakColors[Math.floor(random()*4)]});}}
    else {pine.push({...p,y:y+size*.36,sx:size*.31,sy:size*.48,sz:size*.31});pine2.push({...p,y:y+size*.58,sx:size*.245,sy:size*.43,sz:size*.245,c:greens[Math.floor(random()*greens.length)]});pine3.push({...p,y:y+size*.77,sx:size*.16,sy:size*.35,sz:size*.16,c:greens[Math.floor(random()*greens.length)]});}
  }
  // Tall, slender eucalyptus silhouettes reuse the existing trunk and canopy
  // instancing batches, rather than allocating a new mesh per tree.
  // Avenue eucalyptus: slim, upright crowns so the footpath between the two rows shows from above.
  for(const tree of avenue){const {x,y,z,s,r,c}=tree,p={x,z,o:[x,z],r,w:[y,s*1.05,.7]};trunks.push({...p,y:y+s*.42,sx:s*.044,sy:s*.84,sz:s*.044,c:'#aaa08a'});umbrellas.push({...p,y:y+s*.89,sx:s*.11,sy:s*.32,sz:s*.10,c},{...p,x:x+Math.cos(r)*s*.05,z:z+Math.sin(r)*s*.05,y:y+s*.68,sx:s*.09,sy:s*.22,sz:s*.09,c},{...p,x:x-Math.cos(r)*s*.04,z:z-Math.sin(r)*s*.04,y:y+s*.76,sx:s*.08,sy:s*.23,sz:s*.08,c});}
  // Ağaç boyu/genişliği (TREE_HEIGHT, TREE_WIDTH): her parça zeminden yukarı uzar, ağacın ortasından yana genişler; rüzgâr boyu da.
  for(const list of [trunks,pine,pine2,pine3,cypress,umbrellas,oaks])for(const p of list){if(!p.w)continue;const g=p.w[0];p.y=g+(p.y-g)*TREE_HEIGHT;p.sy=(p.sy??1)*TREE_HEIGHT;p.sx=(p.sx??1)*TREE_WIDTH;p.sz=(p.sz??1)*TREE_WIDTH;if(p.o){p.x=p.o[0]+(p.x-p.o[0])*TREE_WIDTH;p.z=p.o[1]+(p.z-p.o[1])*TREE_WIDTH;}p.w=[g,p.w[1]*TREE_HEIGHT,p.w[2]];}
  const foliageMat=std({flatShading:true});const cone=new THREE.ConeGeometry(1,1,7,1),trunk=new THREE.CylinderGeometry(.65,1,1,5);
  // Spatially coherent batches trade a few overview draws for much tighter
  // frustum bounds on a zoomed-in orthographic viewport.
  function forestBatch(geometry,items,material){const cells=new Map();for(const p of items){const key=`${Math.floor((p.x+WIDTH/2)/48)},${Math.floor((p.z+DEPTH/2)/48)}`;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(p);}for(const cell of cells.values())instances(scene,geometry,cell,{material,scatter:"trees"});}
  // Ground-level scatter uses stable seed values and actual wetland/woodland masks.
  const groundStep=lowPower?.78:.53;
  for(let z=-DEPTH/2+.3;z<DEPTH/2;z+=groundStep)for(let x=-WIDTH/2+.3;x<WIDTH/2;x+=groundStep){
    const px=x+(random()-.5)*.45,pz=z+(random()-.5)*.45;if(!good(px,pz))continue;
    const h=field.elevation(px,pz),y=field.height(px,pz),slope=field.slope(px,pz),wet=field.isWetland(px,pz),coast=field.distance(px,pz),patch=fbm(px*.61,pz*.61),r=random()*Math.PI*2;
    if(wet||(coast<4.1&&h<12&&px>-17))continue;
    // Steep high slopes get a pine (the map has no boulders any more), built like the forest's pines.
    if(h>120&&slope>.33&&random()<slope*.11){const size=(.54+random()*.56)*(h>450?.82:1),p={x:px,z:pz,o:[px,pz],r,c:greens[Math.floor(random()*greens.length)],w:[y,size,.75]};if(roadNear(px,pz,size*.33))continue;trunks.push({...p,y:y+size*.17,sx:size*.051,sy:size*.34,sz:size*.051,c:'#795d3b',rz:(random()-.5)*.13});pine.push({...p,y:y+size*.36,sx:size*.31,sy:size*.48,sz:size*.31});pine2.push({...p,y:y+size*.58,sx:size*.245,sy:size*.43,sz:size*.245,c:greens[Math.floor(random()*greens.length)]});pine3.push({...p,y:y+size*.77,sx:size*.16,sy:size*.35,sz:size*.16,c:greens[Math.floor(random()*greens.length)]});}
    else if(coast>1.5&&patch>.50&&random()<.18){const s=.12+random()*.23,c=['#78924c','#6f8944','#9daa5b','#60823f'][Math.floor(random()*4)];if(roadNear(px,pz,s*.9))continue;const w=[y,s*.8,.9];bushes.push({x:px,y:y+s*.37,z:pz,sx:s,sy:s*.57,sz:s*.89,r,c,w},{x:px+s*.52,y:y+s*.18,z:pz+s*.35,sx:s*.58,sy:s*.44,sz:s*.65,r,c,w});}
  }
  // Wetlands get their own much finer scatter grid: thick continuous reed banks,
  // with naturally irregular gaps and a mixture of green blades and gold seed heads.
  const reedStep=lowPower?.43:.29,reedRandom=randomSeed(11109);
  for(let z=-DEPTH/2+.25;z<DEPTH/2-.2;z+=reedStep)for(let x=-WIDTH/2+.25;x<WIDTH/2-.2;x+=reedStep){
    let px=x+(reedRandom()-.5)*reedStep*.88,pz=z+(reedRandom()-.5)*reedStep*.88;
    if(inAkyakaBankClear(px,pz))continue;  // no reeds on the Akyaka bank or in the channel along it
    const marsh=inDeltaMarsh(px,pz)&&!field.isWater(px,pz);  // the marsh is ordinary low ground now; none in the Azmak
    if(marsh?local.roadMask(px,pz):!good(px,pz))continue;  // the marsh is water: reeds there need not keep clear of the houses on the bank
    const h=field.elevation(px,pz),coast=field.distance(px,pz),wet=field.isWetland(px,pz);
    if(marsh){if(fbm(px*2.6+4.2,pz*2.6-1.3)<.16)continue;}  // reeds stand thick in the marsh's shallow water, with only small scattered pools
    else if(!(wet||(coast<4.8&&h<14&&px>-17))||h>30||field.slope(px,pz)>mix(1.6,.39,smooth(.6,2.2,coast)))continue;  // su kenarındaki yar (kıyı yüksekliği) sazları geri itmesin: kenarda dik yamaçta da biterler
    // Su hattına yaslan: kıyıya ~3 hücre içindeki sazlar, suya doğru uzaklıklarının ~%65'i kadar kayar (suya girmeden).
    if(!marsh&&coast<3.2){const e=.12,gx=field.distance(px+e,pz)-field.distance(px-e,pz),gz=field.distance(px,pz+e)-field.distance(px,pz-e),gl=Math.hypot(gx,gz);
      if(gl>1e-5){let m=coast*(WIDTH/field.nx)*.65;for(let t=0;t<3&&m>.01;t++,m*=.5){const qx=px-gx/gl*m,qz=pz-gz/gl*m;if(!field.isWater(qx,qz)&&!field.isWater(qx-gx/gl*.04,qz-gz/gl*.04)){px=qx;pz=qz;break;}}}}
    if(reedRandom()<REED_THIN)continue;  // overall reed density (2026-12-11: 30% fewer)
    const y=marsh?field.height(px,pz):Math.max(.03,field.height(px,pz)),s=(.66+reedRandom()*.63)*REED_SCALE,r=reedRandom()*6.28,c=['#a7a85c','#969648','#6c8b46','#bbad60','#7f934e'][Math.floor(reedRandom()*5)];
    if(!marsh&&roadNear(px,pz,.04+s*.25))continue;  // the reeds stop at the roads that run through the reed beds (the kite beach road)
    const sy=s*(.9+reedRandom()*.23),w=[y,sy*.72,1.8];reeds.push({x:px,y,z:pz,sx:s,sy,sz:s,r,c,w});
    if(marsh)for(let e=0;e<2;e++){if(reedRandom()<REED_THIN)continue;const ox=px+(reedRandom()-.5)*reedStep,oz=pz+(reedRandom()-.5)*reedStep;if(inDeltaMarsh(ox,oz)&&!field.isWater(ox,oz))reeds.push({x:ox,y:field.height(ox,oz),z:oz,sx:s*(.85+reedRandom()*.3),sy:sy*(.85+reedRandom()*.3),sz:s,r:reedRandom()*6.28,c,w:[y,sy*.72,1.8]});}  // the marsh: two more clumps per cell, so its water barely shows
    if(reedRandom()<.78)for(let k=0;k<2;k++){const angle=reedRandom()*6.28;reedHeads.push({x:px+Math.sin(angle)*.095*s,y:y+(.49+reedRandom()*.18)*s,z:pz+Math.cos(angle)*.095*s,sx:.026*s,sy:.15*s,sz:.026*s,r,c:reedRandom()<.5?'#a99249':'#c2ae67',w});}
  }
  // Fine 3D grass is scattered independently of the painted texture, with
  // natural clumps and species tint variation. A stable shuffle makes density uniform.
  const grassRand=randomSeed(51443),grassStep=lowPower?.65:.43;
  for(let z=-DEPTH/2+7;z<DEPTH/2-.2;z+=grassStep)for(let x=-WIDTH/2+.2;x<WIDTH/2-.2;x+=grassStep){
    const px=x+(grassRand()-.5)*grassStep,pz=z+(grassRand()-.5)*grassStep;
    if(field.isWater(px,pz)||field.isWetland(px,pz)||field.distance(px,pz)<2.8||field.slope(px,pz)>.45)continue;
    const patch=fbm(px*.56,pz*.56),wood=field.isForest(px,pz);if(grassRand()>mix(.25,.85,smooth(.15,.70,patch))*(wood?.38:1)||!good(px,pz))continue;
    const scale=.75+grassRand()*1.0;const gy=field.height(px,pz)+.012;grassTufts.push({x:px,y:gy,z:pz,sx:scale,sy:scale*.92,sz:scale,w:[gy,scale*.22,1.5],r:grassRand()*6.283,c:['#849f4d','#95ad56','#769849','#b0b968','#6f8f43'][Math.floor(grassRand()*5)]});
  }
  for(let i=grassTufts.length-1;i>0;i--){const j=Math.floor(grassRand()*(i+1));[grassTufts[i],grassTufts[j]]=[grassTufts[j],grassTufts[i]];}
  const grassMesh=instances(scene,grassTuftGeometry(),grassTufts,{scatter:"grass",cast:false,material:std({side:THREE.DoubleSide,flatShading:true})});if(grassMesh){grassMesh.name='Fine meadow grass';grassMesh.userData.capacity=grassTufts.length;}
  forestBatch(trunk,trunks,std());if(batching)forestBatch(cone,pine.concat(pine2,pine3,cypress),foliageMat);else for(const list of [pine,pine2,pine3,cypress])forestBatch(cone,list,foliageMat);forestBatch(ROUND,umbrellas,foliageMat);forestBatch(OAK,oaks,foliageMat);
  instances(scene,ROUND,bushes,{scatter:"bushes",cast:false,material:foliageMat});instances(scene,reedgeometry(),reeds,{scatter:"reeds",cast:false,receive:false,material:std({side:THREE.DoubleSide,flatShading:true,vertexColors:true})});instances(scene,new THREE.CylinderGeometry(1,1,1,5),reedHeads,{scatter:"reeds",cast:false});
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
