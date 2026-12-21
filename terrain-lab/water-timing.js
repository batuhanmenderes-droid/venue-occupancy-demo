// Bracket the simulated wave time with two samples. A late frame advances
// straight to the next boundary, retaining the old upper sample for blending.
export class SwellClock {
  tick(time,speed,reset=false){
    const step=speed/30;
    let action='reuse';
    if(reset||step!==this.step||time<this.start||(!step&&time!==this.start)){
      this.step=step;this.start=time;this.end=time+step;
      action='reset';
    }else if(step&&time>=this.end){
      this.start=this.end;
      this.end+=step*(1+Math.floor((time-this.end)/step));
      action='next';
    }
    this.mix=step?Math.max(0,Math.min(1,(time-this.start)/(this.end-this.start))):0;
    return action;
  }
}

// Reduce water shading first. Release the full-scene controller when water
// is at its floor. Restore scene resolution before raising water quality again.
export class WaterBudget {
  factor=1;
  cooldown=0;
  sample(now,graphics,globalFactor=1){
    if(graphics.adaptiveWater!=='On'||this.bypass)return false;
    if(this.start===undefined||now-this.last>500){
      this.start=now;this.frames=this.slow=this.fast=0;
    }
    this.last=now;
    const floor=Math.max(.70,50/graphics.waterScale);
    if(now-this.start>=1200){
      const ms=(now-this.start)/Math.max(1,this.frames);
      const budget=1000/(Number(graphics.target)||60);
      this.slow=ms>budget*1.12?this.slow+1:0;
      this.fast=ms<budget*1.025?this.fast+1:0;
      this.start=now;this.frames=0;
      if(this.factor===1&&this.slow>=2&&floor<1&&globalFactor===1&&now>=this.cooldown){
        this.reference=ms;
        this.factor=floor;
        this.cooldown=now+3200;
        this.slow=this.fast=0;
      }else if(this.factor<1&&now>=this.cooldown){
        // Ignore initial shader compilation. If the extra pass did not help,
        // bypass it for this configuration instead of reducing quality again.
        if(this.reference&&ms>=this.reference*.98&&this.slow>=2){
          this.factor=1;this.bypass=true;
        }else if(this.fast>=4&&globalFactor>=1){
          this.factor=1;this.cooldown=now+6000;
          this.slow=this.fast=0;
        }
        this.reference=0;
      }
    }
    this.frames++;
    return globalFactor>=1&&(this.factor>floor||now<this.cooldown);
  }
}
