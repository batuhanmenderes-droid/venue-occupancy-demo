import { randomSeed } from './geo.js';

export const size=512;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,v)=>{const x=clamp((v-a)/(b-a),0,1);return x*x*(3-2*x);};

export function rockPixels(){
  const n=size,grid=7,img=new ImageData(n,n),r=randomSeed(315914),cells=Array.from({length:grid*grid},()=>({x:.15+r()*.7,y:.15+r()*.7,tone:r()}));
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
  return img;
}

if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  const image=rockPixels();
  self.postMessage(image,[image.data.buffer]);
}
