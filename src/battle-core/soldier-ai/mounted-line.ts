import type { Point,Soldier } from "../domain";
import type { BattleTerrain } from "../terrain";
import type { SquadPosition } from "../squad-tactics";

export interface MountedLine {
  readonly forward: Point;
  readonly slots: ReadonlyMap<number, Point>;
  readonly at: number;
}

const projection=(a:Point,b:Point,axis:Point)=>(a.x-b.x)*axis.x+(a.y-b.y)*axis.y;

export function crowdedChargeFront(living: readonly Soldier[], center: Point, forward: Point,
  enemies: readonly SquadPosition[], edge: number, terrain: BattleTerrain): boolean {
  const radius = Math.max(...living.map(u => u.stats.radius));
  const side = { x: forward.y, y: -forward.x };
  const shoulder = Math.max(...living.map(u => Math.abs(projection(u, center, side)))) + radius * 10;
  const formations = new Set<string | number>();
  for (const { squad, living: foes } of enemies) {
    const local = foes.filter(v => {
      const depth = projection(v, center, forward);
      return depth >= 0 && depth <= edge + 6 * radius && Math.abs(projection(v, center, side)) <= shoulder;
    });
    if (local.length < Math.min(3, foes.length) ||
        !local.some(v => terrain.canMove(center, v, radius))) continue;
    formations.add(squad.regimentId ?? squad.id);
  }
  return formations.size >= 3;
}

/** Capture stable lateral lanes once; moving enemies cannot reshuffle the riders every tick. */
export function lineFor(living:readonly Soldier[], center:Point, forward:Point, enemy:readonly Soldier[],
  terrain:BattleTerrain, time:number):MountedLine | undefined {
  const radius=Math.max(...living.map(u=>u.stats.radius));
  const side={x:forward.y,y:-forward.x};
  const front=Math.min(...enemy.map(u=>projection(u,center,forward)));
  const edge=enemy.filter(u=>projection(u,center,forward)<front+radius*5);
  if(!edge.length) return undefined;
  const onSide=edge.map(u=>projection(u,center,side));
  const span=Math.max(...onSide)-Math.min(...onSide);
  const pitch=radius*2.05;
  const width=Math.min(living.length*pitch,span+radius*6);
  const columns=Math.min(living.length,Math.max(1,Math.floor(width/pitch)));
  if(columns<2) return undefined;
  const step=Math.max(radius*2,Math.min(front,radius*12));
  if(!terrain.canMove(center,{x:center.x+forward.x*step,y:center.y+forward.y*step},
    (columns-1)*pitch/2+radius)) return undefined;
  const ranks=living.slice().sort((a,b)=>projection(b,center,forward)-projection(a,center,forward)||a.id-b.id);
  const slots=new Map<number,Point>();
  // In a broad lane a single row is possible. In narrower fronts a later
  // rank retains its depth and can use newly released space, not a teammate's body.
  for(let i=0;i<ranks.length;i+=columns) {
    const row=ranks.slice(i,i+columns).sort((a,b)=>projection(a,center,side)-projection(b,center,side)||a.id-b.id);
    row.forEach((u,j)=>slots.set(u.id,{x:(j-(row.length-1)/2)*pitch,y:-Math.floor(i/columns)*pitch}));
  }
  const mean=[...slots.values()].reduce((n,p)=>n+p.y,0)/living.length;
  for(const p of slots.values())p.y-=mean;
  return {forward,slots,at:time};
}

export function lineOffsets(line:MountedLine, wedge:ReadonlyMap<number,Point>, time:number,
  speed:number, radius:number):Map<number,Point> {
  const side={x:line.forward.y,y:-line.forward.x};
  const blend=Math.min(1,(time-line.at)*speed/(radius*6));
  return new Map([...wedge].map(([id,a])=>{
    const b=line.slots.get(id);
    return [id,b ? {
      x:a.x+(b.x*side.x+b.y*line.forward.x-a.x)*blend,
      y:a.y+(b.x*side.y+b.y*line.forward.y-a.y)*blend,
    } : a];
  }));
}
