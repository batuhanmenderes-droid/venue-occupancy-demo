const mean = a => a.reduce((n,x)=>n+x,0)/a.length;
const round = n => Math.round(n*100)/100;
export function monitor(renderer, scene, camera, audit) {
  const gl=renderer.getContext(), ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const output=document.createElement('pre');
  output.id='graphics-inspector';
  output.style.cssText='position:fixed;left:8px;bottom:105px;z-index:85;background:#0c1324dd;color:white;font:11px/1.4 monospace;padding:9px;border-radius:9px;pointer-events:none;max-width:95vw;white-space:pre-wrap';
  output.hidden=true;
  document.body.append(output);
  let previous=0, published=0, first=0, build=0, query, pending, gpu=null, enabled=audit;
  let frames=[], costs=[], calls=[], tris=[], gpuSamples=[], shadow=[], regular=[], count=0;
  const observers=[];
  let longestLayout=null,longestTask=null,longestGC=null;
  function watch(){
    for(const type of ['long-animation-frame','longtask','gc']){
      if(!globalThis.PerformanceObserver?.supportedEntryTypes.includes(type))continue;
      const observer=new PerformanceObserver(list=>{
        for(const e of list.getEntries()){
          if(type==='longtask')longestTask=Math.max(longestTask||0,e.duration);
          if(type==='gc')longestGC=Math.max(longestGC||0,e.duration);
          if(e.styleAndLayoutStart)longestLayout=Math.max(longestLayout||0,e.startTime+e.duration-e.styleAndLayoutStart);
        }
      });
      observer.observe({type});observers.push(observer);
    }
  }
  function stop(){
    for(const o of observers)o.disconnect();
    observers.length=0;
    if(pending)gl.deleteQuery(pending);
    pending=null;
  }
  if(audit)watch();
  function begin() {
    if(!enabled || !ext) return;
    if(pending && gl.getQueryParameter(pending,gl.QUERY_RESULT_AVAILABLE)){
      if(!gl.getParameter(ext.GPU_DISJOINT_EXT)){
        gpu=gl.getQueryParameter(pending,gl.QUERY_RESULT)/1e6;
        gpuSamples.push(gpu);
        if(gpuSamples.length>60)gpuSamples.shift();
      }
      gl.deleteQuery(pending); pending=null;
    }
    if(!pending && count%6===0){
      query=gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
    }
  }
  function end(now,start,info) {
    if(query){gl.endQuery(ext.TIME_ELAPSED_EXT);pending=query;query=null;}
    if(!enabled)return;
    if(!first)first=performance.now();
    const elapsed=now-previous;previous=now;
    if(!count++ || elapsed>1500||elapsed<=0)return;
    const cpu=performance.now()-start;
    const bucket=info.shadow?shadow:regular;
    bucket.push(cpu);if(bucket.length>180)bucket.shift();
    frames.push(elapsed);costs.push(cpu);calls.push(renderer.info.render.calls);tris.push(renderer.info.render.triangles);
    if(frames.length>180){frames.shift();costs.shift();calls.shift();tris.shift();}
    if(now-published<600)return;
    published=now;
    const sorted=frames.slice().sort((a,b)=>b-a), ms=mean(frames);
    const materials=new Set(),buffers=new Set(),textures=new Set();
    let meshes=0,instances=0,vertices=0,bytes=0;
    const add=a=>{if(a&&!buffers.has(a)){buffers.add(a);bytes+=a.byteLength;}};
    scene.traverseVisible(o=>{
      if(!o.geometry)return;
      const g=o.geometry,n=o.isInstancedMesh?o.count:1;
      if(!n)return;
      meshes++;instances+=n;vertices+=n*(g.attributes.position?.count||0);
      for(const a of Object.values(g.attributes))add(a.array);
      add(g.index?.array);add(o.instanceMatrix?.array);add(o.instanceColor?.array);
      for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);
    });
    for(const m of materials){
      for(const t of Object.values(m))if(t?.isTexture)textures.add(t);
      for(const u of Object.values(m.uniforms||{}))if(u.value?.isTexture)textures.add(u.value);
    }
    for(const t of textures)bytes+=(t.image?.width||0)*(t.image?.height||0)*4*(t.generateMipmaps?4/3:1);
    const data={samples:frames.length,longestLayout,longestTask,longestGC,fps:round(1000/mean(frames.slice(-20))),avg:round(1000/ms),low:round(1000/mean(sorted.slice(0,Math.ceil(sorted.length*.01)))),ms:round(ms),cpu:round(mean(costs)),gpu:gpuSamples.length?round(mean(gpuSamples)):null,calls:Math.round(mean(calls)),tri:Math.round(mean(tris)),vertices,meshes,instances,materials:materials.size,programs:renderer.info.programs.length,...renderer.info.memory,assetMiB:round(bytes/1048576),build:round(build),first:round(first),px:[gl.drawingBufferWidth,gl.drawingBufferHeight],dpr:round(renderer.getPixelRatio()),zoom:round(camera.zoom),shadowCPU:shadow.length?round(mean(shadow)):null,normalCPU:regular.length?round(mean(regular)):null,...info};
    const graph=frames.slice(-36).map(x=>'▁▂▃▄▅▆▇█'[Math.min(7,Math.floor(x/8))]).join('');
    output.hidden=false;
    if(audit)output.dataset.sample=JSON.stringify(data);
    output.textContent=audit?JSON.stringify(data):[
      data.preset+' · '+data.px.join('×')+' @ '+data.dpr,
      data.fps+' fps · avg '+data.avg+' · 1% '+data.low,
      data.ms+' ms · CPU '+data.cpu+' · GPU '+(data.gpu??'—'),
      'Water '+Math.round((data.waterScale??1)*100)+'% · '+(data.segments??0)+' columns',
      data.calls+' calls · '+data.tri+' triangles',
      meshes+' objects · '+data.chunks+' chunks · '+materials.size+' materials',
      data.geometries+' geo · '+data.textures+' tex · ~'+data.assetMiB+' MiB assets',
      gpu && data.gpu>ms*.85?'GPU pressure':data.cpu>ms*.85?'CPU / submission pressure':'Limit undetermined',graph
    ].join('\n');
  }
  return {begin,end,get active(){return enabled;},built(ms){build=ms;},
    enable(on){
      if(enabled===(on||audit))return;
      enabled=on||audit;output.hidden=!enabled;
      if(enabled)watch();else stop();
      this.reset();
    },
    reset(){
      previous=count=published=0;gpu=null;
      longestLayout=longestTask=longestGC=null;
      for(const a of [frames,costs,calls,tris,gpuSamples,shadow,regular])a.length=0;
    },
    dispose(){stop();output.remove();}};

}
