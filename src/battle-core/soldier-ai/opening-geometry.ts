import type { Point, Soldier } from "../domain";
import { segmentDistance } from "../contact-space";
import { projection as dot, frontageDistance as distance } from "../frontage-windows";
import { openingRules, soldierTickRate } from "./ai-config";

export const roleOf=(u:Soldier)=>u.kind==="cavalry" ?
  (!u.chargeSpent && u.chargeArmed ? "gallop" : "mounted") :
  u.kind==="spearman" ? "pike" : u.meleeStyle==="shield" ? "shield" : "sword";
export const minWidth=(u:Soldier)=>openingRules[roleOf(u)][0]*2*u.stats.radius;
export const depthLimit=(u:Soldier,supported:boolean)=>openingRules[roleOf(u)][supported?2:1]*2*u.stats.radius;
export const across=(f:Point)=>({x:-f.y,y:f.x});
export const pointAt=(f:Point,x:number,y:number)=>({x:f.x*y-f.y*x,y:f.y*y+f.x*x});

export function dispatchLimit(available:number,ratio:number,contact:number) {
  const fraction=ratio<.75 ? .15 : ratio<1 ? .30 : ratio<1.5 ? .55 : ratio<=2 ? .75 : .95;
  if(contact<=0 || available<=0) return 0;
  if(contact<.5) return ratio>=1 && available>=3 ? 1 : 0;
  return Math.min(available,Math.floor(available*fraction*(contact<.75 ? .5 : 1)+.5));
}

export type Lane={entry:Point;exit:Point;radius:number};
export function overlap(a:Lane,b:Lane) {
  const {entry:p,exit:q}=a,{entry:r,exit:s}=b;
  const turn=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  if(turn(p,q,r)*turn(p,q,s)<0 && turn(r,s,p)*turn(r,s,q)<0) return true;
  return Math.min(segmentDistance(p,q,r),segmentDistance(p,q,s),
    segmentDistance(r,s,p),segmentDistance(r,s,q))<a.radius+b.radius-1e-6;
}

// Project every body intersecting the full depth of the proposed passage.
// A second rank or a larger body can narrow a visibly wide first row.
export interface Opening {
  left:number; right:number; front:number; back:number; closing:number; leftSpeed:number; rightSpeed:number;
  a:Soldier; b:Soldier;
}
export function openings(foes:readonly Soldier[],f:Point,size:number) {
  const side=across(f),front=Math.min(...foes.map(v=>dot(v,f)));
  const band=foes.filter(v=>dot(v,f)-v.stats.radius<=front+size*1.5)
    .sort((a,b)=>dot(a,side)-a.stats.radius-dot(b,side)+b.stats.radius || a.id-b.id);
  const gaps:Opening[]=[];
  let a=band[0];
  const speed=(v:Soldier)=>((v.x-v.prevX)*side.x+(v.y-v.prevY)*side.y)*soldierTickRate;
  for(const b of band.slice(1)) {
    const left=dot(a,side)+a.stats.radius,right=dot(b,side)-b.stats.radius;
    if(right>left && right-left<=size*8) gaps.push({a,b,left,right,front,
      back:Math.max(dot(a,f),dot(b,f)),closing:Math.max(0,speed(a)-speed(b)),leftSpeed:speed(a),rightSpeed:speed(b)});
    if(dot(b,side)+b.stats.radius>left) a=b;
  }
  return gaps;
}

export function laneFits(u:Soldier,g:Opening,lateral:number,entry:Point,exit:Point,speed:number) {
  const half=minWidth(u)/2;
  if(speed<=0 || lateral-g.left<half-1e-6 || g.right-lateral<half-1e-6) return false;
  const eta=(distance(u,entry)+distance(entry,exit))/speed;
  return g.right-g.left-g.closing*eta>=half*2-1e-6 &&
    lateral-g.left-g.leftSpeed*eta>=half-1e-6 && g.right+g.rightSpeed*eta-lateral>=half-1e-6;
}

export function wingScore(travel:number,space:number,traffic:number,threat:number,riders:number) {
  const unit=(value:number)=>Math.max(0,Math.min(1,value));
  return .25*(1-unit(travel))+.25*unit(space)+.20*(1-unit(traffic))+
    .15*(1-unit(threat))+.15*(1-unit(riders));
}

// Bearing is relative to the opponent's local face, not a world axis.
export function sector(p:Point,enemy:Point,f:Point) {
  const d=distance(p,enemy)||1;
  const angle=Math.acos(Math.max(-1,Math.min(1,(dot(enemy,f)-dot(p,f))/d)));
  return Math.min(4,Math.round(angle/(Math.PI/4)));
}
