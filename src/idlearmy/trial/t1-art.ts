import { thrustStrip } from "./thrust";
import type { BattleUnitView } from "../../battle-core/domain";
import { t1TrialArt, trialVisuals } from "../../data/unit-visuals";
import { SpriteAtlas } from "../../rendering/sprite-atlas";
import type { UnitAnimationState } from "../../rendering/unit-visual-definition";
import { kinds, type Kind } from "./contracts";

export function pose(u: BattleUnitView, time: number, step: number): [UnitAnimationState, number] {
  if (u.hp <= 0) return ["death", Math.min(11, Math.floor(Math.max(0,time-u.deathAt)*10))];
  const age = time - u.attackStarted;
  const windup = Math.max(u.stats.windup, (u.castUntil ?? 0) - u.attackStarted);
  const impact = Math.max(step, Math.ceil(windup/step-1e-9)*step);
  const recovery = Math.min(.32, Math.max(step, u.stats.interval-impact));
  // Each sheet places contact/release at frame five; the game clock owns the hit.
  if (u.attackStarted >= 0 && age >= 0 && age < impact+recovery) {
    return ["attack", age < impact-1e-8 ? Math.floor(5*age/impact) :
      Math.min(11,5+Math.floor(Math.max(0,age-impact)*7/recovery))];
  }
  if (time < u.hitUntil) return ["hit", Math.max(0, 7-Math.floor((u.hitUntil-time)*36))];
  const cycle = u.moving ? (u.walkDistance ?? time*30)/(u.stats.radius*5.5) : time/2;
  return [u.moving ? "walk" : "idle", Math.floor(((cycle+u.id*.137)%1)*12)];
}

export class TrialSprites {
  private readonly officer = new SpriteAtlas(trialVisuals("officer"));
  private readonly soldier = new SpriteAtlas(trialVisuals("soldier"));
  loaded = false;
  readonly ready = Promise.all([this.officer.loadAll(),this.soldier.loadAll()]).then(() => {this.loaded=true});
  private sprite(kind: Kind, officer: boolean, enemy: boolean) {
    return (officer ? this.officer : this.soldier).getSprite(t1TrialArt[kind].id,0,enemy?"enemy":"player");
  }
  parade(ctx:CanvasRenderingContext2D,kind:Kind,leader:boolean,enemy:boolean,height:number){
    const sprite=this.sprite(kind,leader,enemy);
    if(!sprite||!this.loaded)return false;
    const {frameWidth:r,anchorY}=sprite.asset;
    const size=height*t1TrialArt[kind].width/20;
    ctx.drawImage(sprite.image,0,0,r,r,-size/2,-size*anchorY,size,size);
    return true;
  }
  token(kind: Kind, enemy: boolean): string | undefined {
    const sprite = this.sprite(kind,true,enemy);
    if (!sprite) return;
    const {src,anchorY} = sprite.asset;
    const size = t1TrialArt[kind].width * (kind==="cavalry"?1.36:1.85);
    return `<svg data-t1="${kind}" x="${-size/2}" y="${-size*anchorY}" width="${size}" height="${size}" overflow="hidden"><image href="${src}" width="${size*12}" height="${size*5}"/></svg>`;
  }
  draw(ctx:CanvasRenderingContext2D,u:BattleUnitView,time:number,step:number):boolean {
    if (u.visualTier!==1 || u.role==="hero") return false;
    const kind = kinds.find(k=>k===u.archetypeId);
    if (!kind) return false;
    const officer=u.role==="officer",enemy=u.team===1;
    const sprite=this.sprite(kind,officer,enemy);
    if (!sprite) return false;
    const [state,frame]=pose(u,time,step);
    const {frameWidth:r,animations,anchorY}=sprite.asset;
    const size=t1TrialArt[kind].width*(officer?1.25:1);
    const dir=Math.cos(u.heading);
    if ((enemy?dir:-dir)>.05)ctx.scale(-1,1);
    if (state==="death")ctx.globalAlpha*=Math.min(1,Math.max(0,(1.75-time+u.deathAt)/.58));
    ctx.fillStyle="#1a19234d";
    ctx.beginPath();ctx.ellipse(.8,.35,kind==="cavalry"?10:4.6,2.1,0,0,Math.PI*2);ctx.fill();
    if(state==="attack" && (kind==="spearman"||kind==="cavalry")){
      const strip=thrustStrip(sprite,kind==="cavalry",enemy);
      if(strip){
        const w=strip.width/12, extra=size*(w-r)/r;
        ctx.drawImage(strip,frame*w,0,w,r,-size/2-(enemy?extra:0),-size*anchorY,size+extra,size);
        return true;
      }
    }
    ctx.drawImage(sprite.image,frame*r,animations[state].row*r,r,r,-size/2,-size*anchorY,size,size);
    return true;
  }
}
let cached:TrialSprites|undefined;
export function trialSprites(){return cached??=new TrialSprites()}
