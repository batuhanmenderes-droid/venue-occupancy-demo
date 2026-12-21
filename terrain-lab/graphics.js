// Shared by the React settings sheet and the isolated Three.js document.
// Densities scale the active artistic day/night profile, never overwrite it.
export const graphicsKey='venue:sculpted:graphics:v1';
export const presets=['Auto','Low','Medium','High','Ultra','Custom'];
const tiers=['Low','Medium','High','Ultra'];
export function graphicsSchema(samples){
  const group=(title,...controls)=>({title,controls});
  const pick=(key,label,values)=>({key,label,options:values.map(x=>Array.isArray(x)?x:[String(x),String(x)])});
  const flag=(key,label)=>pick(key,label,['On','Off']);
  const rate=(key,label)=>pick(key,label,['Native',15,24,30,45,60,90,120]);
  const percent=(key,label,min=0)=>({key,label,min,max:100,step:5,format:v=>v+'%'});
  let targets=true;
  try{if(typeof window!=='undefined')targets=localStorage.getItem('venue:sculpted:water-target')!=='false';}catch{}
  const waterControls=targets?[percent('waterScale','Water render scale',50),flag('adaptiveWater','Adaptive water resolution')]:[];
  const aa=[['off','Off'],['fxaa','Low · FXAA']];
  if(samples>=2)aa.push(['msaa2','Medium · MSAA 2×']);
  if(samples>=4)aa.push(['msaa4','High · MSAA 4×']);
  if(samples>=8)aa.push(['msaa8','MSAA 8×']);
  return [
    group('Display',pick('target','Target FPS',[30,45,60,90,120,'Unlimited']),flag('adaptive','Adaptive resolution'),percent('scale','Render scale',50),
      {key:'ratio',label:'Maximum pixel ratio',min:1,max:3,step:.1,format:v=>v.toFixed(1)},pick('aa','Anti-aliasing',aa)),
    group('Environment',pick('terrain','Terrain quality',tiers),pick('lod','LOD quality',tiers),
      percent('distance','Render distance',50),percent('trees','Tree density'),percent('grass','Grass density'),percent('reeds','Reed density'),percent('bushes','Bush density'),rate('windHz','Vegetation animation')),
    group('Water quality',...waterControls,pick('waterQuality','Water quality',tiers),pick('waveQuality','Wave quality',['Low','Full']),pick('mirrors','Reflection quality',['Low','Medium','Full']),
      flag('shore','Shoreline foam'),flag('coast','Coastal waves'),flag('specular','Specular highlights'),rate('waterHz','Water animation')),
    group('Lighting quality',pick('filter','Shadow quality',[['hard','Hard'],['pcf','PCF'],['soft','Soft PCF']]),percent('reach','Shadow distance',50),
      pick('shadow','Shadow resolution',[1024,2048,3072,4096]),flag('sunGlint','Sun reflections'),flag('night','Night windows'),flag('headlights','Vehicle lights'),rate('lightHz','Lighting updates')),
    group('Animation',rate('hz','Animation update frequency'),rate('carsHz','Traffic updates'),rate('boatsHz','Boat updates'),rate('kitesHz','Kitesurfer updates'),rate('particlesHz','Particle updates'),
      percent('traffic','Traffic density'),percent('river','River boat density'),percent('riders','Kitesurfer density'),percent('dust','Particle density'),rate('blobHz','Crowd blob updates')),
    group('Advanced',flag('overlay','Performance overlay'),flag('wire','Wireframe mode'),flag('visualize','LOD visualization')),
    group('Developer diagnostics',flag('culling','Frustum culling'),flag('chunks','Chunk rendering'),flag('instancing','GPU instancing · riders and boats'),flag('batching','Static batching · pine crowns')),
    group('Benchmark layers',...['Terrain','Water','Forests','Grass','Buildings','Shadows','Vehicles','Boats','Kitesurfers','Blobs','Post'].map((s,i)=>flag('show'+s,['Terrain','Water','Forests','Grass','Buildings','Shadows','Vehicles','Boats','Kitesurfers','Crowd blobs','Post-processing'][i])))
  ];
}
export function qualityPreset(preset='Ultra',samples=4,small=false){
  const tier=preset==='Auto'?(small?'Medium':'High'):tiers.includes(preset)?preset:'High';
  const index=tiers.indexOf(tier),low=index===0,ultra=index===3;
  const o={preset,waterScale:100,adaptiveWater:preset==='Auto'?'On':'Off',terrain:tier,lod:tier,waterQuality:tier,waveQuality:low?'Low':'Full',mirrors:['Low','Medium','Full','Full'][index],
    target:preset==='Auto'?(small?'45':'60'):'Unlimited',adaptive:preset==='Auto'?'On':'Off',ratio:[1,1.5,2,3][index],
    scale:[80,90,100,100][index],aa:ultra?(samples>=4?'msaa4':samples>=2?'msaa2':'fxaa'):'fxaa',
    filter:low?'pcf':'soft',shadow:index<2?'1024':'2048',wire:'Off',overlay:'Off',visualize:'Off',
    grass:[55,80,100,100][index],trees:[75,90,100,100][index],reeds:[60,85,100,100][index],
    hz:['24','30','60','Native'][index],blobHz:low?'15':'Native'};
  for(const {controls} of graphicsSchema(samples))for(const c of controls)o[c.key]??=c.options?.[0][0]??100;
  return o;
}
// The default graphics (the studio's tuned set, Ultra-based): used when the user has saved nothing.
export const defaultGraphics={"waterScale":70,"adaptiveWater":"Off","terrain":"Ultra","lod":"Ultra","waterQuality":"High","waveQuality":"Full","mirrors":"Full","target":"Unlimited","adaptive":"Off","ratio":3,"scale":100,"aa":"msaa4","filter":"soft","shadow":"2048","wire":"Off","overlay":"Off","visualize":"Off","grass":100,"trees":100,"reeds":100,"hz":"Native","blobHz":"Native","distance":100,"bushes":100,"windHz":"Native","shore":"On","coast":"On","specular":"On","waterHz":"15","reach":100,"sunGlint":"On","night":"On","headlights":"On","lightHz":"Native","carsHz":"Native","boatsHz":"Native","kitesHz":"Native","particlesHz":"Native","traffic":100,"river":100,"riders":100,"dust":100,"culling":"On","chunks":"On","instancing":"On","batching":"On","showTerrain":"On","showWater":"On","showForests":"On","showGrass":"On","showBuildings":"On","showShadows":"On","showVehicles":"On","showBoats":"On","showKitesurfers":"On","showBlobs":"On","showPost":"On"};
export function readGraphics(samples,small,key=graphicsKey){
  let raw;
  try{raw=JSON.parse(localStorage.getItem(key));}catch{}
  if(!presets.includes(raw?.preset))return {...qualityPreset('Ultra',samples,small),...defaultGraphics,preset:'Custom'};  // nothing saved: the default set
  const preset=raw.preset;
  const value=qualityPreset(preset,samples,small);
  if(preset!=='Custom')return value;
  for(const {controls} of graphicsSchema(samples))for(const c of controls){
    const x=raw[c.key];
    if(c.options?c.options.some(([v])=>v===x):Number.isFinite(x)&&x>=c.min&&x<=c.max)value[c.key]=x;
  }
  return value;
}

export class AdaptiveQualityController {
  constructor(){this.reset();}
  reset(){this.factor=1;this.start=0;this.count=0;this.slow=0;this.fast=0;this.cooldown=0;}
  sample(now,config){
    if(config.adaptive!=='On'||now<this.cooldown)return false;
    if(!this.start||now-this.last>500){this.start=this.last=now;this.count=0;return false;}
    this.last=now;this.count++;
    if(now-this.start<1200)return false;
    const ms=(now-this.start)/this.count,target=1000/(Number(config.target)||60);
    this.start=now;this.count=0;
    this.slow=ms>target*1.13?this.slow+1:0;
    // A paced renderer cannot exceed its cap. Probe up only after four stable windows.
    this.fast=ms<=target*1.025?this.fast+1:0;
    if(this.slow<2&&this.fast<4)return false;
    const next=Math.max(50/config.scale,Math.min(1,this.factor+(this.slow>=2?-.08:.04)));
    this.fast=this.slow=0;
    if(next===this.factor)return false;
    this.factor=next;this.cooldown=now+4000;this.start=0;
    return true;
  }
}
