import type { BattleUnitView, BattleView, Point, Rect } from "../../battle-core/domain";
import type { LineOrder } from "../../battle-core/contact-line";

export interface FrontlineOverlay {
  readonly statuses: boolean;
  readonly orders: readonly (LineOrder & { id: number })[];
  readonly obstacles: readonly Rect[];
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

export function drawFrontlineOverlay(ctx: CanvasRenderingContext2D, pass: "ground" | "units", view: BattleView,
  overlay: FrontlineOverlay): void {
  ctx.save();
  if (pass === "ground") {
    ctx.fillStyle = "#332b28";
    ctx.strokeStyle = "#aa8971";
    ctx.lineWidth = 2;
    for (const wall of overlay.obstacles) {
      ctx.fillRect(wall.x, wall.y, wall.width, wall.height);
      ctx.strokeRect(wall.x, wall.y, wall.width, wall.height);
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
