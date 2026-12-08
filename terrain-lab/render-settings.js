const $=id=>document.getElementById(id);

// Placement defaults (also the sliders' defaults in Render settings › Tarihi yerler): offsets in metres
// from the pinned coordinate, rotation in degrees, size in percent of the base diorama.
export const LANDMARK_DEFAULTS = {
  // Positions as placed in the studio (2026-12-03): the tombs 100 m north of their pin at their original 100 %, the castle 240 m
  // north of the Google Maps pin on the open hillside clear of the modern houses, turned -24°, at its original 120 % on a rocky plinth.
  tombsEast: 0, tombsNorth: 100, tombsRotate: -34, tombsScale: 100,
  castleEast: 0, castleNorth: 240, castleRotate: -24, castleScale: 120,
};
export const LANDMARK_CONTROLS = ['tombs', 'castle'].flatMap(key => {
  const label = key === 'tombs' ? 'Kaya mezarları' : 'İdyma kalesi';
  return [
    { key: `${key}East`, label: `${label} · doğu / batı`, min: -400, max: 400, step: 5, format: v => `${v > 0 ? '+' : ''}${v} m` },
    { key: `${key}North`, label: `${label} · kuzey / güney`, min: -400, max: 400, step: 5, format: v => `${v > 0 ? '+' : ''}${v} m` },
    { key: `${key}Rotate`, label: `${label} · yön`, min: -180, max: 180, step: 1, format: v => `${v}°` },
    { key: `${key}Scale`, label: `${label} · boyut`, min: 50, max: 400, step: 5, format: v => `${v}%` },
  ];
});

const reflectionDefaults={reflection:100,skyReflection:100,specularReflection:100,moonReflection:100,moonReflectionWidth:100,waterSparkle:100};
export function renderControlGroups(maxSamples=8){return [
    {title:'Atmosphere',controls:[
      {key:'particles',label:'Particle density',min:0,max:100,step:1,format:v=>`${v}%`},
      {key:'particleSize',label:'Particle size',min:.4,max:2.5,step:.1,format:v=>`${v.toFixed(1)}×`},
      {key:'clouds',label:'Cloud density',min:0,max:100,step:1,format:v=>`${v}%`},
      {key:'fog',label:'Edge fog / fade',min:0,max:100,step:1,format:v=>`${v}%`},
      {key:'edgeFade',label:'Map edge fade',min:0,max:15,step:.5,format:v=>`${Math.round(v*100)} m`},
      {key:'grassDensity',label:'Grass density',min:0,max:200,step:5,format:v=>`${v}%`},
    ]},
    {title:'Lighting',controls:[
      // Gündüz: güneş (ana ışık, gölgeleri o düşürür). Gece: ay ışığı aynı ana ışığı devralır, soğuk bir dolgu da ekler.
      {key:'sun',label:'Day · sun intensity',min:0,max:5,step:.05,format:v=>v.toFixed(2)},
      {key:'sunColor',label:'Day · sun colour',color:true},
      {key:'moon',label:'Night · moonlight intensity',min:0,max:4,step:.05,format:v=>v.toFixed(2)},
      {key:'moonColor',label:'Night · moonlight colour',color:true},
      {key:'ambient',label:'Ambient / fill',min:0,max:4,step:.05,format:v=>v.toFixed(2)},
      {key:'exposure',label:'Exposure',min:.4,max:2,step:.02,format:v=>`${v.toFixed(2)}×`},
      {key:'azimuth',label:'Sun direction',min:0,max:359,step:1,format:v=>`${v}°`},
      {key:'elevation',label:'Sun elevation',min:10,max:85,step:1,format:v=>`${v}°`},
    ]},
    {title:'Shading & quality',controls:[
      {key:'shading',label:'Terrain shading',options:[['smooth','Smooth'],['flat','Faceted'],['wire','Wireframe']]},
      {key:'shadow',label:'Shadow resolution',options:[['off','Off'],['1024','1024 × 1024'],['2048','2048 × 2048'],['3072','3072 × 3072'],['4096','4096 × 4096']]},
      {key:'filter',label:'Shadow filtering',options:[['soft','Soft PCF'],['pcf','PCF'],['hard','Hard']]},
      {key:'aa',label:'Anti-aliasing',options:[['off','Off'],['fxaa','FXAA'],['msaa2','MSAA 2×',maxSamples<2],['msaa4','MSAA 4×',maxSamples<4],['msaa8','MSAA 8×',maxSamples<8]],note:`GPU multisampling: up to ${maxSamples}×`},
      {key:'scale',label:'Render scale',min:50,max:150,step:5,format:v=>`${v}%`},
    ]},
    {title:'Water',controls:[{key:'waves',label:'Wave strength',min:0,max:200,step:5,format:v=>`${v}%`},{key:'waveSpeed',label:'Wave speed',min:0,max:200,step:5,format:v=>`${v}%`},{key:'foam',label:'Shore foam',min:0,max:200,step:5,format:v=>`${v}%`},{key:'shoreRadius',label:'Shoreline radius',min:0,max:50,step:5,format:v=>`${v} m`,note:'Deniz kıyıları ve Azmak kıvrımlarını yumuşatır.'},{key:'kites',label:'Kitesurfers',min:0,max:24,step:1,format:v=>String(v)},{key:'boats',label:'Azmak boats',min:0,max:8,step:1,format:v=>String(v)}]},
    {title:'Stylised lighting',controls:[
      {key:'toon',label:'Strength',min:0,max:100,step:1,format:v=>`${v}%`,note:'0 = haritanın normal ışığı, 100 = izometrik cel-shading.'},
      {key:'toonMid',label:'Bands · shadow → mid',min:0,max:100,step:1,format:v=>`${v}%`},
      {key:'toonHigh',label:'Bands · mid → highlight',min:0,max:120,step:1,format:v=>`${v}%`},
      {key:'toonHighLevel',label:'Highlight band brightness',min:0,max:150,step:1,format:v=>`${v}%`},
      {key:'toonMidLevel',label:'Mid band brightness',min:0,max:100,step:1,format:v=>`${v}%`},
      {key:'toonShadowLevel',label:'Shadow band brightness',min:0,max:100,step:1,format:v=>`${v}%`},
      {key:'toonSoftness',label:'Band edge softness',min:0,max:20,step:.5,format:v=>`${v}%`},
      {key:'toonLight',label:'Light colour',color:true},
      {key:'toonShadow',label:'Shadow colour',color:true},
      {key:'toonSky',label:'Hemisphere · sky (warm)',color:true},
      {key:'toonGround',label:'Hemisphere · ground (cool)',color:true},
      {key:'toonHemi',label:'Hemisphere strength',min:0,max:100,step:1,format:v=>`${v}%`},
      {key:'toonHeight',label:'Altitude tint',min:0,max:100,step:1,format:v=>`${v}%`,note:'Alçak yerler koyu, tepeler açık.'},
      {key:'toonLow',label:'Low ground tint',color:true},
      {key:'toonHeightMax',label:'Altitude range',min:50,max:800,step:10,format:v=>`${v} m`},
      {key:'toonRim',label:'Rim light',min:0,max:150,step:1,format:v=>`${v}%`},
      {key:'toonRimPower',label:'Rim sharpness',min:1,max:8,step:.1,format:v=>v.toFixed(1)},
      {key:'toonRimColor',label:'Rim colour',color:true},
    ]},
    {title:'Water shader',controls:[
      {key:'waterDeep',label:'Deep water colour',color:true},
      {key:'waterOcean',label:'Open water colour',color:true},
      {key:'waterShallows',label:'Shallows colour',color:true},
      {key:'waterFoam',label:'Foam colour',color:true},
      {key:'rippleStrength',label:'Ripples · strength',min:0,max:300,step:5,format:v=>`${v}%`,note:'waternormals.jpg dalgacıkları.'},
      {key:'rippleScale',label:'Ripples · density',min:25,max:400,step:5,format:v=>`${v}%`,note:'Küçük değer = daha iri dalgacık.'},
      {key:'flowSpeed',label:'River flow speed',min:0,max:400,step:5,format:v=>`${v}%`,note:'Azmak ve derelerin akış hızı.'},
      {key:'glintStrength',label:'Sun glitter · strength',min:0,max:400,step:5,format:v=>`${v}%`},
      {key:'glintSharpness',label:'Sun glitter · sharpness',min:10,max:400,step:5,format:v=>String(v)},
      {key:'shoreClear',label:'Water opacity at the shore',min:0,max:100,step:1,format:v=>`${v}%`,note:'Düşük = kara kıyıda suyun altından görünür.'},
      {key:'clearWidth',label:'Clear band width',min:5,max:400,step:5,format:v=>`${v} m`,note:'Suyun kıyıdan ne kadar açıkta tamamen opaklaştığı.'},
      {key:'foamReach',label:'Foam run-up onto land',min:0,max:300,step:5,format:v=>`${v}%`,note:'Dalgaların karaya doğru eriyerek çıkması.'},
    ]},
    {title:'Shore & underwater land',controls:[
      {key:'shoreBank',label:'Land height at the shore',min:0,max:12,step:.5,format:v=>`${v} m`,note:'Su sınırında karanın yüksekliği (abartılı). Değişince harita yeniden kurulur.'},
      {key:'shoreFeather',label:'Shoreline feather',min:0,max:300,step:5,format:v=>`${v}%`,note:'Kıyı çizgisinin yumuşaklığı: kara, su ve köpük bu bant boyunca birbirine karışır.'},
      {key:'underwaterDepth',label:'Land fades out by',min:5,max:400,step:5,format:v=>`${v} m out`,note:'Kara suyun altında kıyıdan ne kadar açıkta tamamen kaybolur.'},
      {key:'underwaterShallow',label:'Underwater land · shallow tint',color:true},
      {key:'underwaterDeep',label:'Underwater land · deep colour',color:true},
    ]},
    {title:'Water reflections',controls:[
      {key:'reflection',label:'Reflection intensity',min:0,max:200,step:5,format:v=>`${v}%`},
      {key:'skyReflection',label:'Sky reflection',min:0,max:200,step:5,format:v=>`${v}%`},
      {key:'specularReflection',label:'Sun / moon highlights',min:0,max:200,step:5,format:v=>`${v}%`},
      {key:'moonReflection',label:'Circular reflection',min:0,max:200,step:5,format:v=>`${v}%`,note:'Gece modunda geniş, yumuşak dairesel yansıma.'},
      {key:'moonReflectionWidth',label:'Reflection radius',min:25,max:250,step:5,format:v=>`${v}%`},
      {key:'waterSparkle',label:'Water sparkle',min:0,max:200,step:5,format:v=>`${v}%`,note:'Gece yüzeyindeki ışık parıltıları.'},
    ]},
    {title:'Tarihi yerler',controls:LANDMARK_CONTROLS},
    {title:'Traffic',controls:[{key:'cars',label:'Car count',min:0,max:50,step:1,format:v=>String(v)},{key:'carSpeed',label:'Traffic speed',min:0,max:200,step:5,format:v=>`${v}%`}]},
  ];}
// Artist-facing controls; all values are visible, persisted locally and applied live.
// Every setting's built-in value: the studio and the app's map settings both fill what the preset does not set from it.
export function renderDefaults(mobile=false,maxSamples=4){return {...reflectionDefaults,...LANDMARK_DEFAULTS,particles:35,particleSize:1,clouds:100,fog:75,edgeFade:8,smoke:100,grassDensity:200,sun:2.5,sunColor:'#ffe3b3',moon:1.2,moonColor:'#dbe7fa',ambient:1.75,exposure:1.03,azimuth:225,elevation:51,shading:'smooth',shadow:mobile?'2048':'3072',filter:'soft',aa:maxSamples>=4?'msaa4':maxSamples>=2?'msaa2':'fxaa',scale:100,waves:100,waveSpeed:100,foam:100,shoreRadius:20,waterDeep:'#0d6a78',waterOcean:'#1f9599',waterShallows:'#6cc0b4',waterFoam:'#d7ebc3',rippleStrength:100,rippleScale:100,flowSpeed:100,glintStrength:100,glintSharpness:110,shoreClear:4,clearWidth:120,foamReach:100,shoreBank:2.5,underwaterDepth:160,shoreFeather:100,toon:100,toonMid:30,toonHigh:55,toonHighLevel:70,toonMidLevel:46,toonShadowLevel:24,toonSoftness:2,toonLight:'#fff4e2',toonShadow:'#7f8fc4',toonSky:'#ffe2b8',toonGround:'#7f9fc4',toonHemi:6,toonHeight:40,toonLow:'#3e5a66',toonHeightMax:300,toonRim:20,toonRimPower:3.2,toonRimColor:'#fff6e0',underwaterShallow:'#9fd8cc',underwaterDeep:'#1f8f95',cars:mobile?20:32,carSpeed:100,kites:16,boats:4};}
export function createRenderSettings({mobile,maxSamples,onChange,presetDefaults={},onSavePreset}){
  const defaults=renderDefaults(mobile,maxSamples);
  const key='akyaka:render-settings:v1',groups=renderControlGroups(maxSamples);
  const merge=(target,source)=>{for(const group of groups)for(const c of group.controls){const v=source[c.key];if(c.color){if(/^#[0-9a-f]{6}$/i.test(v))target[c.key]=v.toLowerCase();}else if(c.options){if(c.options.some(o=>o[0]===v&&!o[2]))target[c.key]=v;}else if(Number.isFinite(v))target[c.key]=Math.max(c.min,Math.min(c.max,v));}};
  merge(defaults,presetDefaults||{});
  const values={...defaults};try{merge(values,JSON.parse(localStorage.getItem(key)||'{}'));}catch{}
  const controls=new Map();
  const store=()=>{try{localStorage.setItem(key,JSON.stringify(values));}catch{}};store();
  function applyControl(c,value,notify=true){values[c.key]=value;const {input,output}=controls.get(c.key);input.value=String(value);if(output)output.textContent=c.color?String(value).toUpperCase():c.format(value);if(notify){onChange(c.key,value,values);store();}}
  for(const group of groups){const el=document.createElement('section');el.className='render-group';const title=document.createElement('h3');title.textContent=group.title;el.append(title);
    for(const c of group.controls){const row=document.createElement('div');row.className='render-control';const label=document.createElement('label');label.textContent=c.label;label.htmlFor=`render-${c.key}`;row.append(label);let input,output;
      if(c.color){output=document.createElement('output');row.append(output);input=document.createElement('input');input.type='color';row.append(input);}
      else if(c.options){input=document.createElement('select');for(const [value,text,disabled] of c.options){const opt=document.createElement('option');opt.value=value;opt.textContent=text;opt.disabled=!!disabled;input.append(opt);}row.append(input);}
      else{output=document.createElement('output');row.append(output);input=document.createElement('input');input.type='range';input.min=c.min;input.max=c.max;input.step=c.step;row.append(input);}
      input.id=`render-${c.key}`;controls.set(c.key,{input,output});applyControl(c,values[c.key],false);
      input.addEventListener('input',()=>applyControl(c,c.options||c.color?input.value:Number(input.value)));
      if(c.note){const note=document.createElement('div');note.className='render-note';note.textContent=c.note;row.append(note);}el.append(row);
    }$('render-controls').append(el);
  }
  function openPanel(open){$('render-panel').hidden=!open;$('render-settings').setAttribute('aria-expanded',String(open));}
  $('render-settings').addEventListener('click',()=>openPanel($('render-panel').hidden));$('render-close').addEventListener('click',()=>openPanel(false));$('render-reset').addEventListener('click',()=>{for(const group of groups)for(const c of group.controls)applyControl(c,defaults[c.key]);});
  $('render-save-defaults').addEventListener('click',async()=>{Object.assign(defaults,values);const status=$('preset-status');status.textContent='Varsayılanlar kaydediliyor…';try{const result=await onSavePreset({...values});status.textContent=result==='file'?'JSON preset kaydedildi':result==='download'?'Preset indirildi · data klasörüne taşı':'Tarayıcı varsayılanı kaydedildi';}catch{status.textContent='Tarayıcı varsayılanı kaydedildi';}});
  openPanel(!document.body.classList.contains('embedded'));
  try{localStorage.setItem('akyaka:render-capabilities:v1',JSON.stringify({maxSamples}));}catch{}
  window.addEventListener('storage',event=>{if(event.key!==key||!event.newValue)return;try{const next={...values};merge(next,JSON.parse(event.newValue));for(const group of groups)for(const c of group.controls)if(next[c.key]!==values[c.key]){applyControl(c,next[c.key],false);onChange(c.key,next[c.key],values);}}catch{}});
  return {values,applyAll(){Object.keys(values).forEach(key=>onChange(key,values[key],values));},
    setAll(next){const v={...values};merge(v,next||{});for(const group of groups)for(const c of group.controls)if(v[c.key]!==values[c.key])applyControl(c,v[c.key]);}};
}
