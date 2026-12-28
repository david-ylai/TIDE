import { isFoot, type CastleSize } from "./siege-config";

export const wallRange = { small: 1.10, normal: 1.15, large: 1.20 } as const;
export function coveredDamage(damage: number, from: "outsideFront" | "outsideSide" | "level" | "inside") {
  return damage * (from === "outsideFront" ? .7 : from === "outsideSide" ? .85 : 1);
}

const threat = {
  immediate: 110, landing: 100, builder: 95, engine: 90, landed: 90,
  climbing: 85, archer: 75, approach: 60, waitingHorse: 20
};
export interface WallTarget {
  id: number;
  hp: number;
  task: keyof typeof threat;
  distance: number;
  visible: boolean;
  // Melee legality includes a common surface and a clear gap to the target.
  inReach: boolean;
  atExit?: boolean;
}

export interface WallActor {
  id: number;
  kind: "infantry" | "spearman" | "archer" | "cavalry";
  defender: boolean;
  section?: string;
  range: number;
  damage: number;
  ready: boolean;
  engaged?: number;
  targets: readonly WallTarget[];
  stairs?: string;
  // Only reachable positions. Do not include the ladder's reserved landing spot.
  slots: readonly {
    id: string; section: string; rank: 1 | 2; travel: number;
    safe: boolean; shot: boolean; clearsExit?: boolean
  }[];
}

export type WallOrder =
  | { action: "shoot" | "melee" | "pursue"; target: number; strike: boolean }
  | { action: "move"; slot: string }
  | { action: "descend"; stairs: string }
  | { action: "hold" | "ground" | "seekLadder" | "evacuate" };

export function wallOrders(size: CastleSize, actors: readonly WallActor[],
  controlled: ReadonlySet<string>, collapsed: ReadonlySet<string>, gateOpen = false) {
  const orders = new Map<number,WallOrder>();
  const taken = new Set<string>();
  const pledged = new Map<number,number>();
  // Actors and targets use battle-wide IDs. Resolve the most constrained actors first.
  const sorted = [...actors].sort((a,b) =>
    Number(b.engaged !== undefined)-Number(a.engaged !== undefined) ||
    a.slots.length-b.slots.length || a.id-b.id);
  for (const a of sorted) {
    const decide = (): WallOrder => {
      const onWall = a.section !== undefined;
      if (onWall && collapsed.has(a.section!)) return {action:"evacuate"};
      if (a.kind === "cavalry" || (a.defender && a.kind !== "archer") ||
          (!onWall && (a.defender || isFoot(a.kind)))) return {action:"ground"};
      const bow = a.kind === "archer";
      const candidates = a.targets.filter(t => t.hp > 0 && t.visible);
      const close = candidates.filter(t => t.inReach).sort((x,y) =>
        Number(y.id === a.engaged)-Number(x.id === a.engaged) ||
        Number(!!y.atExit)-Number(!!x.atExit) || x.distance-y.distance || x.id-y.id);
      const attack = (t: WallTarget, action: "shoot" | "melee"): WallOrder => {
        if (a.ready) pledged.set(t.id,(pledged.get(t.id) ?? 0)+a.damage);
        return {action,target:t.id,strike:a.ready};
      };
      if (!bow && close.length) return attack(close[0],"melee");
      if (bow && !close.length) {
        const range = a.range * (onWall ? wallRange[size] : 1);
        const score = (t: WallTarget) => threat[t.task] + (t.atExit ? 15 : 0)
          - ((pledged.get(t.id) ?? 0) >= t.hp ? 200 : 0);
        const shot = candidates.filter(t => t.distance <= range).sort((x,y) =>
          score(y)-score(x) || x.distance-y.distance || x.id-y.id)[0];
        if (shot) return attack(shot,"shoot");
      }
      if (!onWall) {
        if (close.length) return attack(close[0],"melee");
        return {action:controlled.size ? "seekLadder" : "ground"};
      }
      const rank = a.kind === "infantry" ? 1 : 2;
      const scoreSlot = (s: WallActor["slots"][number]) =>
        (s.clearsExit ? 8 : 0) + (s.section === a.section ? 2 : 0) +
        (s.rank === rank ? 4 : 0) + (s.shot && bow ? 12 : 0);
      const slot = a.slots.filter(s => (gateOpen || bow || !controlled.has(a.section!) || s.section === a.section) &&
        !taken.has(s.id) && !collapsed.has(s.section) &&
        (!bow || (s.safe && (a.defender || controlled.has(s.section)) && (s.shot || close.length))))
        .sort((x,y) => scoreSlot(y)-scoreSlot(x) || x.travel-y.travel || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))[0];
      if (slot) {
        taken.add(slot.id);
        return {action:"move",slot:slot.id};
      }
      if (bow && close.length) {
        if (a.stairs) return {action:"descend",stairs:a.stairs};
        return attack(close[0],"melee");
      }
      // Reachable same-wall targets are supplied even if currently outside melee reach.
      if (!bow) {
        const next = candidates.sort((x,y) => Number(!!y.atExit)-Number(!!x.atExit) ||
          x.distance-y.distance || x.id-y.id)[0];
        if (next && (gateOpen || !controlled.has(a.section!))) return {action:"pursue",target:next.id,strike:false};
        if (a.stairs && gateOpen && controlled.has(a.section!)) return {action:"descend",stairs:a.stairs};
      }
      return {action:"hold"};
    };
    orders.set(a.id,decide());
  }
  return orders;
}
