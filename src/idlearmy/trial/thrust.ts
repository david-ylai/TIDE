import type { LoadedSprite } from "../../rendering/sprite-atlas";

// Coordinates in the original 72/88 px cells. Progress along the shaft is
// independent of pitch: lower, draw back, extend, hold contact, recover.
const extension=[0,-.16,-.36,-.45,.28,1,1,.89,.4,.03,-.07,0];
const pitch=[-.91,-.48,-.14,-.04,0,.018,.018,0,-.07,-.25,-.58,-.91];
export function thrustKey(mounted:boolean,i:number){
  const t=extension[i], angle=pitch[i];
  const x=(mounted?48:40)+t*(mounted?10:7);
  const y=(mounted?38:36)+(mounted?2:-1)*Math.min(1,i/3,(11-i)/3);
  const length=mounted?30+9*Math.min(1,i/2,(11-i)/2):23;
  return {x,y,angle,length,tip:x+Math.cos(angle)*length};
}

const strips=new WeakMap<LoadedSprite,HTMLCanvasElement>();
// Bake once per side and rank. Keep room past the original frame for the tip.
export function thrustStrip(sprite:LoadedSprite,mounted:boolean,enemy:boolean){
  const cached=strips.get(sprite);
  if(cached)return cached;
  const r=sprite.asset.frameWidth, w=r+16;
  const sheet=document.createElement("canvas");
  sheet.width=12*w;sheet.height=r;
  const c=sheet.getContext("2d");
  if(!c)return;
  function line(ctx:CanvasRenderingContext2D,color:string,width:number,x:number,y:number,a:number,b:number){
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  }
  for(let i=0;i<12;i++){
    const {x,y,angle,length:L}=thrustKey(mounted,i);
    const forward=i>=4&&i<=8;
    c.save();c.translate(i*w,0);
    if(enemy){c.translate(w,0);c.scale(-1,1)}
    c.save();
    if(enemy){c.translate(r,0);c.scale(-1,1)}
    c.drawImage(sprite.image,(forward?5:0)*r,sprite.asset.animations.attack.row*r,r,r,0,0,r,r);
    c.restore();
    // Remove the original weapon outside the grip, preserving cape and mount.
    if(mounted){
      if(forward)c.clearRect(69,40,19,16);
      else{
        c.clearRect(49,13,21,19);
        c.clearRect(48,32,6,4);
      }
    }else{
      c.clearRect(41,15,29,23);
      if(forward)c.clearRect(23,34,10,5);
    }
    c.lineCap="round";
    const shoulder=mounted?44:36;
    const elbow=(shoulder+x)*.5-1;
    line(c,"#392920",3,shoulder,y-2,elbow,y+1.5);
    line(c,"#b9a986",1.7,shoulder,y-2,elbow,y+1.5);
    line(c,"#3c2b25",3,elbow,y+1.5,x,y);
    line(c,"#c1ac8b",1.6,elbow,y+1.5,x,y);
    c.translate(x,y);c.rotate(angle);
    line(c,"#38231c",mounted?2.5:2,-8,0,L-4,0);
    line(c,"#be8953",mounted?1.2:1,-8,-.3,L-4,-.3);
    line(c,enemy?"#922d36":"#24527c",mounted?3.4:2.8,L-10,0,L-6,0);
    line(c,"#60402e",2.6,0,-.4,0,.65);
    line(c,"#e2b28b",1.5,0,-.6,0,.25);
    c.beginPath();c.moveTo(L-6,0);c.lineTo(L-5,-1.7);c.lineTo(L,0);c.lineTo(L-5,1.7);c.closePath();
    c.strokeStyle="#394955";c.lineWidth=.7;c.stroke();
    c.fillStyle="#a4b6c5";c.fill();
    line(c,"#fff9e8",1.25,L-5,-.7,L,0);
    c.restore();
  }
  strips.set(sprite,sheet);
  return sheet;
}
