import type { BattleEventPage } from "../../battle-core/event-window";
import type { BattleView, Point } from "../../battle-core/domain";

type Cue = Readonly<Point> & { kind: "windup"|"arrow"|"hit"|"shield"|"brace"|"charge"|"death"; time: number; sourceId: number|null; targetId: number|null; heading?:number };
const capacity = 192;
const lifetime = .45;

/** Disposable visual cues only. Never stores mutable simulation units. */
export class TrialFeedback {
  private session = "";
  private sequence = 0;
  private enabled = true;
  private settled = false;
  private cues: Cue[] = [];
  dropped = 0;

  get count() { return this.cues.length; }
  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled) this.cues = [];
  }
  consume(page: BattleEventPage) {
    if (this.session !== page.cursor.sessionId) {
      this.session = page.cursor.sessionId;
      this.sequence = 0;
      this.cues = [];
      this.dropped = 0;
      this.settled = false;
    }
    this.dropped += page.dropped;
    for (const event of page.events) {
      if (event.sessionId !== this.session || event.sequence <= this.sequence) continue;
      this.sequence = event.sequence;
      if (event.type === "battleSettled") { this.settled = true; this.cues = []; continue; }
      if (!this.enabled) continue;
      const kind = event.type === "attackStarted" ? "windup" :
        event.type === "shieldBlocked" ? "shield" :
        event.type === "projectileLaunched" ? "arrow" :
        event.type === "chargeBlocked" ? "brace" :
        event.type === "death" ? "death" :
        event.type === "damage" && event.amount > 0 ? event.observation?.charge ? "charge" : "hit" : undefined;
      if (!kind) continue;
      if (this.cues.length === capacity) { this.cues.shift(); this.dropped++; }
      this.cues.push({kind,time:event.time,sourceId:event.sourceId,targetId:event.targetId,...event.position,
        ...(event.type==="shieldBlocked"?{heading:event.heading}:{})});
    }
  }
  draw(ctx: CanvasRenderingContext2D, view: BattleView, enabled: boolean) {
    this.setEnabled(enabled);
    if (!enabled) return;
    // At settlement, do not leave the last impact permanently glowing.
    if (this.settled) { this.cues = []; return; }
    this.cues = this.cues.filter(cue => view.time - cue.time < lifetime);
    const units = new Map(view.store.units.map(unit=>[unit.id,unit]));
    ctx.save();
    for (const original of this.cues) {
      const origin = original.kind === "arrow" && original.sourceId !== null ? units.get(original.sourceId) : undefined;
      const cue = origin ? {...original,x:origin.x,y:origin.y} : original;
      const age = Math.max(0,view.time-cue.time), progress = age/lifetime;
      const shieldHit = cue.kind === "shield";
      ctx.globalAlpha = (1-progress) * .85;
      ctx.strokeStyle = cue.kind === "death" ? "#332a26" : cue.kind === "charge" ? "#ffd479" :
        cue.kind === "brace" ? "#b7e8f4" : shieldHit ? "#9cdefa" : "#fff4da";
      ctx.lineWidth = cue.kind === "charge" ? 3 : 1.5;
      const radius = cue.kind === "charge" ? 7 + progress*18 : 3 + progress*5;
      ctx.beginPath();
      if (cue.kind === "death") {
        ctx.moveTo(cue.x-3,cue.y-3);ctx.lineTo(cue.x+3,cue.y+3);
        ctx.moveTo(cue.x+3,cue.y-3);ctx.lineTo(cue.x-3,cue.y+3);
      } else if (cue.kind === "arrow") {
        ctx.moveTo(cue.x-3,cue.y);ctx.lineTo(cue.x+3,cue.y);
      } else {
        const forward=(cue.heading??0)-Math.PI/2;
        ctx.arc(cue.x,cue.y,radius,shieldHit?forward-.8:0,shieldHit?forward+.8:Math.PI*2);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}
