import type { BattleUnitView, BattleView, Point, Rect, HighlandDefinition } from "../../battle-core/domain";
import type { LineOrder } from "../../battle-core/contact-line";

export interface FrontlineOverlay {
  readonly feedback?: boolean;
  readonly statuses: boolean;
  readonly mountedTrial?: boolean;
  readonly orders: readonly (LineOrder & { id: number })[];
  readonly obstacles: readonly Rect[];
  readonly highland?: Readonly<HighlandDefinition>;
  readonly tracks?: ReadonlyMap<number, readonly Point[]>;
}

const colors = ["#a5effd", "#ffbc8c"] as const;
const palette = { attacking: "#fb7771", support: "#b3ed86", waiting: "#c3c6cb", fill: "#ffe38d", wing: "#7cdfff" };

function marker(unit: BattleUnitView, order?: LineOrder): string {
  if (order?.role === "pike") return palette.support;
  if (order?.role === "fill") return palette.fill;
  if (order?.role === "extension") return palette.wing;
  if (order?.reengaging) return palette.wing;
  if (unit.state === "windingUp" || unit.state === "recovering" || unit.state === "engaging") return palette.attacking;
  return palette.waiting;
}

function drawPrototypeWeapon(ctx: CanvasRenderingContext2D, unit: BattleUnitView): void {
  if (!unit.meleeStyle) return;
  ctx.save();
  ctx.translate(unit.x, unit.y);
  ctx.rotate(unit.heading);
  ctx.lineJoin = "round";
  if (unit.meleeStyle === "shield") {
    ctx.beginPath();
    ctx.moveTo(-6, -7); ctx.lineTo(3, -7); ctx.lineTo(3, -2); ctx.lineTo(-1.5, 1); ctx.lineTo(-6, -2); ctx.closePath();
    ctx.fillStyle = unit.team === 0 ? "#446882" : "#934f45";
    ctx.strokeStyle = "#eed7a6";
    ctx.lineWidth = 1.4;
    ctx.fill(); ctx.stroke();
  } else {
    const blade = unit.meleeStyle === "pike" ? -17 : -8;
    ctx.beginPath(); ctx.moveTo(4, 5); ctx.lineTo(4, blade);
    ctx.strokeStyle = "#322d27"; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(4, blade + (unit.meleeStyle === "pike" ? 4 : 9)); ctx.lineTo(4, blade);
    ctx.strokeStyle = "#f5e7bd"; ctx.lineWidth = 1.35; ctx.stroke();
  }
  ctx.restore();
}

export function drawFrontlineOverlay(ctx: CanvasRenderingContext2D, pass: "ground" | "units", view: BattleView,
  overlay: FrontlineOverlay): void {
  ctx.save();
  if (pass === "ground") {
    if (overlay.highland) {
      const p = overlay.highland.platform;
      ctx.fillStyle = "#728969";
      ctx.fillRect(p.x,p.y,p.width,p.height);
      ctx.fillStyle = "#f8f4dd";
      ctx.font = "bold 16px system-ui";
      ctx.fillText("高地",p.x+12,p.y+24);
      for (const r of overlay.highland.ramps) {
        const sign = Math.sign(r.exit.y-r.entry.y);
        ctx.fillStyle = "#cfb688";
        ctx.fillRect(r.x,r.y,r.width,r.height);
        ctx.fillStyle = "#55452b";
        ctx.fillText(sign>0?"後坡入口":"正坡入口",r.x+4,r.entry.y+sign*6);
        for (let i=0;i<3;i++) {
          const x=r.x+r.width-17, y=r.entry.y+sign*i*14;
          ctx.beginPath();ctx.moveTo(x-7,y);ctx.lineTo(x,y+sign*6);ctx.lineTo(x+7,y);ctx.stroke();
        }
      }
      ctx.strokeStyle = "#ffdbc166";
      ctx.lineWidth = 1.6;
      for (const points of overlay.tracks?.values() ?? []) {
        ctx.beginPath();
        for (const p of points) ctx.lineTo(p.x,p.y);
        ctx.stroke();
      }
    }
    ctx.fillStyle = "#332b28";
    ctx.strokeStyle = "#aa8971";
    ctx.lineWidth = 2;
    for (const wall of overlay.obstacles) {
      ctx.fillRect(wall.x, wall.y, wall.width, wall.height);
      ctx.strokeRect(wall.x, wall.y, wall.width, wall.height);
    }
    if (view.setup.terrain === "bridge" && overlay.obstacles.length === 2) {
      const [first, second] = overlay.obstacles;
      const [west, east] = first.x < second.x ? [first, second] : [second, first];
      const left = west.x + west.width, width = east.x - left;
      if (width > 0 && west.y === east.y && west.height === east.height) {
        // Cover the legacy backdrop deck with the actual passable deck.
        ctx.fillStyle = "#a99b82";
        ctx.fillRect(left, west.y, width, west.height);
        ctx.fillStyle = "#8a7c69";
        for (let y = west.y + 16; y < west.y + west.height; y += 16)
          ctx.fillRect(left, y, width, 1);
        ctx.strokeStyle = "#665545";
        ctx.strokeRect(left, west.y, width, west.height);
      }
    }
  } else {
    const groups = new Map<string, { team: 0 | 1; number: number; x: number; y: number; edge: number; n: number; axis?: Point }>();
    const lookup = new Map(overlay.orders.map(o => [o.id, o]));
    const counts = [0, 0];
    for (const unit of view.store.units) {
      if (!unit.formationId) continue;
      const key = `${unit.team}:${unit.formationId}`;
      const g = groups.get(key) ?? { team: unit.team, number: ++counts[unit.team], x: 0, y: 0, edge: unit.y, n: 0 };
      groups.set(key, g);
      if (unit.hp <= 0) continue;
      drawPrototypeWeapon(ctx, unit);
      if (overlay.mountedTrial && unit.kind === "cavalry" && unit.chargeArmed && unit.moving) {
        ctx.save();
        ctx.translate(unit.x, unit.y);
        ctx.rotate(unit.heading);
        ctx.strokeStyle = "#ffdb91";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-6, -2); ctx.lineTo(-6, 7);
        ctx.moveTo(6, -2); ctx.lineTo(6, 7);
        ctx.stroke();
        ctx.restore();
      }
      g.x += unit.x;
      g.y += unit.y;
      g.edge = (unit.team === 0 ? Math.max : Math.min)(g.edge, unit.y);
      g.n++;
      if (!overlay.statuses) continue;
      const order = lookup.get(unit.id);
      g.axis ??= order?.planningAxis;
      ctx.fillStyle = marker(unit, order);
      ctx.fillRect(unit.x - 2.5, unit.y + unit.stats.radius, 5, 2);
      if (order?.reason && (order.idleSeconds ?? 0) >= 1) {
        ctx.font = "bold 8px system-ui";
        ctx.fillText(`#${unit.id}`, unit.x - 7, unit.y - unit.stats.radius);
      }
    }
    ctx.font = "bold 12px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const g of groups.values()) if (g.n) {
      const x = g.x / g.n, y = g.edge + (g.team === 0 ? 13 : -19);
      if (g.axis) {
        const origin = { x, y: g.y / g.n }, { x: ax, y: ay } = g.axis;
        const tip = { x: origin.x + ax * 31, y: origin.y + ay * 31 };
        ctx.strokeStyle = colors[g.team];
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(origin.x, origin.y); ctx.lineTo(tip.x, tip.y);
        ctx.lineTo(tip.x - ax * 7 - ay * 4, tip.y - ay * 7 + ax * 4);
        ctx.moveTo(tip.x, tip.y); ctx.lineTo(tip.x - ax * 7 + ay * 4, tip.y - ay * 7 - ax * 4);
        ctx.stroke();
      }
      ctx.fillStyle = "#202526";
      ctx.fillRect(x - 18, y - 7, 36, 14);
      ctx.fillStyle = colors[g.team];
      ctx.fillText(`${g.team === 0 ? "藍" : "紅"} ${g.number}`, x, y);
    }
  }
  ctx.restore();
}
