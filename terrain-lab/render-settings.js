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

const reflectionDefaults={reflection:100,skyReflection:100,specularReflection:100,moonReflection:100,moonReflectionWidth:100,waterSparkle:100,
  sunReflection:100,sunReflectionColor:'#ffe8bc',sunReflectionEast:300,sunReflectionNorth:150,sunReflectionSize:100,sunReflectionAngle:30};
// Render panelinin grupları ve ayarları (stüdyo ve uygulamanın 3D harita ayarları aynı listeyi kullanır).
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
    {title:'Sinematik ışık',controls:[
      {key:'filmStrength',label:'Efekt yoğunluğu',min:0,max:100,step:1,format:v=>`%${v}`,note:'Sıfırda sinematik renk işlemesi kapanır.'},
      {key:'filmCool',label:'Gölge serinliği',min:0,max:200,step:5,format:v=>`%${v}`},
      {key:'filmWarm',label:'Aydınlık alan sıcaklığı',min:0,max:200,step:5,format:v=>`%${v}`},
    ]},
    {title:'Shading & quality',controls:[
      {key:'shading',label:'Terrain shading',options:[['smooth','Smooth'],['flat','Faceted'],['wire','Wireframe']]},
      {key:'shadow',label:'Shadow resolution',options:[['off','Off'],['1024','1024 × 1024'],['2048','2048 × 2048'],['3072','3072 × 3072'],['4096','4096 × 4096']]},
      {key:'filter',label:'Shadow filtering',options:[['soft','Soft PCF'],['pcf','PCF'],['hard','Hard']]},
      {key:'aa',label:'Anti-aliasing',options:[['off','Off'],['fxaa','FXAA'],['msaa2','MSAA 2×',maxSamples<2],['msaa4','MSAA 4×',maxSamples<4],['msaa8','MSAA 8×',maxSamples<8]],note:`GPU multisampling: up to ${maxSamples}×`},
      {key:'scale',label:'Render scale',min:50,max:150,step:5,format:v=>`${v}%`},
    ]},
    {title:'Water',controls:[{key:'waves',label:'Wave strength',min:0,max:200,step:5,format:v=>`${v}%`},{key:'waveSpeed',label:'Wave speed',min:0,max:200,step:5,format:v=>`${v}%`},{key:'foam',label:'Shore foam',min:0,max:200,step:5,format:v=>`${v}%`},{key:'shoreRadius',label:'Shoreline radius',min:0,max:50,step:5,format:v=>`${v} m`,note:'Deniz kıyıları ve Azmak kıvrımlarını yumuşatır.'},{key:'kiters',label:'Kitesurfers',min:0,max:72,step:1,format:v=>String(v)},{key:'boats',label:'Azmak boats',min:0,max:8,step:1,format:v=>String(v)}]},
    {title:'Wind & cloud shadows',controls:[
      {key:'cloudShadow',label:'Shadow strength',min:0,max:100,step:1,format:v=>`${v}%`,note:'Bulutlar yalnızca güneş/ay ışığını keser; zaten gölgede olan yerler ekstra kararmaz.'},
      {key:'cloudCover',label:'Cloud cover',min:0,max:100,step:1,format:v=>`${v}%`},
      {key:'cloudSize',label:'Cloud size',min:150,max:3000,step:50,format:v=>`${v} m`},
      {key:'cloudSpeed',label:'Wind speed',min:0,max:500,step:5,format:v=>`${v}%`,note:'Bulutlar, ağaçlar, sazlar ve çimler aynı rüzgârla hareket eder.'},
      {key:'cloudDirection',label:'Wind towards',min:0,max:355,step:5,format:v=>`${v}°`,note:'Pusula: 0 = kuzeye, 90 = doğuya doğru.'},
      {key:'windGust',label:'Gusts',min:0,max:200,step:5,format:v=>`${v}%`,note:'Ara ara gelen hamleler: bitkiler daha çok eğilir, bulutlar hızlanır.'},
      {key:'windSway',label:'Vegetation sway',min:0,max:300,step:5,format:v=>`${v}%`,note:'Ağaç, çalı, saz ve çimlerin rüzgârda eğilme miktarı.'},
    ]},
    {title:'Water shader',controls:[
      {key:'waterDeep',label:'Deep water colour',color:true},
      {key:'waterOcean',label:'Open water colour',color:true},
      {key:'waterShallows',label:'Shallows colour',color:true},
      {key:'waterFoam',label:'Foam colour',color:true},
      {key:'rippleStrength',label:'Ripples · strength',min:0,max:300,step:5,format:v=>`${v}%`,note:'waternormals.jpg dalgacıkları.'},
      {key:'rippleScale',label:'Ripples · density',min:1,max:400,step:.5,format:v=>`${v}%`,note:'Küçük değer = daha iri dalgacık.'},
      {key:'flowSpeed',label:'River flow speed',min:0,max:400,step:5,format:v=>`${v}%`,note:'Azmak ve derelerin akış hızı.'},
      {key:'waterContrast',label:'Water contrast',min:25,max:250,step:5,format:v=>`${v}%`,note:'Su yüzeyindeki aydınlık ve koyu (gölge) farkı.'},
      {key:'glintStrength',label:'Sun glitter · strength',min:0,max:400,step:5,format:v=>`${v}%`},
      {key:'glintSharpness',label:'Sun glitter · sharpness',min:10,max:400,step:5,format:v=>String(v)},
      {key:'shoreClear',label:'Water opacity at the shore',min:0,max:100,step:1,format:v=>`${v}%`,note:'Düşük = kara kıyıda suyun altından görünür.'},
      {key:'clearWidth',label:'Clear band width',min:1,max:400,step:1,format:v=>`${v} m`,note:'Suyun kıyıdan ne kadar açıkta tamamen opaklaştığı.'},
      {key:'foamReach',label:'Foam run-up onto land',min:0,max:300,step:5,format:v=>`${v}%`,note:'Dalgaların karaya doğru eriyerek çıkması.'},
    ]},
    {title:'Shore & underwater land',controls:[
      {key:'shoreBank',label:'Land height at the shore',min:0,max:40,step:.5,format:v=>`${v} m`,note:'Su sınırında karanın yüksekliği (abartılı). Değişince harita yeniden kurulur.'},
      {key:'shoreFeather',label:'Shoreline feather',min:0,max:600,step:5,format:v=>`${v}%`,note:'Kıyı çizgisinin yumuşaklığı: kara, su ve köpük bu bant boyunca birbirine karışır.'},
      {key:'underwaterDepth',label:'Land fades out by',min:5,max:400,step:5,format:v=>`${v} m out`,note:'Kara suyun altında kıyıdan ne kadar açıkta tamamen kaybolur.'},
      {key:'underwaterShallow',label:'Underwater land · shallow tint',color:true},
      {key:'underwaterDeep',label:'Underwater land · deep colour',color:true},
    ]},
    {title:'Water reflections',controls:[
      {key:'reflection',label:'Reflection intensity',min:0,max:200,step:5,format:v=>`${v}%`},
      {key:'skyReflection',label:'Sky reflection',min:0,max:200,step:5,format:v=>`${v}%`},
      {key:'specularReflection',label:'Sun / moon highlights',min:0,max:200,step:5,format:v=>`${v}%`},
      {key:'sunReflection',label:'Güneş yansıması · yoğunluk',min:0,max:200,step:5,format:v=>`${v}%`},
      {key:'sunReflectionColor',label:'Güneş yansıması · renk',color:true},
      {key:'sunReflectionEast',label:'Güneş yansıması · doğu / batı',min:-3000,max:3000,step:25,format:v=>`${v} m`},
      {key:'sunReflectionNorth',label:'Güneş yansıması · kuzey / güney',min:-4000,max:4000,step:25,format:v=>`${v} m`},
      {key:'sunReflectionSize',label:'Güneş yansıması · boyut',min:25,max:500,step:5,format:v=>`${v}%`},
      {key:'sunReflectionAngle',label:'Güneş yansıması · açı',min:-180,max:180,step:1,format:v=>`${v}°`,note:'0° kuzey–güney yönü.'},
      {key:'moonReflection',label:'Circular reflection',min:0,max:200,step:5,format:v=>`${v}%`,note:'Gece modunda geniş, yumuşak dairesel yansıma.'},
      {key:'moonReflectionWidth',label:'Reflection radius',min:25,max:250,step:5,format:v=>`${v}%`},
      {key:'waterSparkle',label:'Water sparkle',min:0,max:200,step:5,format:v=>`${v}%`,note:'Gece yüzeyindeki ışık parıltıları.'},
    ]},
    {title:'Tarihi yerler',controls:LANDMARK_CONTROLS},
    {title:'Sokak lambaları',controls:[{key:'lampsShown',label:'Lamba sayısı',min:0,max:3000,step:20,format:v=>String(v),note:'Yerleşimde sık, yerleşimden uzaklaştıkça seyrek. En sağda tüm lambalar.'},{key:'lampIntensity',label:'Işık yoğunluğu',min:0,max:300,step:5,format:v=>`${v}%`,note:'Lambalar gece yanar.'}]},
    {title:'Traffic',controls:[{key:'cars',label:'Car count',min:0,max:50,step:1,format:v=>String(v)},{key:'carSpeed',label:'Traffic speed',min:0,max:200,step:5,format:v=>`${v}%`}]},
  ];}
// Artist-facing controls; all values are visible, persisted locally and applied live.
// Her ayarın yerleşik değeri: presette olmayan ayarlar buradan dolar (eski presetler yeni ayarlarda boş kalmaz).
export function renderDefaults(mobile=false,maxSamples=4){return {filmStrength:100,filmCool:100,filmWarm:100,...reflectionDefaults,...LANDMARK_DEFAULTS,particles:35,particleSize:1,clouds:100,fog:75,edgeFade:8,grassDensity:200,sun:2.5,sunColor:'#ffe3b3',moon:1.2,moonColor:'#dbe7fa',ambient:1.75,exposure:1.03,azimuth:225,elevation:51,shading:'smooth',shadow:mobile?'2048':'3072',filter:'soft',aa:maxSamples>=4?'msaa4':maxSamples>=2?'msaa2':'fxaa',scale:100,waves:100,waveSpeed:100,foam:100,shoreRadius:20,waterDeep:'#2a7566',waterOcean:'#3f9b80',waterShallows:'#93c896',waterFoam:'#e5ebc5',rippleStrength:100,rippleScale:100,flowSpeed:100,waterContrast:100,glintStrength:100,glintSharpness:110,shoreClear:4,clearWidth:1,foamReach:100,shoreBank:25,underwaterDepth:160,shoreFeather:100,cloudShadow:50,windGust:100,windSway:100,cloudCover:45,cloudSize:700,cloudSpeed:100,cloudDirection:90,underwaterShallow:'#9fd8cc',underwaterDeep:'#1f8f95',lampsShown:3000,lampIntensity:100,cars:mobile?20:32,carSpeed:100,kiters:32,boats:4};}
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
  return {values,setDefaults(next){merge(defaults,next||{});},  // what Reset goes back to: the current mode's preset
    applyAll(){Object.keys(values).forEach(key=>onChange(key,values[key],values));},
    setAll(next){const v={...values};merge(v,next||{});for(const group of groups)for(const c of group.controls)if(v[c.key]!==values[c.key])applyControl(c,v[c.key]);}};
}
