function variant(material,key,value){
  const defines=material.defines??={};
  if(defines[key]===value)return;
  if(value===undefined)delete defines[key];
  else defines[key]=value;
  material.needsUpdate=true;
}
export function applyMaterials(config,terrain,water,world,houses){
  const d=['Low','Medium','High','Ultra'].indexOf(config.waterQuality);
  variant(water.material,'FLOW_TAPS',d<1?0:d<2?1:2);
  variant(water.material,'FAST_SWELL',d<3?1:undefined);
  variant(water.material,'SIMPLE_WAVES',config.waveQuality==='Low'?1:undefined);
  variant(water.material,'PIER_TAPS',{Low:1,Medium:2,Full:4}[config.mirrors]);
  variant(water.material,'NO_COAST',config.coast==='Off'?1:undefined);
  variant(terrain.material,'TERRAIN_DETAIL',['Low','Medium','High','Ultra'].indexOf(config.terrain));
  for(const root of [world,houses])root.traverse(o=>{
    if(!o.isMesh)return;
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      m.userData.defaultWire??=m.wireframe;
      m.wireframe=config.wire==='On'||m.userData.defaultWire;
    }
  });
}
