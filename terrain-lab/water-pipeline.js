import * as THREE from 'three';
import { WaterBudget, SwellClock } from './water-timing.js';

// Render signed horizontal slopes and height into a padded projection of the
// water plane. Store each projection with its texture so a pan doesn't drag
// the previous frame's waves along with the camera.
const fieldLookup = `
  uniform sampler2D swellA,swellB;
  uniform mat4 projectA,projectB;
  uniform float swellMix;
  vec3 sampleSwell(vec2 p){
    vec4 point=vec4(p.x,0.,p.y,1.);
    vec2 a=(projectA*point).xy*.5+.5;
    vec2 b=(projectB*point).xy*.5+.5;
    return mix(texture2D(swellA,a).xyz,texture2D(swellB,b).xyz,swellMix);
  }
`;

function fieldSlot(){
  return {
    target:new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false}),
    projection:new THREE.Matrix4()
  };
}

class SwellField {
  a=fieldSlot();
  b=fieldSlot();
  ready=false;
  clock=new SwellClock();

  padded=new THREE.Matrix4().makeScale(.87,.87,1);
  point=new THREE.Vector3();
  plane=new THREE.PlaneGeometry(2,2);
  constructor(material,swell){
    this.surface=material;
    const {depthMap,extent}=material.uniforms;
    this.shader=new THREE.ShaderMaterial({
      uniforms:{depthMap,extent,time:{value:0},unproject:{value:new THREE.Matrix4()}},
      depthTest:false,depthWrite:false,
      vertexShader:`
        uniform mat4 unproject;
        varying vec2 world;
        void main(){
          vec3 a=(unproject*vec4(position.xy,-1.,1.)).xyz;
          vec3 b=(unproject*vec4(position.xy,1.,1.)).xyz;
          world=mix(a,b,a.y/(a.y-b.y)).xz;
          gl_Position=vec4(position.xy,0.,1.);
        }`,
      fragmentShader:`
        varying vec2 world;
        uniform float time;
        uniform vec2 extent;
        uniform sampler2D depthMap;
        ${swell}
        void main(){
          vec2 p=world;
          // Swell ramps up only after 0.25 world units. Keep a derivative halo.
          if(any(greaterThan(abs(p),extent*.5))||swShore(p)<.12){
            gl_FragColor=vec4(0.);return;
          }
          vec2 e=vec2(.07,0.);
          vec2 slope=vec2(seaSwell(p+e)-seaSwell(p-e),
                          seaSwell(p+e.yx)-seaSwell(p-e.yx))/.14;
          gl_FragColor=vec4(slope,seaSwell(p),1.);
        }`
    });
    this.quad=new THREE.Mesh(this.plane,this.shader);
    this.quad.frustumCulled=false;
    Object.assign(material.uniforms,{
      swellA:{value:null},swellB:{value:null},projectA:{value:null},projectB:{value:null},swellMix:{value:0}
    });
    material.fragmentShader=fieldLookup+material.fragmentShader;
    material.vertexShader=fieldLookup+material.vertexShader;
    material.defines.SWELL_FIELD=1;
  }
  covers(slot,camera){
    const e=camera.matrixWorld.elements;
    if(Math.abs(e[9])<.05)return false;
    for(let i=0;i<4;i++){
      const p=this.point.set(i&1?1:-1,i&2?1:-1,0).unproject(camera);
      const k=p.y/e[9];
      p.set(p.x-k*e[8],0,p.z-k*e[10]).applyMatrix4(slot.projection);
      if(Math.abs(p.x)>.98||Math.abs(p.y)>.98)return false;
    }
    return true;
  }
  bake(renderer,camera,slot,time){
    slot.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).premultiply(this.padded);
    this.shader.uniforms.unproject.value.copy(slot.projection).invert();
    this.shader.uniforms.time.value=time;
    renderer.setRenderTarget(slot.target);
    renderer.render(this.quad,camera);
  }
  update(renderer,camera,speed,quality){
    const u=this.surface.uniforms,time=u.time.value;
    const cap=[384,512,768,1024][quality];
    const canvas=renderer.domElement;
    const ratio=Math.min(.65,cap/Math.max(canvas.width,canvas.height));
    const w=Math.max(1,Math.ceil(canvas.width*ratio)),h=Math.max(1,Math.ceil(canvas.height*ratio));
    if(w!==this.a.target.width||h!==this.a.target.height){
      this.a.target.setSize(w,h);this.b.target.setSize(w,h);this.ready=false;
    }
    const clock=this.clock;
    const action=clock.tick(time,speed,!this.ready||!this.covers(this.b,camera));
    if(action==='reset'){
      this.bake(renderer,camera,this.a,clock.start);
      if(speed)this.bake(renderer,camera,this.b,clock.end);
      else this.b.projection.copy(this.a.projection);
      this.ready=true;
    }else if(action==='next'){
      const hold=this.a;this.a=this.b;this.b=hold;
      this.bake(renderer,camera,this.b,clock.end);
    }else if(!this.covers(this.a,camera))this.bake(renderer,camera,this.a,clock.start);
    u.swellA.value=this.a.target.texture;u.projectA.value=this.a.projection;
    u.swellB.value=speed?this.b.target.texture:this.a.target.texture;
    u.projectB.value=this.b.projection;
    u.swellMix.value=clock.mix;
  }
  dispose(){
    this.a.target.dispose();this.b.target.dispose();this.shader.dispose();this.plane.dispose();
    const u=this.surface.uniforms;
    u.swellA.value=u.swellB.value=null;
  }
}

export class WaterPipeline {
  constructor(renderer,mesh,swell,options){
    this.mesh=mesh;this.material=mesh.material;
    this.renderer=renderer;
    this.override=options.scale;
    this.supported=renderer.extensions.has('EXT_color_buffer_float');
    this.reset();
    this.grid=new WaterGrid(mesh);
    if(options.cache&&this.supported){
      this.field=new SwellField(mesh.material,swell);
    }
    // The build intro may subsequently patch the on-screen shader.
    this.shadingSource=this.material.fragmentShader;
  }
  reset(){
    this.controller=new WaterBudget();
    this.color?.dispose();this.color=null;
  }
  adapt(now,graphics,globalFactor){
    if(!this.supported||!this.mesh.visible||graphics.wire==='On')return false;
    return this.controller.sample(now,graphics,globalFactor);
  }
  restore(){this.mesh.material=this.material;}
  update(camera,speed,graphics,stats,allowColor=true){
    if(!this.mesh.visible){stats.waterScale=stats.segments=0;return;}
    const renderer=this.renderer,old=renderer.getRenderTarget();
    const quality=['Low','Medium','High','Ultra'].indexOf(graphics.waterQuality);
    this.grid.update(camera,quality);
    try{
      this.field?.update(renderer,camera,speed,quality);
      const scale=this.override||graphics.waterScale/100*this.controller.factor;
      stats.waterScale=1;
      if(allowColor&&this.supported&&scale<.999&&!this.material.wireframe){
        this.color??=new WaterColor(this.material,this.shadingSource);
        this.color.render(renderer,this.mesh,camera,scale);
        stats.waterScale=Math.round(scale*100)/100;
      }else if(this.color){this.color.dispose();this.color=null;}
    }finally{if(renderer.getRenderTarget()!==old)renderer.setRenderTarget(old);}
    stats.segments=this.mesh.geometry.parameters.widthSegments;
  }
  dispose(){this.restore();this.color?.dispose();this.grid.dispose();this.field?.dispose();}
}

// Water uses world coordinates exclusively. Keep a world-aligned subgrid when
// zoomed in, so subpixel pans don't move the tessellation over the coast.
class WaterGrid {
  cache=new Map();
  level=0;
  span=1;
  center=new THREE.Vector3();
  constructor(mesh){
    this.mesh=mesh;
    this.original=mesh.geometry;
    this.cache.set('360/1',this.original);
  }
  update(camera,quality){
    const {width,height}=this.original.parameters;
    const xSpan=(camera.right-camera.left)/camera.zoom;
    const ySpan=(camera.top-camera.bottom)/camera.zoom;
    const e=camera.matrixWorld.elements,tilt=Math.max(Math.abs(e[9]),.001);
    const w=xSpan*Math.abs(e[0])+ySpan*Math.abs(e[4]-e[5]*e[8]/(e[9]||.001));
    const h=xSpan*Math.abs(e[2])+ySpan*Math.abs(e[6]-e[5]*e[10]/(e[9]||.001));
    const coverage=Math.max((w+1)/width,(h+1)/height);
    while(this.span>.125&&coverage<this.span*.39)this.span/=2;
    while(this.span<1&&coverage>this.span*.92)this.span*=2;
    const pixels=width*innerHeight/ySpan;
    if(this.level===0&&pixels<900)this.level=1;
    if(this.level===1&&pixels>1100)this.level=0;
    if(this.level===1&&pixels<450)this.level=2;
    if(this.level===2&&pixels>550)this.level=1;
    const n=Math.round([160,240,320,360][quality]*[1,.75,.5][this.level]);
    const key=n+'/'+this.span;
    if(!this.cache.has(key)){
      const cols=Math.round(n*this.span),rows=Math.round(n*height/width*this.span);
      const geo=new THREE.PlaneGeometry(width*this.span,height*this.span,cols,rows);
      geo.deleteAttribute('normal');geo.deleteAttribute('uv');
      this.cache.set(key,geo);
      // Limit retained levels when switching presets repeatedly.
      if(this.cache.size>5){
        for(const [id,g] of this.cache)if(g!==this.original&&g!==this.mesh.geometry){
          this.cache.delete(id);g.dispose();break;
        }
      }
    }
    this.mesh.geometry=this.cache.get(key);
    const c=this.center.set(0,0,0).unproject(camera);
    const k=c.y/(e[9]||tilt);
    const dx=width*this.span/this.mesh.geometry.parameters.widthSegments;
    const dz=height*this.span/this.mesh.geometry.parameters.heightSegments;
    const mx=width*(1-this.span)/2,mz=height*(1-this.span)/2;
    this.mesh.position.x=THREE.MathUtils.clamp(Math.round((c.x-k*e[8])/dx)*dx,-mx,mx);
    this.mesh.position.z=THREE.MathUtils.clamp(Math.round((c.z-k*e[10])/dz)*dz,-mz,mz);
  }
  dispose(){
    this.mesh.geometry=this.original;
    for(const geo of this.cache.values())if(geo!==this.original)geo.dispose();
    this.cache.clear();
  }
}

// Shade water at a separate resolution, then depth-test its original displaced
// mesh against terrain at native scene resolution. Alpha uses the original mask.
// Empty samples are transparent black, so unpremultiply before compositing.
class WaterColor {
  target=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false});
  clear=new THREE.Color();
  constructor(surface,source){
    const {x,y:height}=surface.uniforms.extent.value;
    this.plane=new THREE.Mesh(new THREE.PlaneGeometry(x,height),new THREE.ShaderMaterial({
      uniforms:{...surface.uniforms,colorPass:{value:true}},
      defines:surface.defines,depthTest:false,depthWrite:false,
      vertexShader:`
        varying vec3 wpos;
        void main(){
          wpos=vec3(position.x,-.015,-position.y);
          gl_Position=projectionMatrix*viewMatrix*vec4(wpos,1.);
          gl_Position.xy*=.98;
        }`,
      fragmentShader:source
    }));
    this.plane.frustumCulled=false;
    this.resolve=new THREE.ShaderMaterial({
      transparent:true,
      uniforms:{...surface.uniforms,
        colorBuffer:{value:this.target.texture},planeProjection:{value:new THREE.Matrix4()}},
      vertexShader:surface.vertexShader,
      fragmentShader:`
        varying vec3 wpos;
        uniform vec2 extent;
        uniform mat4 planeProjection;
        uniform vec3 shallows;
        uniform float feather,shoreClear,clearWidth;
        uniform sampler2D shorelineMask,depthMap,colorBuffer;
        void main(){
          vec2 p=wpos.xz,uv=p/extent+.5;
          if(abs(p.x)>extent.x*.5||p.y>extent.y*.5||p.y< -extent.y*.5+7.)discard;
          float mask=texture2D(shorelineMask,uv).a;
          if(mask<.43137)discard;
          float d=dot(texture2D(depthMap,uv).rg,vec2(65280.,255.))*(16./65535.);
          float alpha=smoothstep(.425,.475+.12*feather,mask)*mix(shoreClear,1.,smoothstep(0.,clearWidth,d));
          vec2 coord=(planeProjection*vec4(p.x,-.015,p.y,1.)).xy*.49+.5;
          vec4 sampleColor=texture2D(colorBuffer,coord);
          vec3 lit=sampleColor.a>.0001?sampleColor.rgb/sampleColor.a:shallows;
          gl_FragColor=vec4(lit,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    this.resolve.defines=surface.defines;
  }
  render(renderer,mesh,camera,scale){
    const canvas=renderer.domElement;
    this.target.setSize(Math.max(1,Math.round(canvas.width*scale)),Math.max(1,Math.round(canvas.height*scale)));
    this.resolve.uniforms.planeProjection.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const alpha=renderer.getClearAlpha();
    renderer.getClearColor(this.clear);
    try{
      renderer.setRenderTarget(this.target);
      renderer.setClearColor(0,0);
      renderer.render(this.plane,camera);
    }finally{
      renderer.setClearColor(this.clear,alpha);
    }
    mesh.material=this.resolve;
  }
  dispose(){this.target.dispose();this.resolve.dispose();this.plane.geometry.dispose();this.plane.material.dispose();}
}
