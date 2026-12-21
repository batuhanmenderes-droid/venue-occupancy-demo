import { decodeTile } from './vector-reader.js';

// All geometry, vegetation, roads and points use the same Web Mercator coordinates.
// Extend the north/south draw area without changing the east/west map scale.
// Atlas artwork has fixed geographic registration. Sculpted reaches 36.970° in the south (about 1.6 km further than
// its previous 36.98445°; elevation, coastline, land use and roads there come from the same real map sources);
// east/west scale is unchanged.
export const BOUNDS = { west: 28.285, east: 28.393, south: 36.970, north: 37.098 };
export const WIDTH = 96;
const clamp = (v,a,b) => Math.max(a, Math.min(b,v));
export const mercator = (lon,lat) => [ (lon+180)/360, (1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2 ];
const [left,top] = mercator(BOUNDS.west,BOUNDS.north);
const [right,bottom] = mercator(BOUNDS.east,BOUNDS.south);
export const DEPTH = WIDTH * (bottom-top)/(right-left);
// The map is shown as a round disc (2026-12-21): centre between Akyaka and Gökçe, as wide as the map.
export const DISC = { x: 0, z: -8, r: 48 };
export function toWorld(lon,lat) { const [u,v] = mercator(lon,lat); return [((u-left)/(right-left)-.5)*WIDTH, ((v-top)/(bottom-top)-.5)*DEPTH]; }
export function worldUV(x,z) { return [x/WIDTH+.5,z/DEPTH+.5]; }
function uvMerc(x,z) { const [u,v]=worldUV(x,z); return [left+u*(right-left),top+v*(bottom-top)]; }
export function randomSeed(seed=761) { let t=seed|0; return () => { t+=0x6D2B79F5; let r=Math.imul(t^t>>>15,t|1);r^=r+Math.imul(r^r>>>7,r|61);return ((r^r>>>14)>>>0)/4294967296; }; }
const fract = n => n-Math.floor(n);
const hash = (x,z) => fract(Math.sin(x*127.1+z*311.7+13.7)*43758.55);
const smooth = x => x*x*(3-2*x);
// The same grid corners are asked for over and over (neighbouring points share them), so hash's values are remembered:
// a small table, one slot per corner of a 256 × 256 tile, overwritten when another corner needs the slot. Same numbers, fewer sines.
const cornerX=new Float64Array(65536).fill(NaN),cornerZ=new Float64Array(65536),cornerHash=new Float64Array(65536);
function lattice(ix,iz){const k=(ix&255)|(iz&255)<<8;if(cornerX[k]===ix&&cornerZ[k]===iz)return cornerHash[k];cornerX[k]=ix;cornerZ[k]=iz;return cornerHash[k]=hash(ix,iz);}
export function noise(x,z) { const ix=Math.floor(x),iz=Math.floor(z),u=smooth(x-ix),v=smooth(z-iz); return (lattice(ix,iz)*(1-u)+lattice(ix+1,iz)*u)*(1-v)+(lattice(ix,iz+1)*(1-u)+lattice(ix+1,iz+1)*u)*v; }
export function fbm(x,z) { return noise(x,z)*.55+noise(x*2.03,z*2.03)*.27+noise(x*4.06,z*4.06)*.13+noise(x*8.12,z*8.12)*.05; }

export function tilesIn(z) { const n=2**z, list=[]; for(let y=Math.floor(top*n);y<=Math.floor(bottom*n);y++) for(let x=Math.floor(left*n);x<=Math.floor(right*n);x++) list.push({x,y,z});return list; }
async function fetchNetwork(url,ms=14000) { const ct=new AbortController(),timer=setTimeout(()=>ct.abort(),ms);try{const res=await fetch(url,{signal:ct.signal});if(!res.ok)throw new Error(`${res.status}: ${url}`);return res;}finally{clearTimeout(timer);} }
// Map data is kept in the browser's Cache Storage, so a repeat visit builds the map without waiting on the
// network: elevation and vector tiles (their URLs never change content) are served from the cache straight
// away; the style and tile index are too, and are refreshed in the background for the next visit.
const TILE_CACHE='akyaka-map-tiles-v1';
const cacheStore=typeof caches!=='undefined'?caches.open(TILE_CACHE).catch(()=>null):Promise.resolve(null);
async function fetchTimeout(url,ms=14000) {
  const cache=await cacheStore;if(!cache)return fetchNetwork(url,ms);
  const hit=await cache.match(url).catch(()=>null),immutable=/\.(webp|pbf)(\?|$)/.test(url);
  if(hit&&immutable)return hit;
  const refresh=fetchNetwork(url,ms).then(res=>{cache.put(url,res.clone()).catch(()=>{});return res;});
  if(hit){refresh.catch(()=>{});return hit;}
  return refresh;
}
// The map's tiles are served from our own site (data/tiles/, written by fetch-tiles.mjs), so it depends on no outside
// service; one that is missing here still comes from its source.
async function fetchTile(path,source) {
  try{const res=await fetchNetwork(new URL(`./data/tiles/${path}`,import.meta.url).href);
    if(/html/.test(res.headers.get('content-type')||''))throw new Error('not a tile');  // a dev server answers a missing file with its page
    return res;}catch{return fetchTimeout(await source());}
}

// Real Terrarium-encoded DEM. The fallback is explicitly labelled as an artistic approximation.
// The global Mapterhorn archive includes z0–12 (30 m native elevation in Turkey).
export const ELEVATION_Z = 12, VECTOR_Z = 13;
export async function loadElevation() {
  const tiles = new Map(), jobs=tilesIn(ELEVATION_Z);
  await Promise.allSettled(jobs.map(async ({x,y,z}) => {
    const response=await fetchTile(`elevation/${z}/${x}/${y}.webp`,()=>`https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`);
    const bitmap=await createImageBitmap(await response.blob());
    const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(bitmap,0,0);bitmap.close();
    const data=ctx.getImageData(0,0,canvas.width,canvas.height);
    const height=new Float32Array(data.width*data.height);
    for(let i=0,j=0;i<data.data.length;i+=4,j++)height[j]=data.data[i]*256+data.data[i+1]+data.data[i+2]/256-32768;
    tiles.set(`${x}/${y}`,{height,w:data.width,h:data.height});
  }));
  const sample=(x,z) => {
    const [u,v]=uvMerc(x,z),n=2**ELEVATION_Z,tx=u*n,ty=v*n,ix=Math.floor(tx),iy=Math.floor(ty),tile=tiles.get(`${ix}/${iy}`);
    if(!tile)return approximateElevation(x,z);
    const sx=clamp((tx-ix)*tile.w-.5,0,tile.w-1),sy=clamp((ty-iy)*tile.h-.5,0,tile.h-1),a=Math.floor(sx),b=Math.floor(sy),c=Math.min(tile.w-1,a+1),d=Math.min(tile.h-1,b+1),fx=sx-a,fy=sy-b,h=tile.height;
    return (h[b*tile.w+a]*(1-fx)+h[b*tile.w+c]*fx)*(1-fy)+(h[d*tile.w+a]*(1-fx)+h[d*tile.w+c]*fx)*fy;
  };
  return {sample, complete:tiles.size===jobs.length, loaded:tiles.size,total:jobs.length};
}
function approximateElevation(x,z) {
  // No invented claim of accurate elevations: just a coastal basin and northern ridges.
  const bump=(cx,cz,rx,rz,h)=>h*Math.exp(-(((x-cx)/rx)**2+((z-cz)/rz)**2));
  const base=bump(-24,-32,28,12,580)+bump(12,-37,22,15,720)+bump(43,-28,19,18,410)+bump(52,27,18,23,370)+bump(23,44,24,15,160)+bump(-12,-55,32,16,410);
  const ridge=.68+fbm(x*.16,z*.19)*.6+Math.abs(noise(x*.32,z*.3)-.5)*.3;
  return Math.max(1,base*ridge+(fbm(x*.22,z*.22)-.3)*Math.min(28,base*.1));
}
export const previewElevation = () => ({sample:approximateElevation,complete:false,loaded:0,total:0});

const MASK=1536;
// One mask pixel is ~6 m. River lines are painted wider than life, so the ~28 m terrain grid carries them clearly (narrower
// streaks fall between grid points and vanish), e.g. the Azmak's upper reach up to its springs by İdyma.
const MASK_M=WIDTH*100/MASK, RIVER_M=70, CANAL_M=16, VENUE_DRY_M=14, STREAM_M=46, MOUTH_M=130, MOUTH_REACH_M=320, AZMAK_M=100;  // the Azmak: 105 m → 54 m (2026-12-11), then widened toward the delta to 100 m (the town edge stays put)
function canvasMask() { const c=document.createElement('canvas');c.width=c.height=MASK;return c; }
function pathGeo(ctx,coordinates,close=true) { ctx.beginPath();for(const ring of coordinates){ring.forEach(([lon,lat],i)=>{const [x,z]=toWorld(lon,lat),[u,v]=worldUV(x,z);if(i)ctx.lineTo(u*MASK,v*MASK);else ctx.moveTo(u*MASK,v*MASK);});if(close)ctx.closePath();} }
const AKCAPINAR_STREAM=[[28.35317,37.02761],[28.35284,37.02774],[28.35235,37.02813],[28.35194,37.02846],[28.35149,37.02882],[28.35104,37.02918],[28.35059,37.02954],[28.35014,37.02989],[28.34969,37.0302],[28.34924,37.03038],[28.34879,37.03043],[28.34834,37.03043],[28.34789,37.03043],[28.34744,37.03043],[28.34703,37.03043],[28.34665,37.03043],[28.3462,37.03043]],AKCAPINAR_STREAM_M=32;
// Mask-pixel box south of the Azmak and Kadın Azmağı (lat < 37.045): Akçapınar's and the other streams there are
// a few metres wide, so they are drawn as narrow streams, not 70 m rivers.
// Gökçe Sahili'nden uzanan iki dere, haritada abartılı geniş çizilir (gerçekte birkaç metre): kuzeydeki Akçapınar'a,
// güneydeki güneydoğuya gider. Noktalar akış yönünde (yukarıdan denize); genişlik denizde ~180 m, içeride ~120 m,
// güneydekinin uç kısmında ~90 m'ye iner.
const GOKCE_RIVERS=[
  {mouth:180,body:120,end:110,line:[[28.3520,37.0283],[28.3491,37.0298],[28.3454,37.0309],[28.3403,37.0316],[28.3366,37.0318],[28.3334,37.0322],[28.3300,37.0336]]},
  {mouth:180,body:120,end:90,line:[[28.3769,37.0019],[28.3735,37.0047],[28.3692,37.0088],[28.3665,37.0108],[28.3605,37.0123],[28.3485,37.0144],[28.3440,37.0151],[28.3419,37.0171],[28.3397,37.0195],[28.3377,37.0217],[28.3351,37.0262],[28.3346,37.0282],[28.3298,37.0309]]},
];
// The Gökçe streams' centre lines in world units, for the terrain colours and the water shader (2026-12-12).
export const GOKCE_LINES=GOKCE_RIVERS.map(r=>r.line.map(([lon,lat])=>toWorld(lon,lat)));
// 0..1: how far (x,z) is inside a Gökçe stream or on its banks; 1 within `inner` of the centre line, 0 past `outer`.
// The sea end has no round cap, so the beach facing the open sea is not counted.
const streamX=GOKCE_LINES.flat().map(p=>p[0]),streamZ=GOKCE_LINES.flat().map(p=>p[1]);
export const streamBounds=[Math.min(...streamX),Math.min(...streamZ),Math.max(...streamX),Math.max(...streamZ)];
export function gokceStream(x,z,inner=.75,outer=1.8){
  if(x<streamBounds[0]-outer||z<streamBounds[1]-outer||x>streamBounds[2]+outer||z>streamBounds[3]+outer)return 0;
  let best=1e9;for(const l of GOKCE_LINES)for(let i=1;i<l.length;i++){const [ax,az]=l[i-1],[bx,bz]=l[i],dx=bx-ax,dz=bz-az,L=dx*dx+dz*dz;let t=((x-ax)*dx+(z-az)*dz)/L;
  if(i===l.length-1&&t>1)continue;t=Math.max(0,Math.min(1,t));const d=Math.hypot(x-ax-dx*t,z-az-dz*t);if(d<best)best=d;}
  return best<=inner?1:best>=outer?0:1-(best-inner)/(outer-inner);}
const STREAM_BOX=(()=>{const [x0,z0]=toWorld(28.2,37.045),[x1,z1]=toWorld(28.5,36.9),[u0,v0]=worldUV(x0,z0),[u1,v1]=worldUV(x1,z1);return [u0*MASK,v0*MASK,(u1-u0)*MASK,(v1-v0)*MASK];})();
function fillGeo(canvas,ring){const c=canvas.getContext('2d');c.fillStyle='#fff';pathGeo(c,[ring]);c.fill('evenodd');}
function fallbackMasks() {
  const water=canvasMask(),forest=canvasMask(),wetland=canvasMask(),flow=canvasMask();
  // Approximate geographically oriented shoreline, used only when vector tiles are unavailable.
  fillGeo(water,[[28.28,36.988],[28.28,37.046],[28.292,37.0488],[28.303,37.0491],[28.312,37.0504],[28.324,37.0501],[28.328,37.047],[28.3302,37.0405],[28.3314,37.0367],[28.3336,37.032],[28.3378,37.026],[28.3425,37.019],[28.3463,37.012],[28.350,37.005],[28.355,36.988]]);
  fillGeo(water,[[28.28,36.983],[28.28,36.9881],[28.355,36.9881],[28.3564,36.983]]);
  const ctx=water.getContext('2d');ctx.strokeStyle='#fff';ctx.lineWidth=5;ctx.lineCap='round';ctx.lineJoin='round';
  pathGeo(ctx,[[[28.3276,37.0495],[28.332,37.051],[28.337,37.052],[28.342,37.051],[28.346,37.053],[28.352,37.055]]],false);ctx.stroke();
  ctx.lineWidth=4;pathGeo(ctx,[[[28.332,37.033],[28.343,37.0335],[28.347,37.0347],[28.353,37.0327],[28.36,37.0338],[28.369,37.0361]]],false);ctx.stroke();
  fillGeo(forest,[[28.282,37.055],[28.305,37.058],[28.328,37.06],[28.349,37.063],[28.37,37.059],[28.4,37.052],[28.4,37.104],[28.282,37.104]]);
  fillGeo(forest,[[28.37,36.988],[28.4,36.988],[28.4,37.048],[28.38,37.041],[28.372,37.025]]);
  fillGeo(forest,[[28.37,36.983],[28.37,36.9881],[28.4,36.9881],[28.4,36.983]]);
  fillGeo(wetland,[[28.329,37.046],[28.342,37.046],[28.35,37.039],[28.357,37.035],[28.349,37.024],[28.342,37.024],[28.333,37.036]]);
  return {water,forest,wetland,flow};
}
function tileRect({x,y,z}) { const n=2**z;return [(x/n-left)/(right-left)*MASK,(y/n-top)/(bottom-top)*MASK,MASK/(n*(right-left)),MASK/(n*(bottom-top))]; }
// box: [x,y,w,h] in mask pixels; inside=true paints only inside it, false only outside it.
function paintFeature(canvas,feature,tile,stroke=0,box=null,inside=false) {
  if(!feature.extent)return; const ctx=canvas.getContext('2d'),[ax,ay,w,h]=tileRect(tile),geometry=feature.loadGeometry();
  ctx.save();ctx.beginPath();ctx.rect(ax,ay,w,h);ctx.clip();
  if(box){ctx.beginPath();if(!inside)ctx.rect(-1,-1,MASK+2,MASK+2);ctx.rect(...box);ctx.clip(inside?'nonzero':'evenodd');}
  ctx.beginPath();
  for(const ring of geometry){ring.forEach((p,i)=>{const x=ax+p.x/feature.extent*w,y=ay+p.y/feature.extent*h;if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});if(!stroke)ctx.closePath();}
  ctx.fillStyle=ctx.strokeStyle='#fff';ctx.lineJoin=ctx.lineCap='round';
  if(stroke){ctx.lineWidth=stroke;ctx.stroke();}else ctx.fill('evenodd');ctx.restore();
}
// Flow map for the water shader: every river / stream segment is stroked with its own direction (OSM waterways are
// drawn downstream), encoded as rg = 0.5 + 0.5 × world (x, z) direction; alpha marks running water.
function strokeFlow(ctx,points,width){
  ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';
  for(let i=1;i<points.length;i++){const [x0,y0]=points[i-1],[x1,y1]=points[i],wx=(x1-x0)*WIDTH,wz=(y1-y0)*DEPTH,l=Math.hypot(wx,wz);if(!l)continue;
    ctx.strokeStyle=`rgb(${Math.round(127.5+127.5*wx/l)},${Math.round(127.5+127.5*wz/l)},0)`;ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();}
}
function paintFlow(canvas,feature,tile,stroke){
  if(!feature.extent)return;const ctx=canvas.getContext('2d'),[ax,ay,w,h]=tileRect(tile);
  ctx.save();ctx.beginPath();ctx.rect(ax,ay,w,h);ctx.clip();
  for(const ring of feature.loadGeometry())strokeFlow(ctx,ring.map(p=>[ax+p.x/feature.extent*w,ay+p.y/feature.extent*h]),stroke);
  ctx.restore();
}
// River mouths, exaggerated: over its last ~320 m before open water a river widens like a funnel to ~130 m, so the
// Azmak's mouth at Akyaka and the streams entering the bay at Gökçe read clearly on the map. "Open water" is water
// that is still water 60 m away in every direction, so the river beds themselves never count as sea.
function featureLine(f,tile){const [ax,ay,w,h]=tileRect(tile);return {rect:[ax,ay,w,h],rings:f.extent?f.loadGeometry().map(r=>r.map(p=>[ax+p.x/f.extent*w,ay+p.y/f.extent*h])):[]};}
function widenMouths(water,flow,lines){
  const ctx=water.getContext('2d',{willReadFrequently:true}),px=ctx.getImageData(0,0,MASK,MASK).data,fl=flow.getContext('2d');
  const wet=(x,y)=>{x=Math.round(x);y=Math.round(y);return x>=0&&y>=0&&x<MASK&&y<MASK&&px[(y*MASK+x)*4+3]>128;};
  const inner=60/MASK_M,open=(x,y)=>{if(!wet(x,y))return false;for(let a=0;a<8;a++){const t=a*Math.PI/4;if(!wet(x+Math.cos(t)*inner,y+Math.sin(t)*inner))return false;}return true;};
  const reach=MOUTH_REACH_M/MASK_M,toSea=(x,y)=>{for(let r=reach/8;r<=reach;r+=reach/8)for(let a=0;a<24;a++){const t=a/24*Math.PI*2;if(open(x+Math.cos(t)*r,y+Math.sin(t)*r))return r;}return Infinity;};
  ctx.strokeStyle='#fff';ctx.lineCap=ctx.lineJoin='round';
  for(const {rect,rings} of lines){ctx.save();ctx.beginPath();ctx.rect(...rect);ctx.clip();fl.save();fl.beginPath();fl.rect(...rect);fl.clip();
    for(const pts of rings)for(let i=1;i<pts.length;i++){const [ax,ay]=pts[i-1],[bx,by]=pts[i],n=Math.max(1,Math.ceil(Math.hypot(bx-ax,by-ay)/(20/MASK_M)));
      // Walk each segment in ~20 m steps, so a long segment ending at the shore still widens only where it nears it.
      for(let k=0;k<n;k++){const x0=ax+(bx-ax)*k/n,y0=ay+(by-ay)*k/n,x1=ax+(bx-ax)*(k+1)/n,y1=ay+(by-ay)*(k+1)/n,d=toSea((x0+x1)/2,(y0+y1)/2);if(d===Infinity)continue;
        const t=1-d/reach,width=(STREAM_M+(MOUTH_M-STREAM_M)*t*t)/MASK_M;
        ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();strokeFlow(fl,[[x0,y0],[x1,y1]],width*1.3);}}
    ctx.restore();fl.restore();}
}
// The Azmak reads thin next to its widened mouth: give it at least ~105 m everywhere. The stroke only adds water, so
// the stretches already wider (the mouth, the pools) stay as they are; venues on its banks are cleared afterwards.
const AZMAK_LINES=[],AZMAK_CENTRE=[];
// The Azmak widens toward the delta only (2026-12-11): its Akyaka/Kadın Azmağı bank stays ~8 m off the map data's line,
// and the rest of the width goes inward, so the town side keeps its land.
const AZMAK_KEEP_M=8,DELTA_C=(()=>{const [u,v]=worldUV(-6.5,-20.5);return [u*(MASK-1),v*(MASK-1)];})();
function inwardNormal(a,b,p){let nx=-(b[1]-a[1]),ny=b[0]-a[0];const L=Math.hypot(nx,ny)||1;nx/=L;ny/=L;if(nx*(DELTA_C[0]-p[0])+ny*(DELTA_C[1]-p[1])<0){nx=-nx;ny=-ny;}return [nx,ny];}
function inward(pts,off){return pts.map((p,i)=>{const [nx,ny]=inwardNormal(pts[Math.max(0,i-1)],pts[Math.min(pts.length-1,i+1)],p);return [p[0]+nx*off,p[1]+ny*off];});}
const toWorldPts=pts=>pts.map(([px,py])=>[(px/(MASK-1)-.5)*WIDTH,(py/(MASK-1)-.5)*DEPTH]);  // the Azmak's centre line from the map data, world units
// Inside the Azmak's open channel (its full width round its centre line): no marsh, no reeds there.
export function inAzmakChannel(x,z){const r=AZMAK_M/100/2*1.05,r2=r*r;for(const l of AZMAK_LINES)for(let i=1;i<l.length;i++){const [ax,az]=l[i-1],[bx,bz]=l[i],dx=bx-ax,dz=bz-az,L=dx*dx+dz*dz||1e-9,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/L)),ex=ax+dx*t-x,ez=az+dz*t-z;if(ex*ex+ez*ez<r2)return true;}return false;}
function widenAzmak(water,flow,lines){AZMAK_LINES.length=0;AZMAK_CENTRE.length=0;
  const ctx=water.getContext('2d'),fl=flow.getContext('2d');ctx.strokeStyle='#fff';ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=AZMAK_M/MASK_M;
  for(const {rect,rings,name} of lines){if(!/azma/i.test(name))continue;ctx.save();ctx.beginPath();ctx.rect(...rect);ctx.clip();
    for(let raw of rings){if(raw.length<2)continue;
      {const [mu,mv]=worldUV(AZMAK_MOUTH_REACH[0][0],AZMAK_MOUTH_REACH[0][1]),M=[mu*(MASK-1),mv*(MASK-1)],d=p=>Math.hypot(p[0]-M[0],p[1]-M[1]);if(d(raw[0])<d(raw[raw.length-1]))raw=[...raw].reverse();}  /* flows downstream, to the sea */
      const pts=inward(raw,(AZMAK_M/2-AZMAK_KEEP_M)/MASK_M);AZMAK_CENTRE.push(toWorldPts(raw));AZMAK_LINES.push(toWorldPts(pts));ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
      fl.save();fl.beginPath();fl.rect(...rect);fl.clip();strokeFlow(fl,pts,AZMAK_M*1.4/MASK_M);fl.restore();}
    ctx.restore();}
}
// Akyaka Halk Plajı: the sand spit on the Azmak mouth's west bank is cut off from the town by a thin strip of water
// in the map data. Fill that strip (world units), so the spit joins the town shore as one beach.
// The Azmak's last reach to the sea (2026-12-11): a ~45 m channel whose town bank stands 40 m off the reeds, running
// out past the halk plajı's tip. Drawn after the land fill, so the fill never closes it.
// 40% wider (45 → 63 m) toward the delta: the centre line moves 9 m east so the town bank stays where it is.
const AZMAK_MOUTH_REACH=[[-8.85,-20.1],[-9.4,-19.8],[-9.98,-19.4],[-10.02,-19.0],[-10.04,-18.0],[-10.04,-17.0],[-10.0,-16.4],[-9.95,-15.9],[-9.9,-15.3]].map(([x,z])=>[x+.175,z]),AZMAK_MOUTH_M=80;  /* then 80 m, centre 17.5 m east */
const LANDFILL=[[[-12.05,-18.3],[-10.45,-18.3],[-10.45,-17.42],[-11.2,-17.42],[-11.75,-17.55]],
  // the town bank carried out into the Azmak where it turns south to the sea (drawn on the map, 2026-12-11)
  [[-10.9,-20.3],[-9.3,-20.3],[-9.75,-19.75],[-10.18,-19.4],[-10.22,-19.0],[-10.24,-18.0],[-10.24,-17.0],[-10.24,-16.75],[-10.9,-16.75]],
];
// The Azmak delta east of the mouth (between the Azmak, its branch and the kite beach) is a reed marsh: low ground,
// ~30 cm under the land round it, thick with reeds and a painted film of water (world.js).
export const DELTA_MARSHES=[[[-9.4,-24.3],[-7.2,-24.5],[-5.3,-23.9],[-4.5,-22.4],[-4.7,-20.6],[-5.6,-19.1],[-6.4,-17.4],[-6.6,-16.2],[-7.4,-15.4],[-8.6,-15.1],[-9.55,-15.5],[-9.85,-16.5],[-9.85,-18.6],[-9.75,-20.2],[-9.5,-21.2],[-9.4,-22]],
  // drawn by hand on the map (2026-12-11): the bank strip upstream of the marsh, the channel beside it, the shore below it
  [[-1.75,-22.87],[-3.29,-22.61],[-4.17,-22.14],[-5.09,-21.85],[-5.17,-22.24],[-4.53,-23.12],[-3.61,-23.71],[-2.94,-23.32]],
  [[-7.46,-16.6],[-7.87,-16.41],[-9.3,-15.4],[-9.6,-13.9],[-9.5,-12.6],[-8.5,-14.29],[-7.9,-15.21],[-7.41,-15.94]]];
function inPoly(poly,x,z){let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [xi,zi]=poly[i],[xj,zj]=poly[j];if((zi>z)!==(zj>z)&&x<(xj-xi)*(z-zi)/(zj-zi)+xi)inside=!inside;}return inside;}
// No reeds in the Azmak's channel, nor on its Akyaka/Kadın Azmağı side (the outer side of the map data's line, within
// ~90 m of it): the reeds stand together on the delta side.
export function inAkyakaBankClear(x,z){if(inAzmakChannel(x,z))return true;if(x<-12||x>-5||z<-27||z>-20.2)return false;  /* the lower reach has its own drawn banks */
  let best=1e9,qx=0,qz=0;for(const l of AZMAK_CENTRE)for(let i=1;i<l.length;i++){const [ax,az]=l[i-1],[bx,bz]=l[i],dx=bx-ax,dz=bz-az,L=dx*dx+dz*dz||1e-9,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/L)),px=ax+dx*t,pz=az+dz*t,d=(px-x)**2+(pz-z)**2;if(d<best){best=d;qx=px;qz=pz;}}
  if(best>.81)return false;return (x-qx)*(-6.5-qx)+(z-qz)*(-20.5-qz)<0;}
export function inDeltaMarsh(x,z){const d=azmakShift(x,z);if(d){x-=d[0];z-=d[1];}  // the marsh moves with the shifted Azmak (2026-12-12)
  return !inAzmakChannel(x,z)&&DELTA_MARSHES.some(p=>inPoly(p,x,z));}
// Akyaka's west coast, from just north of the pier to Moy Beach (2026-12-12): the land is carried ~80 m out into the
// gulf so the rocky bank shows and the coast road no longer runs into the sea. The old shoreline is read off the mask,
// a strip seaward of it becomes land, and westCoastWarp() stretches the real relief out over that strip (world.js).
const WC_X0=-12.4,WC_X1=-34.4,WC_STEP=.05,WC_EXT=.8;let westShoreZ=null;
function westExt(x){const r=t=>{t=clamp(t,0,1);return smooth(t);};return WC_EXT*r((WC_X0-x)/1.4)*r((x-(WC_X1+.3))/2.2);}
function westShoreAt(x){if(!westShoreZ)return null;const f=(WC_X0-x)/WC_STEP,i=Math.floor(f);if(i<0||i>=westShoreZ.length-1)return null;
  const a=westShoreZ[i],b=westShoreZ[i+1];return a==null||b==null?a??b:a+(b-a)*(f-i);}
export function westCoastWarp(x,z){if(x>WC_X0||x<WC_X1)return 0;const e=westExt(x);if(e<=0)return 0;const zs=westShoreAt(x);if(zs==null)return 0;
  const d=zs+e-z;if(d<0)return 0;return e*(1-smooth(clamp((d-e)/2.6,0,1)));}
function extendWestCoast(water){const ctx=water.getContext('2d'),px=ctx.getImageData(0,0,MASK,MASK).data,wet=(x,z)=>{const [u,v]=worldUV(x,z);return px[(clamp(Math.floor(v*(MASK-1)),0,MASK-1)*MASK+clamp(Math.floor(u*(MASK-1)),0,MASK-1))*4+3]>127;};
  westShoreZ=[];for(let x=WC_X0;x>=WC_X1-WC_STEP;x-=WC_STEP){let zs=null;for(let z=-24;z<-12;z+=.02)if(!wet(x,z)&&wet(x,z+.02)&&wet(x,z+.3)){zs=z+.02;break;}westShoreZ.push(zs);}
  // Fill the strip between the old shoreline and the new one, slightly smoothed along the coast.
  const sm=westShoreZ.map((z,i)=>{let s=0,n=0;for(let k=-4;k<=4;k++){const v=westShoreZ[i+k];if(v!=null){s+=v;n++;}}return n?s/n:null;});
  ctx.save();ctx.globalCompositeOperation='destination-out';ctx.fillStyle='#000';ctx.beginPath();const P=(x,z)=>{const [u,v]=worldUV(x,z);return [u*(MASK-1),v*(MASK-1)];};
  const pts=[];sm.forEach((z,i)=>{if(z!=null)pts.push([WC_X0-i*WC_STEP,z]);});
  pts.forEach(([x,z],i)=>{const [a,b]=P(x,z-.05);i?ctx.lineTo(a,b):ctx.moveTo(a,b);});
  for(let i=pts.length-1;i>=0;i--){const [x,z]=pts[i];ctx.lineTo(...P(x,z+westExt(x)));}
  ctx.closePath();ctx.fill();ctx.restore();}
// The Azmak moved away from Akyaka (2026-12-12): from the bend by Kadın Azmağı up to İnişdibi the whole channel slides
// ~25 m toward the delta meadow, so the town bank grows out toward the river (more room between the roads and the water)
// and the river takes the same width back from the meadow side: it keeps its width. The water mask and the flow map
// move together; the shift fades out toward the mouth and past İnişdibi.
const AZ_SHIFT=.25,AZ_BOX=[-11.9,2.2,-27.6,-16.3];
function azmakShift(x,z){const [x0,x1,z0,z1]=AZ_BOX;if(x<x0||x>x1||z<z0||z>z1)return null;
  const w=smooth(clamp((x-x0)/.6,0,1))*smooth(clamp((x1-x)/1.4,0,1))*smooth(clamp((z-z0)/.8,0,1))*smooth(clamp((z1-z)/1.3,0,1));if(w<=0)return null;
  let best=1e9,nx=0,nz=0;for(const l of AZMAK_CENTRE)for(let i=1;i<l.length;i++){const [ax,az]=l[i-1],[bx,bz]=l[i],dx=bx-ax,dz=bz-az,L2=dx*dx+dz*dz||1,t=clamp(((x-ax)*dx+(z-az)*dz)/L2,0,1),qx=ax+dx*t,qz=az+dz*t,d=Math.hypot(x-qx,z-qz);
    if(d<best){best=d;const L=Math.sqrt(L2);nx=-dz/L;nz=dx/L;if(nx*(-6.5-qx)+nz*(-20.5-qz)<0){nx=-nx;nz=-nz;}}}
  if(best>1.6)return null;const f=w*(1-smooth(clamp((best-.9)/.7,0,1)));return [nx*AZ_SHIFT*f,nz*AZ_SHIFT*f];}
function shiftAzmak(...canvases){if(!AZMAK_CENTRE.length)return;const [x0,x1,z0,z1]=AZ_BOX,[u0,v0]=worldUV(x0,z0),[u1,v1]=worldUV(x1,z1);
  const X=Math.max(0,Math.floor(u0*(MASK-1))),Y=Math.max(0,Math.floor(v0*(MASK-1))),W=Math.min(MASK-X,Math.ceil((u1-u0)*(MASK-1))+1),H=Math.min(MASK-Y,Math.ceil((v1-v0)*(MASK-1))+1);
  const off=new Float32Array(W*H*2);for(let j=0;j<H;j++)for(let i=0;i<W;i++){const x=((X+i)/(MASK-1)-.5)*WIDTH,z=((Y+j)/(MASK-1)-.5)*DEPTH,d=azmakShift(x,z);if(d){off[(j*W+i)*2]=d[0]/WIDTH*(MASK-1);off[(j*W+i)*2+1]=d[1]/DEPTH*(MASK-1);}}
  for(const c of canvases){if(!c)continue;const ctx=c.getContext('2d',{willReadFrequently:true}),src=ctx.getImageData(X,Y,W,H),dst=ctx.createImageData(W,H);
    for(let j=0;j<H;j++)for(let i=0;i<W;i++){const o=(j*W+i)*2,si=clamp(Math.round(i-off[o]),0,W-1),sj=clamp(Math.round(j-off[o+1]),0,H-1),a=(sj*W+si)*4,b=(j*W+i)*4;for(let q=0;q<4;q++)dst.data[b+q]=src.data[a+q];}
    ctx.putImageData(dst,X,Y);}}
function fillLand(water){const ctx=water.getContext('2d');
  extendWestCoast(water);
  ctx.save();ctx.globalCompositeOperation='destination-out';ctx.fillStyle='#000';  // the hand-drawn land (halk plajı spit, town bank)
  for(const poly of LANDFILL){ctx.beginPath();poly.forEach(([x,z],i)=>{const [u,v]=worldUV(x,z),px=u*(MASK-1),py=v*(MASK-1);i?ctx.lineTo(px,py):ctx.moveTo(px,py);});ctx.closePath();ctx.fill();}
  ctx.restore();
  {ctx.save();ctx.globalCompositeOperation='source-over';ctx.strokeStyle='#fff';ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=AZMAK_MOUTH_M/MASK_M;ctx.beginPath();
   AZMAK_MOUTH_REACH.forEach(([x,z],i)=>{const [u,v]=worldUV(x,z);i?ctx.lineTo(u*(MASK-1),v*(MASK-1)):ctx.moveTo(u*(MASK-1),v*(MASK-1));});ctx.stroke();ctx.restore();}
  // The town (outer) bank of the Azmak carried out to ~10 m past the map data's line (drawn on the map, 2026-12-11):
  // the shallows along it become land, the channel keeps the rest of its width toward the delta. Not at the mouth.
  ctx.save();ctx.globalCompositeOperation='destination-out';ctx.fillStyle='#000';
  const P=([x,z])=>{const [u,v]=worldUV(x,z);return [u*(MASK-1),v*(MASK-1)];},IN=.10,OUT=1.5;
  for(const l of AZMAK_CENTRE)for(let i=1;i<l.length;i++){const [ax,az]=l[i-1],[bx,bz]=l[i],mx=(ax+bx)/2,mz=(az+bz)/2;
    if(mx<-11.5||mx>-7.6||mz<-26.5||mz>-16.4)continue;  // only the bend by Kadın Azmağı, not the reach upstream
    let nx=-(bz-az),nz=bx-ax;const L=Math.hypot(nx,nz)||1;nx/=L;nz/=L;if(nx*(-6.5-mx)+nz*(-20.5-mz)<0){nx=-nx;nz=-nz;}
    const ex=(bx-ax)/L*.03,ez=(bz-az)/L*.03,A=[ax-ex,az-ez],B=[bx+ex,bz+ez];  // a little overlap so the bends close
    ctx.beginPath();ctx.moveTo(...P([A[0]+nx*IN,A[1]+nz*IN]));ctx.lineTo(...P([B[0]+nx*IN,B[1]+nz*IN]));ctx.lineTo(...P([B[0]-nx*OUT,B[1]-nz*OUT]));ctx.lineTo(...P([A[0]-nx*OUT,A[1]-nz*OUT]));ctx.closePath();ctx.fill();}
  ctx.restore();
  // Round off the sharp corners the hand-drawn banks leave (Akyaka–Azmak, 2026-12-11): blur that stretch of the mask
  // and cut it back to a crisp edge, so every turn of the bank is a smooth curve (~12 m: more would thin the narrow channel).
  {const [u0,v0]=worldUV(-12.4,-26.8),[u1,v1]=worldUV(-6.8,-14.8),X=Math.floor(u0*(MASK-1)),Y=Math.floor(v0*(MASK-1)),W=Math.ceil((u1-u0)*(MASK-1)),H=Math.ceil((v1-v0)*(MASK-1)),R=12/MASK_M;
   const tmp=document.createElement('canvas');tmp.width=W;tmp.height=H;const t=tmp.getContext('2d',{willReadFrequently:true});t.filter=`blur(${R}px)`;t.drawImage(water,X,Y,W,H,0,0,W,H);t.filter='none';
   const blurred=t.getImageData(0,0,W,H),orig=ctx.getImageData(X,Y,W,H),pad=Math.ceil(R*2);
   for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=(y*W+x)*4;if(x<pad||y<pad||x>=W-pad||y>=H-pad)continue;const a=blurred.data[i+3]>=128?255:0;orig.data[i]=orig.data[i+1]=orig.data[i+2]=255;orig.data[i+3]=a;}
   ctx.putImageData(orig,X,Y);}
}
function maskSampler(canvas){const pixels=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,MASK,MASK).data;return (x,z)=>{const [u,v]=worldUV(x,z);if(u<0||v<0||u>1||v>1)return false;return pixels[(clamp(Math.floor(v*(MASK-1)),0,MASK-1)*MASK+clamp(Math.floor(u*(MASK-1)),0,MASK-1))*4+3]>100;};}
// The shoreline is rendered from this independently sampled, rounded high-resolution mask,
// rather than the much coarser DEM mesh. A small original-mask contribution retains narrow rivers.
function smoothWaterGeometry(original,radiusMeters){
  const canvas=canvasMask(),ctx=canvas.getContext('2d',{willReadFrequently:true}),radius=radiusMeters/(WIDTH*100/MASK);ctx.filter=radius>0?`blur(${radius}px)`:'none';ctx.drawImage(original,0,0);ctx.filter='none';
  const blurred=ctx.getImageData(0,0,MASK,MASK),source=original.getContext('2d').getImageData(0,0,MASK,MASK);
  for(let i=3;i<blurred.data.length;i+=4)blurred.data[i]=Math.round(blurred.data[i]*.76+source.data[i]*.24);
  ctx.putImageData(blurred,0,0);
  const threshold=110,pixels=blurred.data;
  const water=(x,z)=>{const [u,v]=worldUV(x,z);if(u<0||v<0||u>1||v>1)return false;return pixels[(Math.round(v*(MASK-1))*MASK+Math.round(u*(MASK-1)))*4+3]>=threshold;};
  // Continuous signed distance: below water is negative, above water positive. Sampling
  // this field before triangulation eases the physical shore slope on both sides.
  const n=768,small=document.createElement('canvas');small.width=small.height=n;const sc=small.getContext('2d',{willReadFrequently:true});sc.drawImage(canvas,0,0,n,n);const data=sc.getImageData(0,0,n,n).data,wet=new Uint8Array(n*n),landDist=new Float32Array(n*n),waterDist=new Float32Array(n*n);
  for(let i=0;i<wet.length;i++){wet[i]=data[i*4+3]>=threshold?1:0;landDist[i]=wet[i]?1e6:0;waterDist[i]=wet[i]?0:1e6;}
  const relax=(d)=>{for(let j=0;j<n;j++)for(let i=0;i<n;i++){const k=j*n+i;if(i)d[k]=Math.min(d[k],d[k-1]+1);if(j){d[k]=Math.min(d[k],d[k-n]+1);if(i)d[k]=Math.min(d[k],d[k-n-1]+1.414);if(i<n-1)d[k]=Math.min(d[k],d[k-n+1]+1.414);}}
    for(let j=n-1;j>=0;j--)for(let i=n-1;i>=0;i--){const k=j*n+i;if(i<n-1)d[k]=Math.min(d[k],d[k+1]+1);if(j<n-1){d[k]=Math.min(d[k],d[k+n]+1);if(i<n-1)d[k]=Math.min(d[k],d[k+n+1]+1.414);if(i)d[k]=Math.min(d[k],d[k+n-1]+1.414);}}};
  relax(landDist);relax(waterDist);
  const sdf=new Float32Array(n*n);for(let i=0;i<sdf.length;i++)sdf[i]=(wet[i]?-(landDist[i]-.5):(waterDist[i]-.5))*WIDTH/n;
  const signedDistance=(x,z)=>{const[u,v]=worldUV(x,z),fx=clamp(u*(n-1),0,n-1),fy=clamp(v*(n-1),0,n-1),a=Math.floor(fx),b=Math.floor(fy),c=Math.min(n-1,a+1),d=Math.min(n-1,b+1),tx=fx-a,ty=fy-b;return (sdf[b*n+a]*(1-tx)+sdf[b*n+c]*tx)*(1-ty)+(sdf[d*n+a]*(1-tx)+sdf[d*n+c]*tx)*ty;};
  return {water,waterCanvas:canvas,signedDistance};
}
function geographyFromMasks(masks,complete,radiusMeters=20){return {...smoothWaterGeometry(masks.water,radiusMeters),flowCanvas:masks.flow,forest:maskSampler(masks.forest),wetland:maskSampler(masks.wetland),complete,radiusMeters,withShoreRadius:meters=>geographyFromMasks(masks,complete,meters)};}
// radiusMeters: the shore setting the world will use, so the shoreline is worked out once.
export function previewGeography(radiusMeters){return geographyFromMasks(fallbackMasks(),false,radiusMeters);}
export async function loadGeography(radiusMeters) {
  let masks=null,complete=false,waterFeatures=0;
  try {
    const jobs=tilesIn(VECTOR_Z);let index=null;  // the tile index is only asked for when a tile is missing from our site
    const template=()=>index??=fetchTimeout('https://tiles.openfreemap.org/planet').then(r=>r.json()).then(json=>json.tiles[0]);
    const next={water:canvasMask(),forest:canvasMask(),wetland:canvasMask(),flow:canvasMask()};
    const mouthLines=[],riverLines=[];
    const results=await Promise.allSettled(jobs.map(async tile=>{
      const tileData=decodeTile(await (await fetchTile(`osm/${tile.z}/${tile.x}/${tile.y}.pbf`,async()=>(await template()).replace('{z}',tile.z).replace('{x}',tile.x).replace('{y}',tile.y))).arrayBuffer());
      for(const [name,layer] of Object.entries(tileData.layers)) {
        if(!['water','waterway','landcover','landuse'].includes(name))continue;
        for(let i=0;i<layer.length;i++){
          const f=layer.feature(i),kind=String(f.properties.class||f.properties.subclass||'');
          if(name==='water'&&f.type===3){paintFeature(next.water,f,tile);waterFeatures++;}
          else if(name==='waterway'&&f.type===2&&/river|canal/.test(kind)){
            // The streams south of the Azmak are a few metres wide: a 70 m bed there drowned Akçapınar and its venues.
            if(kind==='river'&&/azma/i.test(String(f.properties.name||''))){}  // the Azmak is drawn by widenAzmak alone (widened toward the delta only)
            else if(kind==='river'){paintFeature(next.water,f,tile,RIVER_M/MASK_M,STREAM_BOX,false);paintFeature(next.water,f,tile,STREAM_M/MASK_M,STREAM_BOX,true);}
            else paintFeature(next.water,f,tile,CANAL_M/MASK_M);
            if(!/azma/i.test(String(f.properties.name||''))){paintFlow(next.flow,f,tile,(kind==='river'?RIVER_M*1.6:CANAL_M*2.5)/MASK_M);mouthLines.push({...featureLine(f,tile),name:String(f.properties.name||'')});}
            if(kind==='river')riverLines.push({...featureLine(f,tile),name:String(f.properties.name||'')});}
          else if(f.type===3&&/wood|forest/.test(kind))paintFeature(next.forest,f,tile);
          else if(f.type===3&&/wetland|marsh|reed/.test(kind))paintFeature(next.wetland,f,tile);
        }
      }
    }));
    widenMouths(next.water,next.flow,mouthLines);
    widenAzmak(next.water,next.flow,riverLines);fillLand(next.water);shiftAzmak(next.water,next.flow);
    strokeFlow(next.flow.getContext('2d'),AZMAK_MOUTH_REACH.map(([x,z])=>{const [u,v]=worldUV(x,z);return [u*(MASK-1),v*(MASK-1)];}),AZMAK_MOUTH_M*1.3/MASK_M);  // the last reach flows out to sea
    if(results.every(r=>r.status==='fulfilled')&&waterFeatures>0){masks=next;complete=true;}
  }catch(e){console.info('OpenFreeMap fallback:',e.message);}
  masks??=fallbackMasks();
  // Akçapınar's stream ends in the village in the map data; a short bed carries it on west along the low ground to
  // the stream coming from Gökçe, so the two read as one waterway instead of a pool cut off among the houses.
  {const ctx=masks.water.getContext('2d');ctx.strokeStyle='#fff';ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=AKCAPINAR_STREAM_M/MASK_M;pathGeo(ctx,[AKCAPINAR_STREAM],false);ctx.stroke();
   strokeFlow(masks.flow.getContext('2d'),AKCAPINAR_STREAM.map(([lon,lat])=>{const[x,z]=toWorld(lon,lat),[u,v]=worldUV(x,z);return[u*MASK,v*MASK];}),AKCAPINAR_STREAM_M*1.6/MASK_M);}
  {const ctx=masks.water.getContext('2d'),fl=masks.flow.getContext('2d');ctx.strokeStyle='#fff';ctx.lineCap=ctx.lineJoin='round';
   const px=([lon,lat])=>{const[x,z]=toWorld(lon,lat),[u,v]=worldUV(x,z);return[u*MASK,v*MASK];};
   for(const r of GOKCE_RIVERS){const pts=r.line.map(px),len=[0];for(let i=1;i<pts.length;i++)len.push(len[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1])*MASK_M);
     const total=len.at(-1);
     for(let i=1;i<pts.length;i++){const fromMouth=total-(len[i-1]+len[i])/2,t=Math.min(1,fromMouth/450);
       const w=(r.mouth+(r.body-r.mouth)*t*(2-t)+(r.end-r.body)*Math.max(0,(fromMouth-total*.65)/(total*.35+1)))/MASK_M;
       ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(...pts[i-1]);ctx.lineTo(...pts[i]);ctx.stroke();if(i<pts.length-1)strokeFlow(fl,[pts[i-1],pts[i]],Math.min(w,r.body/MASK_M));/* akıntı yatağın içinde kalır, denize taşmaz */}}}
  // A venue always stands on dry ground: the river beds are drawn wider than the real streams, so clear ~14 m
  // around every venue (Edit. in Akçapınar, West Bistro and Soul Fit on the Azmak bank were under water).
  try{const {venues=[]}=await (await fetch('./data/venues.json')).json(),ctx=masks.water.getContext('2d');ctx.save();ctx.globalCompositeOperation='destination-out';
    for(const v of venues){const lat=v.location?.lat,lon=v.location?.lon??v.location?.lng;if(!Number.isFinite(lat)||!Number.isFinite(lon))continue;
      const [x,z]=toWorld(lon,lat),[u,w]=worldUV(x,z);ctx.beginPath();ctx.arc(u*MASK,w*MASK,VENUE_DRY_M/MASK_M,0,Math.PI*2);ctx.fill();}
    ctx.restore();}catch(e){console.info('Venue ground not cleared:',e.message);}
  return geographyFromMasks(masks,complete,radiusMeters);
}

// The D400's eastern carriageway along Ağaçlı Yol, south to north (lon, lat), and the avenue's layout east of it
// (world units): first tree row, footpath, second tree row.
export const AVENUE_HIGHWAY=[[28.35835,37.0347],[28.3585,37.0353],[28.35864,37.0361],[28.35869,37.0382],[28.35874,37.0422],[28.35877,37.0450],[28.35882,37.0486]];
export const AVENUE_ROWS=[.22,.74],AVENUE_PATH=.48;
const minus=(a,b)=>[a[0]-b[0],a[1]-b[1]];
// A polyline moved sideways by d (positive: to the right of travel, i.e. east for a line heading north).
export function offsetLine(points,d){return points.map((p,i)=>{const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1;return [p[0]-dz/l*d,p[1]+dx/l*d];});}
// Roundabouts drawn larger and perfectly round than the map's ring ways: within `cut` of the centre every road piece
// is removed, the roads coming in stop on a circle of radius `lane`, and that circle (split into arcs between the
// roads that meet it, so cars can turn from one onto the next) becomes the ring road. The island and the traffic
// lights are in traffic-signals.js.
export const ROUNDABOUTS=[{centre:[28.35866,37.04958],lane:.38,cut:.38,island:.3,kind:'trunk'}];  // north end of Ağaçlı Yol
export function shapeRoundabouts(paths){
  for(const rb of ROUNDABOUTS){const [cx,cz]=toWorld(...rb.centre),R=rb.lane,inside=p=>Math.hypot(p[0]-cx,p[1]-cz)<rb.cut,out=[],joins=[];
    // Where segment a(outside)->b(inside) meets the circle.
    const meet=(a,b)=>{let lo=0,hi=1;for(let i=0;i<30;i++){const m=(lo+hi)/2,x=a[0]+(b[0]-a[0])*m,z=a[1]+(b[1]-a[1])*m;if(Math.hypot(x-cx,z-cz)<rb.cut)hi=m;else lo=m;}
      const x=a[0]+(b[0]-a[0])*lo,z=a[1]+(b[1]-a[1])*lo,ang=+Math.atan2(z-cz,x-cx).toFixed(6);return {ang,p:[cx+Math.cos(ang)*R,cz+Math.sin(ang)*R]};};
    for(const road of paths){let run=[];const pts=road.points;
      const flush=()=>{if(run.length>1)out.push({kind:road.kind,points:run});run=[];};
      for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[i-1];
        if(!inside(p)){if(i&&inside(q)){const m=meet(p,q);run=[m.p];joins.push(m.ang);}run.push(p);}
        else if(i&&!inside(q)){const m=meet(q,p);run.push(m.p);joins.push(m.ang);flush();}}
      flush();}
    paths.splice(0,paths.length,...out.filter(r=>r.points.length>1));
    // The ring: arcs between neighbouring joins (~3 m steps), their ends exactly the roads' end points.
    const angs=[...new Set(joins)].sort((a,b)=>a-b);if(!angs.length)angs.push(0);
    angs.forEach((a,i)=>{let b=angs[(i+1)%angs.length];if(b<=a)b+=Math.PI*2;const n=Math.max(2,Math.ceil((b-a)*R/.03)),points=[];
      for(let k=0;k<=n;k++){const t=k===n?angs[(i+1)%angs.length]:a+(b-a)*k/n;points.push([cx+Math.cos(t)*R,cz+Math.sin(t)*R]);}
      paths.push({kind:rb.kind,points,roundabout:true});});
  }
  return paths;
}
export async function loadLocalMaps() {
  const [roads,venues]=await Promise.all([fetch('./data/map-roads.json').then(r=>r.json()),fetch('./data/venues.json').then(r=>r.json())]);
  const mask=canvasMask(),ctx=mask.getContext('2d');ctx.lineCap=ctx.lineJoin='round';ctx.strokeStyle='#fff';
  const paths=shapeRoundabouts(roads.roads.map(r=>({kind:r.kind,points:r.points.map(([lat,lon])=>toWorld(lon,lat))})));
  // Ağaçlı Yol's footpath runs only ~17 m east of the divided D400, inside the highway's drawn verge. Lay it out
  // at AVENUE_PATH m east of the highway instead, so the avenue reads highway, trees, path, trees (west to east).
  const near=(r,lon,lat)=>r.points.some(p=>Math.hypot(...minus(p,toWorld(lon,lat)))<.06),path=paths.find(r=>r.kind==='service'&&near(r,28.35878,37.0454)&&near(r,28.35893,37.0386)&&near(r,28.35893,37.0346));
  if(path){const line=offsetLine(AVENUE_HIGHWAY.map(([lon,lat])=>toWorld(lon,lat)),AVENUE_PATH).filter((p,i,a)=>i>0&&i<a.length-1);
    path.points=[path.points[0],...line.reverse(),path.points.at(-1)];}
  for(const road of paths){ctx.beginPath();road.points.forEach(([x,z],i)=>{const[u,v]=worldUV(x,z);if(i)ctx.lineTo(u*MASK,v*MASK);else ctx.moveTo(u*MASK,v*MASK);});ctx.lineWidth=/trunk|primary|secondary/.test(road.kind)?6:3.4;ctx.stroke();}
  return {roads:paths,roadMask:maskSampler(mask),venues:venues.venues.filter(v=>v.location)};
}
