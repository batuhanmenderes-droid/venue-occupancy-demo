import { WaterPipeline } from './water-pipeline.js';
import { graphicsKey, qualityPreset, readGraphics, AdaptiveQualityController } from './graphics.js';
import { applyMaterials } from './graphics-runtime.js';
import { releaseWorld, AnimationScheduler } from './render-runtime.js';
import { ChunkManager, lodLevel } from './chunk-manager.js';
import { monitor } from './performance-monitor.js';
// Akyaka 3D haritası — giriş noktası (stüdyo: index.html, uygulama: index.html?embedded=1 iframe'i).
// Akış: init() → veriler (geo.js) → buildWorld() dünyayı kurar (world.js + modüller) → settings.applyAll() ayarları
// uygular → frame() her karede ışık/su/trafik günceller ve çizer. Ayarlar: render-settings.js (panel + varsayılanlar),
// applyRenderSetting() ayarı sahneye bağlar; gece/gündüz presetleri data/default-render-settings.json'da.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { WIDTH, DEPTH, toWorld, loadElevation, loadGeography, loadLocalMaps, previewElevation, previewGeography, randomSeed } from './geo.js';
import { SWELL_GLSL, prepareRock, makeField, addTerrain, addWater, addRoads, addNature, addClouds, makeShoreTexture, terrainDaylight, shoreTint, shoreUniforms, setShoreBank } from './world.js';
import { createRenderSettings } from './render-settings.js';
import { addTraffic } from './traffic.js?v=2';
import { addWaterActivity } from './water-activity.js';
import { addVillageDetails } from './village-details.js';
import { addStreetLights, installLampLight } from './streetlights.js';
import { addTrafficSignals } from './traffic-signals.js';
import { addParkedCars } from './parked-cars.js';
import { addYachts } from './yachts.js';
import { addRain } from './rain.js';
import { createHeatLayer } from './heat.js';
import { installEdgeFade, installDiscCut } from './edge-fade.js';
import { addCloudRays, installCloudShadows, cloudUniforms } from './clouds.js';
import { addFences, updateTractors } from './fences.js';
import { addCoastalPines } from './coastal-pines.js';
import { updateWind, setWindSetting } from './wind.js';
import { addLandmarks } from './landmarks.js';
import { loadApplicationPreset, saveApplicationPreset } from './preset.js';
import { createHouseLayer, createHouseEditor, loadHouses, watchHouses } from './houses.js';
import { loadSculpt, createSculptEditor, watchSculpt } from './terrain-sculpt.js';
import { createBuildIntro } from './build-intro.js?v=10';

const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search),benchmark=params.get('benchmark')==='1';
const OVERVIEW_MIN_ZOOM=.25; // the app map can zoom out independently of the starting camera scale
// The app's southern limit: the bottom of the screen never goes further south than this, on phones and desktops alike
// (chosen on the map), so the map's edge never shows under the bottom bar. Ground (y = 0) latitude; at the venues'
// height the screen's bottom edge is then 36.9903.
const APP_SOUTH_LAT=36.9919;
// The app's northern limit, chosen the same way (screen top at 37.1030° at the venues' height); it lies a little past
// the drawn map, so the northern cloud bank may just show at the top, as chosen.
const APP_NORTH_LAT=37.1046;
// The app's east and west limits: the screen's right and left edges never go past these (chosen on a phone).
const APP_EAST_LON=28.3786,APP_WEST_LON=28.2958;
const embedded=params.get('embedded')==='1'&&window.parent!==window;
// ?backdrop=1: the map as a page background (no labels, credits or loading card; nothing to click).
if(embedded&&new URLSearchParams(location.search).get('backdrop')==='1')document.body.classList.add('backdrop');
if(embedded)document.body.classList.add('embedded');
let embeddedActive=true,pendingVenueData=null,embeddedReady=false;
// The view goes straight to the app's pin layer when it can (same origin): the pins then move in this very frame,
// not a frame later as a message would. Everything else (and the view as a fallback) goes by message.
const notifyParent=(type,data={})=>{if(!embedded)return;if(type==='view')try{if(window.parent.__venueMapView?.(data))return;}catch{}window.parent.postMessage({type:`venue-map:${type}`,...data},location.origin);};
const rockReady=prepareRock();
const [applicationPreset,savedHouses]=await Promise.all([loadApplicationPreset(),loadHouses(),loadSculpt()]);
const root=$('scene'),labelRoot=$('labels'),mobile=benchmark||matchMedia('(max-width: 680px)').matches;
const preferReduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const renderer=new THREE.WebGLRenderer({antialias:false,alpha:false,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio||1,mobile?1.7:2.25));  // the app's embedded map renders at the studio's qualityrenderer.setSize(innerWidth,innerHeight);
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.03;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.localClippingEnabled=true;
root.appendChild(renderer.domElement);

const scene=new THREE.Scene();scene.background=new THREE.Color('#bacbb2');scene.fog=new THREE.Fog('#bdcdb7',115,190);
// A sky behind the map (2026-12-21): a screen-space gradient from the scene's background colour (what the fog and the
// edges blend into) at the bottom to a clear blue at the top, a deep night blue after dark.
const skyUniforms={horizon:{value:scene.background},night:{value:0},rain:{value:0},rainTop:{value:new THREE.Color('#8f9aa1')},dayTop:{value:new THREE.Color('#6fa6d8')},nightTop:{value:new THREE.Color('#1a3156')}};
{const sky=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:skyUniforms,depthTest:false,depthWrite:false,fog:false,
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,.9999,1.);}',
  fragmentShader:'uniform vec3 horizon,dayTop,nightTop,rainTop;uniform float night,rain;varying vec2 vUv;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}void main(){vec3 top=mix(mix(dayTop,rainTop,rain),nightTop,night);vec3 c=mix(horizon,top,smoothstep(.25,.95,vUv.y));vec2 g=floor(gl_FragCoord.xy/3.);float s=h(g),star=step(.9965,s)*(.35+.65*h(g+7.3))*smoothstep(.3,.85,vUv.y)*night;gl_FragColor=vec4(c+vec3(.85,.9,1.)*star,1.);}'  /* stars at night */}));
 sky.frustumCulled=false;sky.renderOrder=-1000;sky.name='Sky';scene.add(sky);}
shoreTint.value=scene.background;  // the land's shoreline blend follows the sky colour, day and night
const edgeFadeUniforms={extent:{value:new THREE.Vector2(WIDTH,DEPTH)},tint:{value:scene.background},width:{value:8}};
const hemisphere=new THREE.HemisphereLight('#e4f4dd','#72734e',1.44),ambient=new THREE.AmbientLight('#e4f4dd',.31);scene.add(hemisphere,ambient);
const sun=new THREE.DirectionalLight('#ffd08a',2.5);sun.position.set(-43,74,42);sun.target.position.set(0,0,0);sun.castShadow=true;
sun.shadow.mapSize.set(mobile?2048:3072,mobile?2048:3072);sun.shadow.camera.left=-63;sun.shadow.camera.right=63;sun.shadow.camera.top=58;sun.shadow.camera.bottom=-58;sun.shadow.camera.near=.5;sun.shadow.camera.far=220;sun.shadow.bias=-.00015;sun.shadow.normalBias=.055;sun.shadow.radius=3;sun.shadow.autoUpdate=false;
scene.add(sun,sun.target);
// Moonlight on land (night only): a cool light from the north, the same side as the moon path on the bay, so
// slopes, trees and bushes facing the viewer catch a silver sheen; the matte materials turn a little glossy at night.
const moonLight=new THREE.DirectionalLight('#e1edff',0);moonLight.position.set(-18,46,-80);moonLight.target.position.set(0,0,0);scene.add(moonLight,moonLight.target);
// A little warm light still comes from the western horizon after sunset.
// It is diffuse and weak, so the cool moonlight remains the dominant key.
// Static lighting: the twilight bounce is folded into the ambient light (it is no longer a light every material pays for);
// the object stays so the build intro can still scale it.
const twilightBounce=new THREE.DirectionalLight('#ffd9b1',0);twilightBounce.position.set(-95,18,12);
const moonSheen=[];
// Water is lit like the land: its colours are scaled by these, relative to the original daylight they were tuned in
// (sky fill 1.75 in #f9f5df, sun 2.5 in #ffe3b3 at 37°), so the default day keeps its look and every light change
// (sun/moon colour and intensity, ambient) now reaches the sea too.
const lum=c=>c.r*.2126+c.g*.7152+c.b*.0722,WATER_REF=lum(new THREE.Color('#f9f5df'))*1.75+lum(new THREE.Color('#ffe3b3'))*2.5*Math.sin(37*Math.PI/180);
const waterFill=new THREE.Color(),waterKey=new THREE.Color(),waterTmp=new THREE.Color(),waterGrey=new THREE.Color();
// A light's colour reaches the water a little softened (55% of its tint, full brightness): strongly coloured light
// (a blue moon, an orange sun) tints the sea without pushing it to a neon blue or orange.
const waterLight=(target,color,intensity)=>{const l=lum(color);waterTmp.copy(color).lerp(waterGrey.setRGB(l,l,l),.45);return target.add(waterTmp.multiplyScalar(intensity));};

const camera=new THREE.OrthographicCamera(-55,55,42,-42,.1,320);
const gl=renderer.getContext();
const floatTarget=!!gl.getExtension('EXT_color_buffer_float');
try{localStorage.setItem('venue:sculpted:water-target',String(floatTarget));}catch{}
let maxSamples=0;
try { const supported=gl.getInternalformatParameter(gl.RENDERBUFFER,floatTarget?gl.RGBA16F:gl.RGBA8,gl.SAMPLES);maxSamples=Math.min(gl.getParameter(gl.MAX_SAMPLES),Math.max(0,...supported)); } catch {}
const renderTarget=new THREE.WebGLRenderTarget(1,1,{type:floatTarget?THREE.HalfFloatType:THREE.UnsignedByteType,samples:0,stencilBuffer:true});
const composer=new EffectComposer(renderer,renderTarget);
composer.addPass(new RenderPass(scene,camera));
const filmOutput = new OutputPass();
filmOutput.uniforms.filmStrength = { value: 1 };
filmOutput.uniforms.filmTint = { value: new THREE.Vector2(1, 1) };
// Grade linear RGB after tone mapping and before the display transfer, using the existing scene sample.
filmOutput.material.fragmentShader = filmOutput.material.fragmentShader
  .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse; uniform float filmStrength; uniform vec2 filmTint;')
  .replace('#ifdef SRGB_TRANSFER', `
    vec3 sceneColor = gl_FragColor.rgb;
    float luminance = dot(sceneColor, vec3(.2126, .7152, .0722));
    float shade = 1.0 - smoothstep(.04, .45, luminance);
    float sunlight = smoothstep(.28, .85, luminance);
    vec3 film = mix(sceneColor, vec3(luminance), .08 + .14 * shade);
    film *= 1.0 + mix(vec3(-.15, -.02, .13) * filmTint.x, vec3(.04, 0., -.03) * filmTint.y, sunlight);
    film += shade * filmTint.x * vec3(.002, .006, .013);
    gl_FragColor.rgb = mix(sceneColor, film, filmStrength);
    #ifdef SRGB_TRANSFER`);
composer.addPass(filmOutput);
const fxaa=new ShaderPass(FXAAShader);fxaa.enabled=false;composer.addPass(fxaa);
renderer.info.autoReset=false;
const audit=params.has('audit');
const profiler=monitor(renderer,scene,camera,audit);
const excluded=new Set((params.get('omit')||'').split(','));
const layers={},scheduler=new AnimationScheduler();
let profileState={preset:'Ultra',chunks:0},chunks;
const managed=embedded||benchmark;
const smallDevice=matchMedia('(max-width: 680px)').matches||navigator.hardwareConcurrency<=4;
const adaptive=new AdaptiveQualityController();
let graphics=embedded?readGraphics(maxSamples,smallDevice):qualityPreset(benchmark&&params.get('quality')||'Ultra',maxSamples,smallDevice);
let qualityTimer,nextFrame=0,actorLevel=0;
const spatial={showGrass:true,showForests:true,distance:100,chunks:!excluded.has('chunks'),culling:true,lod:'Ultra'};
// Short, firm glide: the map follows the finger 1:1 and stops within ~0.2 s of letting go. Damping is per
// frame in OrbitControls, so it is rescaled by frame time to feel the same at 60 Hz and 120 Hz.
const PAN_DAMPING=.26;
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=PAN_DAMPING;controls.enablePan=true;controls.enableZoom=true;controls.enableRotate=true;controls.rotateSpeed=.58;controls.zoomSpeed=.82;controls.panSpeed=1;
controls.screenSpacePanning=false;controls.minPolarAngle=.38;controls.maxPolarAngle=1.04;controls.minAzimuthAngle=-Math.PI*.68;controls.maxAzimuthAngle=Math.PI*.68;controls.minZoom=1;controls.maxZoom=60;  // the app sets its own closest zoom (APP_MAX_PPM)
controls.mouseButtons={LEFT:THREE.MOUSE.PAN,MIDDLE:THREE.MOUSE.DOLLY,RIGHT:THREE.MOUSE.ROTATE};controls.touches={ONE:THREE.TOUCH.PAN,TWO:THREE.TOUCH.DOLLY_PAN};
if(embedded){controls.enableRotate=false;controls.mouseButtons={LEFT:THREE.MOUSE.PAN,MIDDLE:THREE.MOUSE.DOLLY,RIGHT:THREE.MOUSE.PAN};}

const DEFAULT_VIEW={position:[-72,72,70.2],target:[0,0,-1.8],zoom:1};
const LOCK_KEY='akyaka:locked-view:v1';
function readLockedView(){const valid=s=>s&&s.position?.length===3&&s.target?.length===3&&[...s.position,...s.target,s.zoom].every(Number.isFinite)&&s.zoom>=1&&s.zoom<=10;try{const saved=JSON.parse(localStorage.getItem(LOCK_KEY)||'null');if(valid(saved))return saved;}catch{}return valid(applicationPreset.view)?structuredClone(applicationPreset.view):{...DEFAULT_VIEW};}
// In the app the map always faces north: the preset's tilt and zoom, turned so the camera looks due north.
// Seen more from above than the lab's preset: 35° from straight down, same distance.
let APP_TILT=60*Math.PI/180;  // default map tilt (the app's own setting overrides it)
function northView(v){const o=v.position.map((n,i)=>n-v.target[i]),d=Math.hypot(...o);return {position:[v.target[0],v.target[1]+d*Math.cos(APP_TILT),v.target[2]+d*Math.sin(APP_TILT)],target:[...v.target],zoom:v.zoom};}
let lockedView=embedded?northView(structuredClone(applicationPreset.view?.position?applicationPreset.view:DEFAULT_VIEW)):readLockedView(),viewReference=null,targetZoom=lockedView.zoom;
function groundFootprint(cam,u,v){cam.updateMatrixWorld(true);const dir=cam.getWorldDirection(new THREE.Vector3()),bounds={u0:Infinity,u1:-Infinity,v0:Infinity,v1:-Infinity};for(const a of [-1,1])for(const b of [-1,1]){const p=new THREE.Vector3(a,b,0).unproject(cam);p.addScaledVector(dir,-p.y/dir.y);const q=u.x*p.x+u.z*p.z,r=v.x*p.x+v.z*p.z;bounds.u0=Math.min(bounds.u0,q);bounds.u1=Math.max(bounds.u1,q);bounds.v0=Math.min(bounds.v0,r);bounds.v1=Math.max(bounds.v1,r);}return bounds;}
function persistLock(){if(embedded)return;try{localStorage.setItem(LOCK_KEY,JSON.stringify(lockedView));}catch{}}
function rebuildLock(){const ref=camera.clone();ref.position.fromArray(lockedView.position);ref.zoom=lockedView.zoom;ref.lookAt(new THREE.Vector3(...lockedView.target));ref.updateProjectionMatrix();ref.updateMatrixWorld(true);const u=new THREE.Vector3(1,0,0).applyQuaternion(ref.quaternion);u.y=0;u.normalize();const v=new THREE.Vector3(-u.z,0,u.x);const bounds=lockedView.bounds&&['u0','u1','v0','v1'].every(k=>Number.isFinite(lockedView.bounds[k]))?lockedView.bounds:groundFootprint(ref,u,v);lockedView.bounds=bounds;
// In the app the whole map can be panned to, up to the cloud banks at its edges.
const EDGE=6;viewReference=embedded?{u,v,u0:Math.max(-WIDTH/2+EDGE,toWorld(APP_WEST_LON,37.04)[0]),u1:Math.min(WIDTH/2-EDGE,toWorld(APP_EAST_LON,37.04)[0]),v0:toWorld(28.34,APP_NORTH_LAT)[1],v1:Math.min(DEPTH/2-EDGE,toWorld(28.34,APP_SOUTH_LAT)[1]),limited:true}:{u,v,...bounds};controls.minZoom=embedded?OVERVIEW_MIN_ZOOM:lockedView.zoom;persistLock();}
function configureCamera(){
  const aspect=innerWidth/Math.max(1,innerHeight),span=Math.max(69,Math.min(155,95/aspect));
  camera.left=-span*aspect/2;camera.right=span*aspect/2;camera.top=span/2;camera.bottom=-span/2;camera.updateProjectionMatrix();
  // App: start zoomed in just enough that the map fills the screen (no sky or cloud bank around it).
  if(embedded){const inner=12;lockedView.zoom=Math.max(1,span/Math.cos(APP_TILT)/(DEPTH-inner-4),span*aspect/(WIDTH-inner));delete lockedView.bounds;}
  rebuildLock();
  // App: you can zoom out past the screen-filling view (to 60% of it) and see the whole bay with the clouds around it.
  if(embedded)controls.minZoom=OVERVIEW_MIN_ZOOM;
}
configureCamera();
if(embedded){const o=new THREE.Vector3(...lockedView.position).sub(new THREE.Vector3(...lockedView.target)),polar=Math.acos(o.y/o.length());controls.minAzimuthAngle=controls.maxAzimuthAngle=0;controls.minPolarAngle=controls.maxPolarAngle=polar;}
// Equal X/Y/Z default offset gives the classic 35.264° isometric elevation.
function resetView(){camera.position.fromArray(lockedView.position);controls.target.fromArray(lockedView.target);camera.zoom=lockedView.zoom;targetZoom=lockedView.zoom;camera.updateProjectionMatrix();controls.update();}
function lockCurrentView(){lockedView={position:camera.position.toArray(),target:controls.target.toArray(),zoom:camera.zoom};rebuildLock();targetZoom=camera.zoom;const btn=$('lock-view');btn.title='Görünüm kaydedildi · Shift tık: varsayılan sınır';btn.setAttribute('aria-label','Görünüm sınırı kaydedildi');btn.classList.add('locked-flash');setTimeout(()=>btn.classList.remove('locked-flash'),900);}
resetView();
controls.addEventListener('start',()=>{targetZoom=camera.zoom;});

const clouds=addClouds(scene);
// Houses are placed by hand in the studio's Evler panel (houses.js); the world's trees, paths and fences make room for them.
const houseLayer=createHouseLayer(scene,savedHouses);
// Website hero (?build=1): the world is drawn in on cue — wire mesh, colour, houses and trees, then lighting (build-intro.js).
// ?bare=1: no map controls, only the map.
const buildIntro=embedded&&params.get('build')==='1'?createBuildIntro({scene,camera,controls,clouds,hideClouds:params.get('bare')==='1',labels:$('labels'),houseGroup:houseLayer.group,lights:{sun,moon:moonLight,bounce:twilightBounce,hemisphere,ambient,windows:()=>windowLights},onDone:()=>{renderer.shadowMap.needsUpdate=true;notifyParent('built');}}):null;
const bareMap=embedded&&params.get('bare')==='1';  // the website's hero: no chrome and no white clouds over the map
if(bareMap)document.body.classList.add('bare');
let updateCloudRays=null,yachts=null,landmarks=null,world=null,field=null,waterMaterial=null,local=null,venuePins=[],placeLabels=[],showVenues=embedded,dusk=applicationPreset.mode==='night',terrainMesh=null,particleSystem=null,traffic=null,streetLights=null,trafficSignals=null,waterActivity=null,grassMesh=null,windowLights=[];
let waterPipeline;
// Static lighting: the light, fog, sky and water colours ease for ~5 s after a change (a setting, day/night) and then stay
// fixed; nothing about them is recomputed per frame while the map just pans and zooms.
let lightFrames=0;
let waterClock=0,shadowClock=0,nightMix=dusk?1:0;
terrainDaylight.value=1-nightMix*.18;
  shoreUniforms.landFoamCap.value = THREE.MathUtils.lerp(.85, .30, nightMix);
let raf=0,settleFrames=150;
// The render loop runs only while the map can be seen (not in a background tab, not while the app shows another
// view) and restarts on any interaction or message. With reduced motion it stops shortly after the last change.
function wake(){settleFrames=150;if(world&&!raf&&!document.hidden&&(!embedded||embeddedActive))raf=requestAnimationFrame(frame);}
const cloudBounds=[new THREE.Plane(new THREE.Vector3(1,0,0),WIDTH/2),new THREE.Plane(new THREE.Vector3(-1,0,0),WIDTH/2),new THREE.Plane(new THREE.Vector3(0,0,1),DEPTH/2-7),new THREE.Plane(new THREE.Vector3(0,0,-1),DEPTH/2)];
let worldDem=null,worldGeo=null,shoreTimer=0,shoreBankNow=null;
const projectVec=new THREE.Vector3();
const colorDay={sky:new THREE.Color('#c0d2bb'),fog:new THREE.Color('#c4d3bd'),sun:new THREE.Color('#ffe3b3'),hemi:new THREE.Color('#f9f5df'),ground:new THREE.Color('#829372'),deep:new THREE.Color('#2e7184'),ocean:new THREE.Color('#42989c'),shallows:new THREE.Color('#8ec5a7'),foam:new THREE.Color('#e5ebc5')};
// Blue-hour lighting: the landscape still has its real colours under a cool sky.
const colorRain={sky:new THREE.Color('#b3bcbf'),fog:new THREE.Color('#b2bbbc'),sun:new THREE.Color('#e2e6e8'),hemi:new THREE.Color('#e4e8ea'),ground:new THREE.Color('#7b8378'),deep:new THREE.Color('#355a61'),ocean:new THREE.Color('#467173'),shallows:new THREE.Color('#6f9789'),foam:new THREE.Color('#d6dcd6')};
const colorDusk={sky:new THREE.Color('#263950'),fog:new THREE.Color('#526b83'),sun:new THREE.Color('#dbe7fa'),hemi:new THREE.Color('#c2d3e7'),ground:new THREE.Color('#747c80'),deep:new THREE.Color('#142e49'),ocean:new THREE.Color('#285b77'),shallows:new THREE.Color('#548f9a'),foam:new THREE.Color('#b8d4d6')};
// Su renkleri ayarı gündüz rengini belirler; gece rengi, yerleşik gece/gündüz oranıyla ondan türetilir (stüdyoda iki mod
// tek ayar setini paylaşır). Varsayılan değerlerde sonuç yerleşik paletle birebir aynıdır. Kare döngüsü suyu palete yumuşatır.
const waterNightRatio=Object.fromEntries(['deep','ocean','shallows','foam'].map(k=>[k,new THREE.Color(colorDusk[k].r/colorDay[k].r,colorDusk[k].g/colorDay[k].g,colorDusk[k].b/colorDay[k].b)]));
function setWaterColour(k,value){colorDay[k].set(value);colorDusk[k].copy(colorDay[k]).multiply(waterNightRatio[k]);}
if(dusk){scene.background.copy(colorDusk.sky);scene.fog.color.copy(colorDusk.fog);sun.color.copy(colorDusk.sun);hemisphere.color.copy(colorDusk.hemi);hemisphere.groundColor.copy(colorDusk.ground);ambient.color.copy(colorDusk.hemi);}
function updateLightPosition(v){const a=(v.azimuth+(dusk?135:0))*Math.PI/180,e=(dusk?Math.min(76,v.elevation+12):v.elevation)*Math.PI/180;sunDir.set(Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e));shadowFit.r=0;fitShadow();}
// Gölge kamerası görünen alana sığdırılır: güneş, kameranın baktığı noktanın üstünde aynı yönde durur ve gölge frustumu
// görünen zemin + pay kadar geniştir; yakınlaştıkça gölgeler keskinleşir. Kamera iç bölgeden çıkınca ya da yakınlık
// belirgin değişince yeniden sığdırılır (her karede değil), merkez gölge texel'ine oturtulur (titreme olmaz).
const sunDir=new THREE.Vector3(-.45,.78,.44).normalize(),shadowFit={x:0,z:0,r:0},viewDir=new THREE.Vector3();
function fitShadow(){
  const halfW=(camera.right-camera.left)/camera.zoom/2,halfH=(camera.top-camera.bottom)/camera.zoom/2;
  camera.getWorldDirection(viewDir);const need=Math.min(70,Math.hypot(halfW,halfH/Math.max(.35,Math.abs(viewDir.y)))*1.12+4);
  const t=controls.target,inner=shadowFit.r-need*graphics.reach/100;
  if(shadowFit.r&&inner>=0&&Math.hypot(t.x-shadowFit.x,t.z-shadowFit.z)<=inner&&need*graphics.reach/100>shadowFit.r*.62)return;
  const r=Math.min(72,need*1.3)*graphics.reach/100,texel=2*r/sun.shadow.mapSize.x,x=Math.round(t.x/texel)*texel,z=Math.round(t.z/texel)*texel;
  Object.assign(shadowFit,{x,z,r});const c=sun.shadow.camera;c.left=c.bottom=-r;c.right=c.top=r;c.near=.5;c.far=240;c.updateProjectionMatrix();
  sun.target.position.set(x,0,z);sun.position.set(x,0,z).addScaledVector(sunDir,110);sun.target.updateMatrixWorld();sun.shadow.needsUpdate=true;
}

function disposeWorld(group){
  if(!group)return;
  const seen=releaseWorld(group,scene);
  moonSheen.splice(0,moonSheen.length,...moonSheen.filter(m=>!seen.has(m.mat)));

}

// Dünyayı (arazi, su, yollar, doğa, evler, tarihi yerler, trafik) baştan kurar; eskisini çizimden sonra atar.
function buildWorld(dem,geo,draft=false){
  const buildStart=performance.now();
  clearTimeout(shoreTimer);  // a rebuild still waiting for a shore setting: this build already takes it
  worldDem=dem;worldGeo=geo.radiusMeters===settings.values.shoreRadius?geo:geo.withShoreRadius(settings.values.shoreRadius);geo=worldGeo;
  const newField=makeField(dem,geo,draft?300:mobile?380:680),group=new THREE.Group();  // draft: the studio's throwaway preview, coarser
  const shore=makeShoreTexture(geo),terrain=addTerrain(group,newField,shore);const water=addWater(group,newField,shore,geo.flowCanvas);addRoads(group,newField,local.roads);
  houseLayer.setField(newField);const houses=houseLayer.footprints(),lamps=addStreetLights(group,newField,local.roads,houses),signals=addTrafficSignals(group,newField),parked=addParkedCars(group,newField,local.roads,houses),reservations=[...signals.reservations,...parked.reservations,...addVillageDetails(group,newField,local,houses),...houseLayer.treeSpots(),...lamps.reservations,...addFences(group,newField),...addCoastalPines(group,newField,local.roadMask,houses)],nature=addNature(group,newField,local,houses,mobile,reservations,graphics.batching==="On");
  landmarks=addLandmarks(group,newField,houses,settings.values);grassMesh=nature.grassMesh;windowLights=[];
  const previous=world;world=group;field=newField;waterMaterial=water;terrainMesh=terrain;particleSystem=addParticles(group,newField);layers.vehicles=new THREE.Group();group.add(layers.vehicles);traffic=addTraffic(layers.vehicles,newField,local.roads,{police:!bareMap});streetLights=lamps;trafficSignals=signals;traffic.setFade(landmarks?landmarks.fade:null);waterActivity=addWaterActivity(group,newField,graphics.instancing==="On");yachts=addYachts(group,newField,water.uniforms);
  // Nothing behind the cloud boundary participates in the playable world's draw.
  for(const part of [group,houseLayer.group])part.traverse(o=>{for(const mat of o.material?(Array.isArray(o.material)?o.material:[o.material]):[]){if(mat.isMeshStandardMaterial&&mat.roughness>=.8&&!moonSheen.some(m=>m.mat===mat))moonSheen.push({mat,base:mat.roughness});if(mat.userData.nightWindows&&!windowLights.includes(mat))windowLights.push(mat);if(mat.blending===THREE.AdditiveBlending)installDiscCut(mat);if(!mat.isShaderMaterial&&!mat.userData.noClip){mat.clippingPlanes=cloudBounds;mat.clipShadows=true;installEdgeFade(mat,edgeFadeUniforms);mat.needsUpdate=true;if(o.isMesh&&!mat.transparent){o.castShadow=o!==grassMesh;o.receiveShadow=true;}}}});
  // Hareketli bulut gölgeleri: zemin ve tüm nesnelerin standart materyallerine (clouds.js).
  for(const part of [group,houseLayer.group])part.traverse(o=>{for(const mat of o.material?(Array.isArray(o.material)?o.material:[o.material]):[]){installCloudShadows(mat);installLampLight(mat);}});
  updateCloudRays = addCloudRays(group, newField, WIDTH, DEPTH, sunDir, renderer, terrain.material);
  waterPipeline?.dispose();
  chunks?.dispose();
  chunks=new ChunkManager(group,embedded||benchmark?houseLayer.group:null,Math.max(1,Number(params.get('cell'))||8));
  scene.add(world);disposeWorld(previous);sun.shadow.needsUpdate=true;renderer.shadowMap.needsUpdate=true;
  layers.water=group.children.find(o=>o.material===water);
  waterPipeline=new WaterPipeline(renderer,layers.water,SWELL_GLSL,{cache:!excluded.has('cache'),scale:audit&&params.has('waterScale')?THREE.MathUtils.clamp(Number(params.get('waterScale')),.5,1):0});
  settings.applyAll();
  if(managed)applyGraphics();
  buildIntro?.prepare({world:group,houses:houseLayer.group,terrain});
  setLabelHeights();
  if(audit){
    if(excluded.has('swell'))water.defines.FAST_SWELL=1;
    if(excluded.has('water'))group.children.find(o=>o.material===water).visible=false;
    if(excluded.has('terrain'))terrain.visible=false;
    if(excluded.has('houses'))houseLayer.group.visible=false;
    if(excluded.has('shadows'))sun.castShadow=renderer.shadowMap.enabled=false;
    if(excluded.has('half'))resizeRendering(settings.values.scale*.5);
    if(excluded.has('nature')){spatial.showForests=false;spatial.showGrass=false;spatial.bushes=spatial.reeds=0;}
  }
  profiler.built(performance.now()-buildStart);
  return {houses:houses.length,trees:nature.trees,reeds:nature.reeds,bushes:nature.bushes};
}

function addParticles(group,field){
  const capacity=1800,rand=randomSeed(3432),positions=new Float32Array(capacity*3),seeds=new Float32Array(capacity);let i=0;
  for(let attempt=0;i<capacity&&attempt<capacity*20;attempt++){const x=(rand()-.5)*WIDTH*.91,z=(rand()-.5)*DEPTH*.91;if(z< -DEPTH/2+7||field.isWater(x,z))continue;positions.set([x,Math.max(.1,field.height(x,z))+.65+rand()*1.6,z],i*3);seeds[i++]=rand();}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('seed',new THREE.BufferAttribute(seeds,1));
  const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{time:{value:0},size:{value:1},pixelRatio:{value:1},zoom:{value:1},tint:{value:new THREE.Color('#fff0b6')}},vertexShader:`attribute float seed;uniform float time,size,pixelRatio,zoom;varying float opacity;void main(){vec3 p=position;float phase=seed*62.83;p.x+=sin(time*.24+phase)*.18;p.z+=cos(time*.19+phase)*.14;p.y+=sin(time*.33+phase)*.12;opacity=.14+.21*(.5+.5*sin(time*.65+phase));gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);gl_PointSize=clamp((1.2+seed*1.8)*pixelRatio*size*sqrt(zoom),1.,14.);}`,fragmentShader:`uniform vec3 tint;varying float opacity;void main(){float d=length(gl_PointCoord-.5);float a=(1.-smoothstep(.05,.5,d))*opacity;if(a<.006)discard;gl_FragColor=vec4(tint,a);}`});
  const points=new THREE.Points(geometry,material);group.add(points);return {points,capacity:i};
}

const drawSize=new THREE.Vector2();
// The website's backdrop map (?bare=1) sits dimmed behind text: it renders at most 1.25 device pixels per CSS pixel so the page keeps 60 fps.
// Pixels drawn per screen pixel at 100% render scale: 1.5 (2 on phones) instead of the screen's full 2–3; the edges are anti-aliased anyway.
const SHARPNESS=mobile?2:1.5;
// Optimisations (2026-12-21): phones never draw more than 2 device pixels per CSS pixel; at 2 or more the edges are
// already fine, so MSAA drops to 2 samples; and when nobody has touched the map for 2.5 s it draws at most 30 fps
// (water, traffic and boats keep moving, a little less often) — back to full rate at the first touch, wheel or pan.
// (Not on the controls' change event: it fires every frame.)
let aaChoice='',lastInput=0,idleNext=0;
const aaSamples=v=>v&&v.startsWith('msaa')?Math.min(maxSamples,Number(v.slice(4)),renderer.getPixelRatio()>=2?2:8):0;
const noteInput=()=>{lastInput=performance.now();};
addEventListener('pointerdown',noteInput,{passive:true});addEventListener('pointermove',e=>{if(e.buttons)noteInput();},{passive:true});addEventListener('wheel',noteInput,{passive:true});addEventListener('message',noteInput);
function renderRatio(scale){if(managed)return Math.min(devicePixelRatio||1,graphics.ratio,bareMap?1.25:mobile?2:3)*scale/100*adaptive.factor;return Math.min(Math.min(devicePixelRatio||1,SHARPNESS)*(scale/100),mobile?2.4:3,bareMap?1.25:Infinity);}
function resizeRendering(scale){const ratio=renderRatio(scale);if(ratio===renderer.getPixelRatio()&&renderer.domElement.width===Math.floor(innerWidth*ratio)&&renderer.domElement.height===Math.floor(innerHeight*ratio))return;renderer.setPixelRatio(ratio);renderer.setSize(innerWidth,innerHeight);composer.setPixelRatio(ratio);composer.setSize(innerWidth,innerHeight);if(aaChoice)setSamples(aaSamples(aaChoice));renderer.getDrawingBufferSize(drawSize);fxaa.material.uniforms.resolution.value.set(1/Math.max(1,drawSize.x),1/Math.max(1,drawSize.y));}
function refreshShadow(){sun.shadow.map?.dispose();sun.shadow.map=null;sun.shadow.mapPass?.dispose();sun.shadow.mapPass=null;sun.shadow.needsUpdate=true;renderer.shadowMap.needsUpdate=true;world?.traverse(o=>{if(o.material)o.material.needsUpdate=true;});}
function setSamples(samples){for(const rt of [composer.renderTarget1,composer.renderTarget2])if(rt.samples!==samples){rt.samples=samples;rt.dispose();}}
// Render panelindeki tek bir ayarı sahneye uygular (ışık, gölge, su shader'ı, kıyı, trafik...).
const multipliers={cars:'traffic',boats:'river',kiters:'riders',particles:'dust',grassDensity:'grass'};
function applyGraphics(previous){
  const q=graphics;
  waterPipeline.reset();
  profileState.preset=q.preset;
  profiler.enable(q.overlay==='On'&&!params.has('backdrop'));
  Object.assign(spatial,{trees:q.trees,reeds:q.reeds,bushes:q.bushes,lod:q.lod,distance:q.distance,
    showForests:q.showForests==='On',showGrass:q.showGrass==='On',visualize:q.visualize==='On',
    chunks:q.chunks==='On'&&!excluded.has('chunks'),culling:q.culling==='On'});
  chunks.dirty=true;
  terrainMesh.visible=q.showTerrain==='On';
  layers.water.visible=q.showWater==='On';
  spatial.showBuildings=q.showBuildings==='On';
  layers.vehicles.visible=q.showVehicles==='On';
  for(const o of world.children)if(o.name==='Parked cars')o.visible=layers.vehicles.visible;
  waterActivity.boatLayer.visible=q.showBoats==='On';
  waterActivity.kiteLayer.visible=q.showKitesurfers==='On';
  yachts.setVisible(waterActivity.boatLayer.visible);
  if(!previous||previous.reach!==q.reach)shadowFit.r=0;
  if(previous){
    const keys=['aa','scale','filter','shadow',...Object.keys(multipliers),'foam','sunReflection','specularReflection'];
    for(const k of keys){
      if((k==='filter'||k==='shadow')&&previous[k]===q[k]&&previous.showShadows===q.showShadows)continue;
      applyRenderSetting(k,settings.values[k],settings.values);
    }
  }
  applyMaterials(q,terrainMesh,layers.water,world,houseLayer.group);
  sun.shadow.needsUpdate=true;wake();
}
if(embedded)window.addEventListener('storage',e=>{
  if(e.key!==graphicsKey)return;
  clearTimeout(qualityTimer);
  qualityTimer=setTimeout(()=>{
    const previous=graphics;
    graphics=readGraphics(maxSamples,smallDevice);
    adaptive.reset();profiler.reset();nextFrame=0;
    if(!world)return;
    if(previous.instancing!==graphics.instancing||previous.batching!==graphics.batching)buildWorld(worldDem,worldGeo);
    else applyGraphics(previous);
  },120);
});
function applyRenderSetting(key,value,v){lightFrames=0;
  if(managed){
    if(['aa','filter','shadow','scale'].includes(key))value=graphics[key];
    if(key==='shadow'&&graphics.showShadows==='Off')value='off';
    if(key==='foam'&&graphics.shore==='Off'||key==='specularReflection'&&graphics.specular==='Off')value=0;
    if(multipliers[key])value=Math.round(value*graphics[multipliers[key]]/100);
  }
  wake();
  if(/^(tombs|castle)(East|North|Rotate|Scale)$/.test(key)&&landmarks){landmarks.update(v);labelsDirty=true;sun.shadow.needsUpdate=true;renderer.shadowMap.needsUpdate=true;}
  if(key==='particles'&&particleSystem){particleSystem.points.geometry.setDrawRange(0,Math.round(particleSystem.capacity*value/100));particleSystem.points.visible=value>0;}
  if(key==='particleSize'&&particleSystem)particleSystem.points.material.uniforms.size.value=value;
  if(key==='clouds')for(const c of clouds)c.sprite.visible=c.phase/(Math.PI*2)<value/100;
  if(key==='fog'){document.querySelector('.edge-fog').style.opacity=value/100;scene.fog.near=115+(75-value)*.65;scene.fog.far=value===0?100000:scene.fog.near+75*75/value;}
  if(key==='edgeFade'){edgeFadeUniforms.width.value=value;if(waterMaterial)waterMaterial.uniforms.edgeWidth.value=value;}
  if(key==='azimuth'||key==='elevation')updateLightPosition(v);
  // Güneş rengi gündüz paletine, ay ışığı rengi gece paletine ve kuzeyden gelen soğuk ay dolgusuna gider; geçiş çerçeve döngüsünde yumuşakça olur.
  if(key==='sunColor')colorDay.sun.set(value);
  if(key==='moonColor'){colorDusk.sun.set(value);moonLight.color.set(value);}
  if(key==='shading'&&terrainMesh){const apply=mesh=>{if(!mesh.material)return;mesh.material.flatShading=value==='flat';mesh.material.wireframe=value==='wire';mesh.material.needsUpdate=true;};apply(terrainMesh);}
  if(key==='shadow'){renderer.shadowMap.enabled=value!=='off';sun.castShadow=value!=='off';if(value!=='off')sun.shadow.mapSize.setScalar(Number(value));refreshShadow();}
  if(key==='filter'){renderer.shadowMap.type=value==='hard'?THREE.BasicShadowMap:value==='pcf'?THREE.PCFShadowMap:THREE.PCFSoftShadowMap;refreshShadow();}
  if(key==='aa'){aaChoice=value;fxaa.enabled=value==='fxaa';setSamples(aaSamples(value));}
  if(key==='scale')resizeRendering(value);
  if(key==='waves'&&waterMaterial)waterMaterial.uniforms.waveStrength.value=value/100;
  if(key==='foam')shoreUniforms.foamStrength.value=value/100;
  // Water shader settings (Render › Water shader, Shore & underwater land). 1 world unit = 100 m.
  {const u=waterMaterial?.uniforms,colour={waterDeep:'deep',waterOcean:'ocean',waterShallows:'shallows'},pct=['rippleStrength','rippleScale','flowSpeed','glintStrength','waterContrast'];
   if(colour[key])setWaterColour(colour[key],value);
   if(key==='flowSpeed')shoreUniforms.flowSpeed.value=value/100;
   if(u&&pct.includes(key)&&key!=='flowSpeed')u[key].value=value/100;
   if(u&&key==='glintSharpness')u.glintSharpness.value=value;
   if(u&&key==='shoreClear')u.shoreClear.value=value/100;
   if(u&&key==='clearWidth')u.clearWidth.value=value/100;
   if(key==='waterFoam')setWaterColour('foam',value);
   if(key==='windSway'||key==='windGust')setWindSetting(key,value);
   if(key==='cloudShadow')cloudUniforms.uCloudOpacity.value=value/100;
   if(key==='cloudSpeed')cloudUniforms.uCloudSpeed.value=value/100*.12;
   if(key==='cloudSize')cloudUniforms.uCloudScale.value=value/100;  // metres → world units
   if(key==='cloudCover')cloudUniforms.uCloudCover.value=value/100;
   if(key==='cloudDirection'){const a=value*Math.PI/180;cloudUniforms.uCloudDir.value.set(Math.sin(a),-Math.cos(a));}  // compass: 0 = towards north
   if(key==='shoreFeather')shoreUniforms.feather.value=value/100;
   if(key==='foamReach')shoreUniforms.foamReach.value=value/100;
   if(key==='underwaterDepth')shoreUniforms.underwaterDepth.value=value/100*.55;  // the bed drops ~.55 per unit out
   if(key==='underwaterShallow')shoreUniforms.underwaterShallow.value.set(value);
   if(key==='underwaterDeep')shoreUniforms.underwaterDeep.value.set(value);
   if(key==='shoreBank'){const bank=Math.max(0,value*.0155*.88);if(shoreBankNow!==null&&Math.abs(bank-shoreBankNow)>1e-6){clearTimeout(shoreTimer);shoreTimer=setTimeout(()=>{if(worldDem&&worldGeo)buildWorld(worldDem,worldGeo);},400);}setShoreBank(bank);shoreBankNow=bank;}}
  if(waterMaterial&&['reflection','skyReflection','specularReflection','moonReflection','moonReflectionWidth','waterSparkle'].includes(key))waterMaterial.uniforms[key].value=value/100;
  if(waterMaterial&&key.startsWith('sunReflection')){
    const u=waterMaterial.uniforms;
    u.sunReflection.value=graphics.sunGlint==='On'?v.sunReflection/100:0;
    u.sunReflectionColor.value.set(v.sunReflectionColor);
    u.sunReflectionCenter.value.set(moonCenter[0]+v.sunReflectionEast/100,moonCenter[1]-v.sunReflectionNorth/100);
    u.sunReflectionSize.value=v.sunReflectionSize/100;
    u.sunReflectionAngle.value=THREE.MathUtils.degToRad(v.sunReflectionAngle);
  }
  if(key==='cars'&&traffic)traffic.setCount(value);
  if(key==='carSpeed'&&traffic)traffic.setSpeed(value);
  if(key==='lampsShown'&&streetLights)streetLights.setCount(value);
  if(key==='lampIntensity'&&streetLights)streetLights.setIntensity(value);
  if(key==='kiters'&&waterActivity)waterActivity.setKites(value);
  if(key==='boats'&&waterActivity)waterActivity.setBoats(value);
  if(key==='grassDensity'){if(terrainMesh?.material.userData.grassDensity)terrainMesh.material.userData.grassDensity.value=value/100;if(grassMesh){grassMesh.count=Math.round(grassMesh.userData.capacity*value/200);grassMesh.visible=value>0;spatial.grassLimit=grassMesh.count;if(chunks)chunks.dirty=true;}}
  if(key==='shoreRadius'&&worldGeo&&value!==worldGeo.radiusMeters){clearTimeout(shoreTimer);shoreTimer=setTimeout(()=>{if(worldDem&&worldGeo&&settings.values.shoreRadius!==worldGeo.radiusMeters)buildWorld(worldDem,worldGeo);},400);}
}
const settings=createRenderSettings({mobile,maxSamples,onChange:applyRenderSetting,presetDefaults:applicationPreset.render,
  // Save defaults stores the panel into the current mode's preset (night = render, day = dayRender) and keeps the other.
  onSavePreset:render=>{const {savedAt,version,...preset}=applicationPreset;Object.assign(preset,{[dusk?'render':rainy?'rainRender':'dayRender']:render,view:structuredClone(lockedView),mode:dusk?'night':'day'});/* the rainy day saves its own preset (was: over the day one) */Object.assign(applicationPreset,preset);return saveApplicationPreset(preset);}});settings.applyAll();

function makeLabel(text,lon,lat,cls='',subtitle=''){
  const [x,z]=toWorld(lon,lat),el=document.createElement('div');el.className=`world-label ${cls}`;el.textContent=text;
  if(subtitle){const s=document.createElement('small');s.textContent=subtitle;el.appendChild(s);}
  labelRoot.appendChild(el);const label={el,x,z,y:0,water:cls.includes('water-label')};placeLabels.push(label);return label;
}
if(!bareMap)makeLabel('Akyaka',28.3185,37.0607);  // the website's map (?bare=1) leaves out the town names
if(!bareMap)makeLabel('İnişdibi',28.3454,37.0588,'local-label town-clearance');
// In the app Ağaçlı Yol is a tourist-place pin too (landmarks.js); its road label shows only in the studio.
if(!embedded)makeLabel('Ağaçlı Yol',28.3548,37.0405,'local-label road-label');
makeLabel('Gökova Körfezi',28.312,37.037,'water-label');
if(!bareMap)makeLabel('Akçapınar',28.3525,37.0308,'town-clearance');
if(!bareMap)makeLabel('Gökçe Sahili',28.3301367,37.0323177,'local-label');
// In the app Kadın Azmağı is a tourist-place pin (landmarks.js), so its plain map label shows only in the studio.
if(!embedded)makeLabel('Kadın Azmağı',28.3348,37.0567,'local-label');  // just north of the river
makeLabel('Gökova',28.372,37.055,'local-label');
const moonCenter=toWorld(28.309,37.037); // Broad reflection centred over the bay, not tied to the camera.
function setLabelHeights(){labelsDirty=true;if(!field)return;for(const label of [...placeLabels,...venuePins]){label.y=label.water?.04:Math.max(.1,field.height(label.x,label.z))+(label.venue?.75:.6);}}
function addVenuePins(venues=local?.venues||[]){
  const popup=$('venue-popup');
  for(const old of venuePins){old.el.remove();old.heat?.remove();}venuePins=[];
  for(const v of venues){if(!v.location||!Number.isFinite(v.location.lon)||!Number.isFinite(v.location.lat))continue;const [x,z]=toWorld(v.location.lon,v.location.lat),el=document.createElement('button');el.hidden=true;
    if(embedded&&!v.isYou){venuePins.push({el,heat:null,x,z,y:0,venue:v,water:false});continue;}
    el.type='button';el.className=embedded?`venue-pin venue-pin-live${v.isYou?' venue-pin-you':''}${v.closed?' venue-pin-closed':''}`:'venue-pin';el.title=v.name;el.setAttribute('aria-label',`${v.name}${embedded&&v.count!=null?` · ${v.count} kişi`:''}`);
    if(v.logo){const image=document.createElement('img');image.src=v.logo;image.alt='';el.appendChild(image);}else el.textContent=v.name.slice(0,1);
    let heat=null;if(embedded&&!v.isYou){el.style.setProperty('--venue-color',v.color||'#747b80');const count=document.createElement('span');count.className='venue-pin-count';count.textContent=v.closed?'🔒':v.count==null?'—':String(v.count);el.appendChild(count);const name=document.createElement('span');name.className='venue-pin-name';name.textContent=v.name;el.appendChild(name);if(!v.closed&&v.count!=null){heat=document.createElement('div');heat.className='venue-heat';heat.style.setProperty('--heat-color',v.color||'#747b80');heat.hidden=true;labelRoot.appendChild(heat);}}
    el.addEventListener('click',()=>{if(embedded){if(!v.isYou)notifyParent('open',{id:v.id});return;}popup.replaceChildren();const title=document.createElement('b'),subtitle=document.createElement('small');title.textContent=v.name;subtitle.textContent=v.type||'Akyaka';popup.append(title,subtitle);popup.hidden=false;setTimeout(()=>popup.hidden=true,2800);});
    labelRoot.appendChild(el);venuePins.push({el,heat,x,z,y:0,venue:v,water:false});
  }setLabelHeights();
  // App: the first time the venues arrive, the starting view is centred on them (as the 2D map is).
  const real=venuePins.filter(p=>!p.venue.isYou);
  if(embedded&&!centredOnVenues&&real.length)centreOn(APP_START.lat,APP_START.lon,APP_MIN_PPM);
}
// The view centred on a spot at the app's start scale (the map's start view, or a venue page's backdrop).
function centreOn(lat,lon,want=APP_START.ppm){centredOnVenues=true;{const [cx,cz]=toWorld(lon,lat),o=new THREE.Vector3(...lockedView.position).sub(new THREE.Vector3(...lockedView.target));
    lockedView.target=[cx,lockedView.target[1],cz];lockedView.position=[cx+o.x,lockedView.target[1]+o.y,cz+o.z];resetView();
    // zoom so a metre is `want` pixels across, the same detail on every screen (narrow phones show less of the bay);
    // the app's map opens fully zoomed out (APP_MIN_PPM), a venue page's backdrop at the start scale
    camera.updateMatrixWorld();const [x1,z1]=toWorld(lon+.01,lat),a=new THREE.Vector3(cx,0,cz).project(camera),b=new THREE.Vector3(x1,0,z1).project(camera),ppm=Math.abs(a.x-b.x)*.5*innerWidth/(1113.2*Math.cos(lat*Math.PI/180));
    if(ppm>0){camera.zoom=Math.min(controls.maxZoom,Math.max(controls.minZoom,camera.zoom*want/ppm));targetZoom=camera.zoom;camera.updateProjectionMatrix();}
    setZoomLimits();}
}
// The app opens here: centre of the view and its scale (pixels per metre), set from the chosen start view.
// (the chosen start view, measured on a 953px-wide screen: 0.248 px per metre, about 3.8 km across there)
const APP_START={lat:37.0408,lon:28.3411,ppm:.248};
// The furthest you can zoom out (chosen on a phone: 0.1535 px per metre, about 1.6× further out than the start view).
const APP_MIN_PPM=.1535;
// The closest you can zoom in (chosen on a phone: 1.613 px per metre, about 6.5× closer than the start view).
const APP_MAX_PPM=1.613;
var appMinZoom=0,ppmPerZoomNow=0;
// Pixels per metre at zoom 1 for the current screen (the scale grows with the camera zoom; the screen's size and
// shape change it, so it is measured again after every resize).
function ppmPerZoom(){camera.updateMatrixWorld();const lat=APP_START.lat,[x0,z0]=toWorld(APP_START.lon,lat),[x1,z1]=toWorld(APP_START.lon+.01,lat),a=new THREE.Vector3(x0,0,z0).project(camera),b=new THREE.Vector3(x1,0,z1).project(camera);return Math.abs(a.x-b.x)*.5*innerWidth/(1113.2*Math.cos(lat*Math.PI/180))/camera.zoom;}
// Zoom limits in pixels per metre, the same on every screen: out to APP_MIN_PPM, in to APP_MAX_PPM.
function setZoomLimits(){ppmPerZoomNow=ppmPerZoom();if(!(ppmPerZoomNow>0))return;appMinZoom=APP_MIN_PPM/ppmPerZoomNow;controls.minZoom=appMinZoom;controls.maxZoom=APP_MAX_PPM/ppmPerZoomNow;clampCamera();}
let centredOnVenues=false;
// Camera-derived DOM and parent messages are meaningful only when the camera
// or venue data changes. Animation of water/traffic does not move these labels.
let labelsDirty=true,lastLabelPose=null;
function cameraLabelsChanged(now){
  const p=camera.position,q=camera.quaternion,pose=[p.x,p.y,p.z,q.x,q.y,q.z,q.w,camera.zoom,innerWidth,innerHeight];
  const moved=!lastLabelPose||pose.some((v,i)=>Math.abs(v-lastLabelPose[i])>(i<3?.001:i<7?1e-6:i===7?.0001:0));
  if(!labelsDirty&&!moved)return false;
  lastLabelPose=pose;labelsDirty=false;return true;
}
function updateLabels(){
  for(const label of placeLabels){const {el,x,y,z}=label;projectVec.set(x,y,z).project(camera);const visible=projectVec.z>-1&&projectVec.z<1&&Math.abs(projectVec.x)<1.08&&Math.abs(projectVec.y)<1.08;el.style.visibility=visible?'visible':'hidden';if(visible){el.style.left=`${(projectVec.x*.5+.5)*innerWidth}px`;el.style.top=`${(-projectVec.y*.5+.5)*innerHeight}px`;el.style.opacity=label.el.classList.contains('local-label')&&camera.zoom<1.25?.7:1;}}
  const packed=[];
  for(const label of venuePins){const {el,heat,x,y,z,venue}=label;if(!showVenues){el.hidden=true;if(heat)heat.hidden=true;continue;}projectVec.set(x,y,z).project(camera);
    // Embedded venue pins are rendered exclusively by the parent overlay; do
    // not pack, resize or write hidden DOM/heat styles for them every frame.
    if(embedded&&!venue.isYou){if(projectVec.z>-1&&projectVec.z<1)reported.push({id:venue.id,x:Math.round((projectVec.x*.5+.5)*innerWidth*10)/10,y:Math.round((-projectVec.y*.5+.5)*innerHeight*10)/10});continue;}
    const visible=projectVec.z>-1&&projectVec.z<1&&Math.abs(projectVec.x)<1.04&&Math.abs(projectVec.y)<1.04;el.hidden=!visible;if(heat)heat.hidden=!visible;if(visible){const sx=(projectVec.x*.5+.5)*innerWidth,sy=(-projectVec.y*.5+.5)*innerHeight;let px=sx,py=sy;
      if(embedded){const gap=mobile?42:50;const clear=(a,b)=>packed.every(p=>Math.hypot(p[0]-a,p[1]-b)>gap);if(!clear(px,py)){let found=false;for(let ring=1;ring<=4&&!found;ring++){for(let i=0;i<ring*6;i++){const a=i/(ring*6)*Math.PI*2,qx=sx+Math.cos(a)*gap*ring,qy=sy+Math.sin(a)*gap*ring;if(clear(qx,qy)){px=qx;py=qy;found=true;break;}}}}packed.push([px,py]);if(heat){const size=Math.max(66,Math.min(180,66+Math.min(venue.count||0,100)*.74+camera.zoom*7));heat.style.left=`${sx}px`;heat.style.top=`${sy}px`;heat.style.width=heat.style.height=`${size}px`;heat.style.opacity=String(Math.min(.8,.28+(venue.count||0)*.005));}}
      el.style.left=`${px}px`;el.style.top=`${py}px`;
    }
  }
  if(embedded)reportView();
}
// Screen spots of the venues and how many pixels a metre is, posted to the app whenever they change.
let lastReport='';const reported=[];
// The app's heat clouds, drawn over this frame (heat.js): each on its venue's ground spot as the camera sees it now.
let heatLayer=null;const heatPins=new Map();
function drawHeat(){
  heatPins.clear();for(const p of venuePins)heatPins.set(p.venue.id,p);
  const ref=venuePins.find(p=>!p.venue.isYou);if(!ref)return;
  const at=(lon,lat,y)=>{const [x,z]=toWorld(lon,lat);projectVec.set(x,y,z).project(camera);return projectVec.z>-1&&projectVec.z<1?[(projectVec.x*.5+.5)*innerWidth,(-projectVec.y*.5+.5)*innerHeight]:null;};
  const {lon,lat}=ref.venue.location,s0=at(lon,lat,ref.y),s1=at(lon+.01,lat,ref.y);if(!s0||!s1)return;
  const ppm=Math.hypot(s1[0]-s0[0],s1[1]-s0[1])/(1113.2*Math.cos(lat*Math.PI/180));
  heatLayer.render(innerWidth,innerHeight,b=>{const p=heatPins.get(b.id);return at(b.lon,b.lat,p?p.y:ref.y);},ppm);
}
function reportView(){const c=venuePins.find(p=>!p.venue.isYou);if(!c)return;const {lon,lat}=c.venue.location,at=(o,a)=>{const [x,z]=toWorld(lon+o,lat+a),q=new THREE.Vector3(x,c.y,z).project(camera);return [(q.x*.5+.5)*innerWidth,(-q.y*.5+.5)*innerHeight];};
  // ground → screen as an affine map of lon/lat around the first venue, and pixels per metre east-west
  const s0=at(0,0),s1=at(.01,0),s2=at(0,.01),affine={lon0:lon,lat0:lat,ax:[s0[0],(s1[0]-s0[0])/.01,(s2[0]-s0[0])/.01],ay:[s0[1],(s1[1]-s0[1])/.01,(s2[1]-s0[1])/.01]};
  const ppm=Math.hypot(s1[0]-s0[0],s1[1]-s0[1])/(1113.2*Math.cos(lat*Math.PI/180));
  const pts=showVenues?reported.splice(0):(reported.length=0,[]);
  // Historic landmarks get their own hexagon pins in the app, just above each model.
  // Screen rectangle around a landmark model (its projected outline), sent with the pin.
  const hullBox=h=>{let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const[x,y,z]of h){const q=projectVec.set(x,y,z).project(camera),sx=(q.x*.5+.5)*innerWidth,sy=(-q.y*.5+.5)*innerHeight;x0=Math.min(x0,sx);y0=Math.min(y0,sy);x1=Math.max(x1,sx);y1=Math.max(y1,sy);}return[x0,y0,x1,y1].map(v=>Math.round(v));};
  const places=showVenues&&landmarks?landmarks.pins().flatMap(p=>{const q=projectVec.set(p.x,p.y,p.z).project(camera);return q.z>-1&&q.z<1&&Math.abs(q.x)<1.2&&Math.abs(q.y)<1.2?[{id:p.id,key:p.key,name:p.name,x:Math.round((q.x*.5+.5)*innerWidth*10)/10,y:Math.round((-q.y*.5+.5)*innerHeight*10)/10,box:p.hull?hullBox(p.hull):undefined}]:[];}):[];
  const townBoxes = [];
  for (const {el} of placeLabels) {
    if (!el.classList.contains('town-clearance') || el.style.visibility !== 'visible') continue;
    const {left, top, right, bottom} = el.getBoundingClientRect();
    townBoxes.push([left - 6, top - 6, right + 6, bottom + 6]);
  }
  const msg=JSON.stringify([pts,places,townBoxes,affine.ax,affine.ay]);if(msg!==lastReport){lastReport=msg;notifyParent('view',{pts,places,townBoxes,ppm,affine,w:innerWidth,h:innerHeight});}}

if(embedded)window.addEventListener('message',event=>{if(event.origin!==location.origin||event.source!==window.parent)return;if(event.data?.type==='venue-map:build'){buildIntro?.start();wake();return;}if(event.data?.type==='venue-map:fly'){flyTo(event.data);return;}if(event.data?.type==='venue-map:heat'){(heatLayer||=createHeatLayer(renderer)).set(event.data);wake();return;}if(event.data?.type==='venue-map:zoom'){$(event.data.dir>0?'zoom-in':'zoom-out').click();return;}if(event.data?.type!=='venue-map:state')return;lastReport='';if(event.data.light)useMapLight(event.data.light);else if(event.data.theme)useAppTheme(event.data.theme);if(event.data.center&&!centredOnVenues&&Number.isFinite(event.data.center.lat))centreOn(event.data.center.lat,event.data.center.lon);if(Number.isFinite(event.data.tilt))setAppTilt(event.data.tilt);if(embeddedActive!==(event.data.active!==false)){profiler.reset();nextFrame=0;}
embeddedActive=event.data.active!==false;showVenues=event.data.showPins!==false;const incoming=Array.isArray(event.data.venues)?event.data.venues:[];pendingVenueData=event.data.you?[event.data.you,...incoming]:incoming;if(embeddedReady)addVenuePins(pendingVenueData);if(!showVenues)for(const v of venuePins){v.el.hidden=true;if(v.heat)v.heat.hidden=true;}});

function updateScale(){const worldWidth=(camera.right-camera.left)/camera.zoom,metersPerPixel=worldWidth*100/innerWidth;const desired=metersPerPixel*70;const steps=[50,100,200,500,1000,2000];let best=steps[0];for(const m of steps)if(Math.abs(m-desired)<Math.abs(best-desired))best=m;$('scale-text').textContent=best>=1000?`${best/1000} km`:`${best} m`;document.querySelector('.scale span').style.width=`${best/metersPerPixel}px`;}
function updateCompass(){const angle=controls.getAzimuthalAngle();$('compass').querySelector('svg').style.transform=`rotate(${angle*180/Math.PI}deg)`;}
function clampCamera(){if(!viewReference||fly||flySaved)return;if(embedded&&appMinZoom&&camera.zoom<appMinZoom){camera.zoom=appMinZoom;targetZoom=Math.max(targetZoom,appMinZoom);camera.updateProjectionMatrix();}const ref=viewReference;let view=groundFootprint(camera,ref.u,ref.v);const fit=embedded?1:Math.max(1,(view.u1-view.u0)/Math.max(.001,ref.u1-ref.u0),(view.v1-view.v0)/Math.max(.001,ref.v1-ref.v0));if(fit>1.00001){camera.zoom=Math.min(controls.maxZoom,camera.zoom*fit);targetZoom=Math.max(targetZoom,camera.zoom);camera.updateProjectionMatrix();view=groundFootprint(camera,ref.u,ref.v);}const shift=(lo,hi,a,b)=>hi-lo>b-a?(a+b-lo-hi)/2:Math.max(a-lo,Math.min(b-hi,0));// A view larger than the area the limits allow zooms in until it fits, so nothing past them ever shows.
  if(ref.limited){const fitIn=Math.max((view.u1-view.u0)/Math.max(.001,ref.u1-ref.u0),(view.v1-view.v0)/Math.max(.001,ref.v1-ref.v0));if(fitIn>1.00001){camera.zoom*=fitIn;targetZoom=Math.max(targetZoom,camera.zoom);camera.updateProjectionMatrix();view=groundFootprint(camera,ref.u,ref.v);}}
  const du=shift(view.u0,view.u1,ref.u0,ref.u1),dv=shift(view.v0,view.v1,ref.v0,ref.v1);if(Math.abs(du)+Math.abs(dv)>.00001){const dx=ref.u.x*du+ref.v.x*dv,dz=ref.u.z*du+ref.v.z*dv;camera.position.x+=dx;camera.position.z+=dz;controls.target.x+=dx;controls.target.z+=dz;}}

$('zoom-in').addEventListener('click',()=>{targetZoom=Math.min(controls.maxZoom,Math.max(targetZoom,camera.zoom)*1.36);});
$('zoom-out').addEventListener('click',()=>{targetZoom=Math.max(controls.minZoom,Math.min(targetZoom,camera.zoom)/1.36);});
$('reset').addEventListener('click',resetView);
$('lock-view').addEventListener('click',e=>{if(e.shiftKey){lockedView={...DEFAULT_VIEW};rebuildLock();resetView();}else lockCurrentView();});
$('places').addEventListener('click',()=>{showVenues=!showVenues;labelsDirty=true;$('places').setAttribute('aria-pressed',String(showVenues));$('venue-popup').hidden=true;});
// The cloudy, rainy day (2026-12-21): the day preset under a heavy grey sky — dim, flat light, thick moving cloud,
// mist, a rougher, duller sea, stronger wind. The studio can save its own (rainRender); until then it is derived.
// 2026-12-21: calmer — a quiet overcast day with a light drizzle, little wind, a smooth grey-green sea.
const RAIN_OVERRIDES={sun:2,sunColor:'#dde2e4',ambient:1.1,elevation:58,clouds:100,cloudCover:90,cloudShadow:60,cloudSpeed:220,fog:60,particles:0,waves:22,waveSpeed:120,foam:90,reflection:40,sunReflection:0,glintStrength:10,waterContrast:120,windGust:110,windSway:120,filmStrength:35,filmCool:200,filmWarm:0,waterDeep:'#36595e',waterOcean:'#467072',waterShallows:'#486a5a'};
function rainPreset(){const day=applicationPreset.dayRender;if(applicationPreset.rainRender)return applicationPreset.rainRender;return day&&{...day,...RAIN_OVERRIDES,exposure:(day.exposure||1)*.88};}
let rainy=false,rainMix=0,rain=null;
function setLightingMode(mode,persist=false){lightFrames=0;dusk=mode==='night';rainy=mode==='rain';document.body.classList.toggle('dusk',dusk);$('lighting').setAttribute('aria-pressed',String(dusk));$('lighting').querySelector('span').textContent=dusk?'Gece':rainy?'Yağmur':'Gündüz';updateLightPosition(settings.values);wake();if(persist)try{localStorage.setItem('akyaka:lighting-mode:v1',mode);}catch{}}
// In the studio the button also brings the app's own settings for that mode (night = render, day = dayRender); edits made
// to the other mode in this visit are kept, so going back and forth loses nothing.
const modeEdits={};
function presetValues(mode){const values=mode==='rain'?rainPreset():mode==='day'?applicationPreset.dayRender:applicationPreset.render;return values&&{filmStrength:100,filmCool:100,filmWarm:100,...values};}
function modeValues(mode){return modeEdits[mode]||presetValues(mode);}
const currentMode=()=>dusk?'night':rainy?'rain':'day';
$('lighting').addEventListener('click',()=>{modeEdits[currentMode()]={...settings.values};const mode={day:'rain',rain:'night',night:'day'}[currentMode()],values=modeValues(mode);setLightingMode(mode,true);settings.setDefaults(presetValues(mode));if(values)settings.setAll(values);});
if(!embedded){window.addEventListener('storage',e=>{if(e.key==='akyaka:lighting-mode:v1'&&['day','rain','night'].includes(e.newValue))setLightingMode(e.newValue);});
try{const mode=localStorage.getItem('akyaka:lighting-mode:v1');if(['day','rain','night'].includes(mode))setLightingMode(mode);}catch{}
  // The app writes its theme's settings to the same browser record: if what is there is the other mode's preset, untouched, take this mode's.
  const now=currentMode(),other=presetValues(dusk?'day':'night'),own=presetValues(now);settings.setDefaults(own);
  if(own&&other&&Object.keys(other).every(k=>!(k in settings.values)||settings.values[k]===other[k]))settings.setAll(own);}
// In the app the theme picks the lighting: light = day with the day preset, dark = night with the night preset.
let appMode=null;
// The app's Map tilt slider: the camera keeps its spot and distance and swings to that angle from straight down.
function setAppTilt(deg){const t=Math.max(.001,Math.min(89,deg))*Math.PI/180;  // up to the horizon (90° in the slider; 89° keeps the camera off the ground plane)
if(Math.abs(t-APP_TILT)<1e-4)return;APP_TILT=t;
  const swing=(pos,target)=>{const d=new THREE.Vector3(...pos).distanceTo(new THREE.Vector3(...target));return [target[0],target[1]+d*Math.cos(t),target[2]+d*Math.sin(t)];};
  lockedView.position=swing(lockedView.position,lockedView.target);
  const d=camera.position.distanceTo(controls.target);camera.position.set(controls.target.x,controls.target.y+d*Math.cos(t),controls.target.z+d*Math.sin(t));
  controls.minPolarAngle=controls.maxPolarAngle=t;const z=camera.zoom;configureCamera();camera.zoom=Math.max(controls.minZoom,z);targetZoom=camera.zoom;camera.updateProjectionMatrix();controls.update();clampCamera();}
// The app's Settings › Işık row can also pick the rainy day: it is kept in 'venue:map-weather' next to the light theme.
let appTheme=null;const appWeather=()=>{try{return localStorage.getItem('venue:map-weather')==='rain'?'rain':'clear';}catch{return 'clear';}};
if(embedded)window.addEventListener('storage',e=>{if(e.key==='venue:map-weather'&&appTheme)useAppTheme(appTheme);});
// 2026-12-21: the app sends the map's own light (day / rain / night: its time and weather, or Settings › Işık).
function useMapLight(mode){if(!['day','rain','night'].includes(mode)||mode===appMode)return;appMode=mode;setLightingMode(mode);const values=presetValues(mode);if(values)settings.setAll({filmStrength:100,filmCool:100,filmWarm:100,...values});}
function useAppTheme(theme){appTheme=theme;const mode=theme==='light'?(appWeather()==='rain'?'rain':'day'):'night';if(mode===appMode)return;appMode=mode;setLightingMode(mode);const values=presetValues(mode);if(values)settings.setAll({filmStrength:100,filmCool:100,filmWarm:100,...values});}
// The app's theme is known before its first message arrives: take that mode's settings now. Waiting built the whole world
// with the night shore first, then threw it away and built it again for the day one.
if(embedded)try{const root=window.parent!==window&&window.parent.document.documentElement;if(root?.dataset.mapLight)useMapLight(root.dataset.mapLight);else if(root?.dataset.theme)useAppTheme(root.dataset.theme);}catch{}
if(dusk){document.body.classList.add('dusk');$('lighting').setAttribute('aria-pressed','true');$('lighting').querySelector('span').textContent='Gece';}
// A resize (window, phone rotation, the mobile address bar) keeps the map's scale and moves the limits with it.
window.addEventListener('resize',()=>{const ppm=embedded&&ppmPerZoomNow?ppmPerZoomNow*camera.zoom:0;configureCamera();if(ppm){const k=ppmPerZoom();if(k>0){camera.zoom=ppm/k;targetZoom=camera.zoom;camera.updateProjectionMatrix();}setZoomLimits();}resizeRendering(managed?graphics.scale:settings.values.scale);updateScale();});
// While the app shows the map only as a background (paused to save power), a resize or a new state from the app
// would leave the cleared canvas blank (a flat grey map behind a venue page): paint one frame instead.
let pausedFrame=0;
function queuePaused(){if(!embeddedActive&&!pausedFrame)pausedFrame=requestAnimationFrame(paintPaused);}
function paintPaused(){
  pausedFrame=0;
  if(!embedded||embeddedActive||!world||document.hidden)return;
  camera.updateMatrixWorld();
  if(!buildIntro?.running)chunks.update(camera,spatial,innerHeight);
  waterPipeline.update(camera,0,graphics,profileState,false);
  if(graphics.showPost==='On')composer.render(.016);else renderer.render(scene,camera);
}
window.addEventListener('resize',queuePaused);
window.addEventListener('message',e=>{if(e.origin===location.origin&&e.source===window.parent)queuePaused();});
renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());

// A programmatic zoom only animates when the zoom buttons initiated it; OrbitControls remains in
// charge of wheel and touch gestures. A new gesture cancels any button animation.
let buttonZoom=false;
for(const id of ['zoom-in','zoom-out'])$(id).addEventListener('click',()=>{buttonZoom=true;});
controls.addEventListener('start',()=>{buttonZoom=false;});
let frameCount=0,lastTime=performance.now(),statTime=lastTime,statFrames=0,statLabels=0,statCpu=0,statRender=0;
// Her kare: kamera, gece/gündüz geçişi, su ışığı, bulut/parçacık/trafik animasyonu, gölge haritası (seyrek) ve çizim.
// Sekme gizliyse ya da uygulamada harita kapalıysa döngü durur (wake() yeniden başlatır).
// The website (embedded) can fly the camera: 'venue-map:fly' {lat, lon, zoom (× the starting zoom), at: {x, y} (where on
// the screen, as fractions, that spot should land), ms}, and back with {reset: true}. While flown, the view limits are off.
let fly=null,flySaved=null;
function flyTo({lat,lon,zoom=2.5,at={x:.5,y:.5},reset=false,ms=1400}={}){
  const from={t:controls.target.clone(),p:camera.position.clone(),z:camera.zoom};let to;
  if(reset){if(!flySaved)return;to=flySaved;}
  else{
    const base=flySaved||from,Z=Math.min(controls.maxZoom,base.z*zoom),off=base.p.clone().sub(base.t);
    camera.updateMatrixWorld();const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0),up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1);
    const [x,z]=toWorld(lon,lat),P=new THREE.Vector3(x,0,z),nx=at.x*2-1,ny=1-at.y*2;
    const T=P.clone().addScaledVector(right,-nx*(camera.right-camera.left)/2/Z).addScaledVector(up,-ny*(camera.top-camera.bottom)/2/Z);
    const dir=off.clone().negate().normalize();T.addScaledVector(dir,(0-T.y)/dir.y);   // slide along the view back onto the ground
    if(!flySaved)flySaved=from;to={t:T,p:T.clone().add(off),z:Z};
  }
  fly={from,to,reset,t0:performance.now(),ms:preferReduced?1:ms};wake();
}
function stepFly(now){
  const k=Math.min(1,(now-fly.t0)/fly.ms),e=k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;
  controls.target.lerpVectors(fly.from.t,fly.to.t,e);camera.position.lerpVectors(fly.from.p,fly.to.p,e);camera.zoom=THREE.MathUtils.lerp(fly.from.z,fly.to.z,e);targetZoom=camera.zoom;camera.updateProjectionMatrix();
  if(k>=1){if(fly.reset)flySaved=null;fly=null;}settleFrames=Math.max(settleFrames,30);
}
function step(key,dt){
  return scheduler.step(key,preferReduced?0:dt,preferReduced?0:Number(graphics[key])||Number(graphics.hz)||0);
}
function frame(now){
  raf=0;if(document.hidden||(embedded&&!embeddedActive))return;
  if(!preferReduced&&!buttonZoom&&!fly&&now-lastInput>2500){if(now+.5<idleNext){raf=requestAnimationFrame(frame);return;}idleNext=now+1000/30-1;}
  const limit=params.has('backdrop')?Math.min(30,Number(graphics.target)||30):Number(graphics.target);
  if(limit&&!preferReduced){
    if(now+.5<nextFrame){raf=requestAnimationFrame(frame);return;}
    nextFrame=Math.max(now,nextFrame+1000/limit);
    if(nextFrame<=now)nextFrame=now+1000/limit;
  }
  if(!params.has('backdrop')&&!preferReduced){
    if(waterPipeline.adapt(now,graphics,adaptive.factor))adaptive.start=0;
    else if(adaptive.sample(now,graphics))resizeRendering(graphics.scale);
  }
  if(!preferReduced||settleFrames-->0)raf=requestAnimationFrame(frame);const t=now*.001,dt=Math.min(.1,(now-lastTime)*.001);lastTime=now;
  const cpuStart=performance.now();profiler.begin();
  if(buttonZoom){camera.zoom=THREE.MathUtils.lerp(camera.zoom,targetZoom,preferReduced?1:.17);if(Math.abs(camera.zoom-targetZoom)<.005){camera.zoom=targetZoom;buttonZoom=false;}camera.updateProjectionMatrix();}
  if(fly)stepFly(now);
  controls.dampingFactor=1-Math.pow(1-PAN_DAMPING,dt*60);controls.update();clampCamera();
  const v=settings.values,palette=dusk?colorDusk:rainy?colorRain:colorDay,fill=v.ambient*(dusk?.35:1);const lighting=lightFrames<300?step('lightHz',dt):-1;
  if(lighting>=0){lightFrames++;
  const frames=preferReduced?1:lighting*60;
  const slow=1-Math.pow(.965,frames),fast=1-Math.pow(.88,frames);
  nightMix=THREE.MathUtils.lerp(nightMix,dusk?1:0,1-Math.pow(.935,frames));scene.background.lerp(palette.sky,slow);skyUniforms.night.value=nightMix;rainMix=THREE.MathUtils.lerp(rainMix,rainy?1:0,slow);skyUniforms.rain.value=rainMix;scene.fog.color.lerp(palette.fog,slow);sun.color.lerp(palette.sun,slow);hemisphere.color.lerp(palette.hemi,slow);hemisphere.groundColor.lerp(palette.ground,slow);ambient.color.lerp(palette.hemi,slow);sun.intensity=THREE.MathUtils.lerp(sun.intensity,dusk?v.moon:v.sun,fast);hemisphere.intensity=THREE.MathUtils.lerp(hemisphere.intensity,fill*.82,fast);ambient.intensity=THREE.MathUtils.lerp(ambient.intensity,fill*.18+nightMix*.09,fast);renderer.toneMappingExposure=THREE.MathUtils.lerp(renderer.toneMappingExposure,v.exposure*(dusk?.84:1),fast);
  terrainDaylight.value=1-nightMix*.18;
  shoreUniforms.landFoamCap.value = THREE.MathUtils.lerp(.85, .30, nightMix);
  filmOutput.uniforms.filmStrength.value = v.filmStrength / 100;
  filmOutput.uniforms.filmTint.value.set(v.filmCool / 100, v.filmWarm / 100);
  for(const m of windowLights)m.emissiveIntensity=graphics.night==='On'?nightMix*1.4:0;
  moonLight.intensity=nightMix*.52*v.moon/1.2;twilightBounce.intensity=nightMix*.18;for(const m of moonSheen)m.mat.roughness=m.base-nightMix*.16;
  if(waterMaterial){const u=waterMaterial.uniforms;u.moon.value=nightMix;u.moonCenter.value.set(moonCenter[0],moonCenter[1]);u.sun.value=1;
    waterFill.setRGB(0,0,0);waterLight(waterFill,hemisphere.color,hemisphere.intensity);waterLight(waterFill,ambient.color,ambient.intensity);waterLight(waterFill,moonLight.color,moonLight.intensity*.49);waterLight(waterFill,twilightBounce.color,twilightBounce.intensity*.19);
    u.fillLight.value.copy(waterFill).multiplyScalar(1/WATER_REF);u.keyLight.value.copy(waterLight(waterKey.setRGB(0,0,0),sun.color,sun.intensity)).multiplyScalar(1/WATER_REF);u.moonColor.value.copy(moonLight.color);u.lightDirection.value.copy(sunDir);u.lightColor.value.copy(sun.color);u.skyColor.value.copy(scene.background);for(const k of ['deep','ocean','shallows','foam'])u[k].value.lerp(palette[k],slow);}
  }
  const waterDt=step('waterHz',dt);
  if(waterDt>=0){waterClock+=waterDt*v.waveSpeed/100;waterMaterial.uniforms.time.value=waterClock;}
  for(const cloud of clouds){if(bareMap)cloud.sprite.visible=false;if(!cloud.sprite.visible)continue;cloud.sprite.position.x=cloud.x+(preferReduced?0:Math.sin(t*.045+cloud.phase)*.8);cloud.sprite.position.z=cloud.z+(preferReduced?0:Math.cos(t*.032+cloud.phase)*.5);cloud.sprite.material.color.lerp(dusk?duskCloud:dayCloud,.02);}
  if(particleSystem?.points.visible&&step("particlesHz",dt)>=0){const u=particleSystem.points.material.uniforms;u.time.value=preferReduced?0:t;u.pixelRatio.value=renderer.getPixelRatio();u.zoom.value=camera.zoom;}
  if(!preferReduced){cloudUniforms.uTime.value+=dt;const wind=step("windHz",dt);if(wind>=0)updateWind(wind);}updateCloudRays?.(nightMix);fitShadow();  // rüzgâr: bitkiler + bulut kayması (wind.js)
  const cars=step('carsHz',dt),boats=step('boatsHz',dt),kites=step('kitesHz',dt),env=step('hz',dt);
  const px=innerHeight*camera.zoom/(camera.top-camera.bottom);
  actorLevel=lodLevel(actorLevel,px*.55,graphics.lod);
  if(lighting>=0)streetLights?.update(nightMix,renderer.domElement.height);
  if(cars>=0){
    trafficSignals?.update(cars,nightMix);
    if(layers.vehicles.visible){
      traffic.setNight(graphics.headlights==='On'?nightMix:0);
      traffic.setDetail(actorLevel);traffic.update(cars);
    }
  }
  if(env>=0){landmarks?.tick(preferReduced?0:t,nightMix,camera.position);updateTractors(env);}
  if(kites>=0||boats>=0)waterActivity.update(kites,waterClock,nightMix,camera,boats,actorLevel,spatial.culling);
  if(boats>=0)yachts.update(preferReduced?0:t,nightMix);
  rain=rain||addRain(scene);rain.update(preferReduced?0:dt,rainy&&!dusk?1:0,controls.target,(camera.right-camera.left)/camera.zoom,field,nightMix,clouds);if(rainy)settleFrames=Math.max(settleFrames,2);  // rain only in the rainy mode; keeps drawing while it rains
  // Baked shadows: the map has no rotation and the sun is fixed, so the shadow map of the static world (terrain, trees,
  // houses, landmarks) is drawn only when it has to change — the shadow frustum re-fits after a pan or zoom (fitShadow),
  // the world is rebuilt, or a setting changes. Nothing that moves casts into it (tractors carry their own soft
  // ground shadow), so there is no per-frame shadow pass at all.
  camera.updateMatrixWorld();
  const nightWindows=nightMix>.02&&graphics.night==='On';
  if(spatial.night!==nightWindows){spatial.night=nightWindows;chunks.dirty=true;}
  if(!buildIntro?.running)chunks.update(camera,spatial,innerHeight);
  profileState.chunks=chunks.count;
  const changed=cameraLabelsChanged(now),labelStart=changed&&profiler.active?performance.now():0;
  if(changed){
    updateLabels();statLabels++;
    if(!embedded){updateScale();updateCompass();}
  }
  if(profiler.active)profileState.labelMs=labelStart?Math.round((performance.now()-labelStart)*100)/100:0;
  frameCount++;renderer.info.reset();const renderStart=performance.now();
  waterPipeline.update(camera,preferReduced?0:v.waveSpeed/100,graphics,profileState,!buildIntro?.running);
  profileState.shadow=renderer.shadowMap.enabled&&sun.shadow.needsUpdate;buildIntro?.before();
  try{
    if(graphics.showPost==="On")composer.render(dt);else renderer.render(scene,camera);
  }finally{
    waterPipeline.restore();buildIntro?.after();
  }
  if(heatLayer?.active)drawHeat();
  profiler.end(now,cpuStart,profileState);statCpu+=renderStart-cpuStart;statRender+=performance.now()-renderStart;
  if(benchmark&&now-statTime>550)root.dataset.metrics=JSON.stringify({calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,programs:renderer.info.programs.length,dpr:renderer.getPixelRatio(),shadow:sun.shadow.mapSize.x});
  statFrames++;if(now-statTime>550){const fps=Math.round(statFrames*1000/(now-statTime));$('metric-fps').textContent=fps;$('metric-triangles').textContent=Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(renderer.info.render.triangles);renderer.getDrawingBufferSize(drawSize);$('metric-resolution').textContent=`${drawSize.x}×${drawSize.y}`;if(!params.has('backdrop'))notifyParent('stats',{fps,labels:statLabels,cpuMs:Math.round(statCpu/statFrames*100)/100,renderMs:Math.round(statRender/statFrames*100)/100,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,dpr:renderer.getPixelRatio(),geo:$('data-state').textContent});statTime=now;statFrames=statLabels=statCpu=statRender=0;}
}
// Studio: the house editor. App: the houses follow the studio live when it runs in the same browser.
const rebuildForHouses=()=>{if(worldDem&&worldGeo)buildWorld(worldDem,worldGeo);};
if(!embedded)createHouseEditor({layer:houseLayer,camera,controls,root,getField:()=>field,onChange:()=>{wake();sun.shadow.needsUpdate=true;},onCommit:rebuildForHouses});
else watchHouses(list=>{houseLayer.set(list);rebuildForHouses();wake();});
if(!embedded)createSculptEditor({camera,controls,root,getField:()=>field,getTerrain:()=>terrainMesh,width:WIDTH,depth:DEPTH,onCommit:()=>{rebuildForHouses();wake();}});
else watchSculpt(()=>{rebuildForHouses();wake();});
controls.addEventListener('change',wake);window.addEventListener('resize',wake);document.addEventListener('visibilitychange',()=>{profiler.reset();nextFrame=0;wake();});window.addEventListener('message',e=>{if(e.origin===location.origin&&e.source===window.parent)wake();});$('lighting').addEventListener('click',wake);for(const id of ['zoom-in','zoom-out','reset'])$(id).addEventListener('click',wake);
const dayCloud=new THREE.Color('#ffffff'),duskCloud=new THREE.Color('#748ca9');

// Açılış: önce yerel yollar/mekânlar, sonra gerçek yükseklik ve OSM coğrafyası; dünya bir kez (uygulamada) kurulur.
async function init(){
  // First paint uses an explicitly labelled artist layout. Native elevation and vector geography
  // replace it as soon as the browser's public data requests finish; never block the initial render.
  $('load-message').textContent='Arazi, su ve ormanlar oluşturuluyor…';
  const realDem=benchmark?null:loadElevation(),realGeo=benchmark?null:loadGeography(settings.values.shoreRadius);
  [local]=await Promise.all([loadLocalMaps(),rockReady]);embeddedReady=true;addVenuePins(embedded?(pendingVenueData||[]):local.venues);
  // The world is built once, from the real data, and stays behind the loader until then, in the studio as in the app.
  // (The studio used to show an artist's preview first: made-up, much higher mountains that then jumped to the real ones.)
  // That made-up terrain is now only for the benchmark and for when no map data can be had at all.
  const preview=benchmark;let counts=null;
  const ready=()=>{$('loading').classList.add('ready');wake();notifyParent('ready');};
  if(preview){counts=buildWorld(previewElevation(),previewGeography(settings.values.shoreRadius),true);
    $('data-state').textContent='Sanatsal arazi önizlemesi';$('data-detail').textContent=benchmark?'Benchmark · sabit arazi ve yerel OSM yolları':'Canlı coğrafya verileri bekleniyor · OSM yolları yerel kopyadan';
    ready();}
  // 'loaded' (after the final world has drawn a frame) tells the app it can lift its loader and show the map.
  const loaded=()=>requestAnimationFrame(()=>requestAnimationFrame(()=>notifyParent('loaded')));
  if(benchmark){loaded();return;}
  const [dem,geo]=await Promise.all([realDem,realGeo]);
  if(dem.loaded||geo.complete)counts=buildWorld(dem,geo);else if(!counts)counts=buildWorld(previewElevation(),previewGeography(settings.values.shoreRadius));
  // Compile every shader before the first frame, in parallel where the browser can (KHR_parallel_shader_compile),
  // instead of one long freeze on the first draw.
  if(!buildIntro?.running){camera.updateMatrixWorld();chunks.update(camera,spatial,innerHeight);}
  await renderer.compileAsync(scene,camera).catch(()=>{});
  if(!preview){ready();if(!embeddedActive)queuePaused();}
  const real=dem.complete&&geo.complete;
  $('status-dot').classList.toggle('live',real);$('data-state').textContent=real?'Gerçek Akyaka coğrafyası':dem.complete?'Gerçek yükseklik · sanatsal kıyı':geo.complete?'Gerçek kıyı · sanatsal yükseklik':dem.loaded?'Kısmi DEM · sanatsal kıyı':'Sanatsal arazi önizlemesi';
  $('data-detail').textContent=real?`30 m DEM · OSM coğrafyası · ${counts.trees.toLocaleString('tr-TR')} ağaç`:dem.loaded||geo.complete?'Eksik harita verileri için sanatsal yedek kullanılıyor.':'Coğrafya servisi erişilemedi; temsili dağlar ve kıyı kullanılıyor.';
  wake();loaded();
}
window.addEventListener('pagehide',e=>{
  if(e.persisted)return;
  cancelAnimationFrame(raf);cancelAnimationFrame(pausedFrame);
  clearTimeout(qualityTimer);clearTimeout(shoreTimer);
  profiler.dispose();waterPipeline?.dispose();chunks?.dispose();controls.dispose();
  if(world)disposeWorld(world);
  for(const pass of composer.passes)pass.dispose?.();
  composer.dispose();sun.shadow.dispose();renderer.dispose();
});
init().catch(e=>{console.error(e);$('load-message').textContent='Dünya yüklenemedi. Sayfayı yenileyip tekrar dene.';$('data-state').textContent='Yükleme hatası';notifyParent('error');});
