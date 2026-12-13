import type { Point, Soldier, Squad } from "./domain";
import type { SquadPosition } from "./squad-tactics";
import type { BattleTerrain } from "./terrain";
import type { SpatialIndex } from "./spatial-index";
import type { SoldierStore } from "./soldier-store";
import type { FormationCommandPlanner, RegimentCommand } from "./regiment-formation";
import type { createLocalTargeting } from "./local-targeting";
import type { BattleRules } from "./rules";
import type { DecisionSchedule } from "./decision-schedule";
import { TerrainMarch } from "./terrain-march";
import { HighlandBows } from "./highland-bows";

export interface AssaultRoute {
  points: Point[];
  target: number;
  laneScale?: number;
  goals?: ReadonlyMap<number,Point>;
}

export function createHighlandTactics(
  rules: BattleRules,
  localTargeting: ReturnType<typeof createLocalTargeting>,
) {
  const { balance: B } = rules;
  const { meleeApproach } = localTargeting;
  const marches = new WeakMap<BattleTerrain,TerrainMarch>();
  const bows = new WeakMap<BattleTerrain,HighlandBows>();
  function bowPlan(terrain:BattleTerrain) {
    let planner=bows.get(terrain);
    if(!planner) bows.set(terrain,planner=new HighlandBows());
    return planner;
  }

  function planHighlandRoutes(
    positions: readonly SquadPosition[],
    terrain: BattleTerrain,
    commands?: ReadonlyMap<string, RegimentCommand>,
    decisions?: DecisionSchedule,
    dt = 1 / B.hz,
    time = 0,
    index?: SpatialIndex,
  ): Map<number, AssaultRoute> {
    const result = new Map<number, AssaultRoute>();
    if (!terrain.highland) return result;
    const groups = new Map<string, SquadPosition[]>();
    for (const p of positions) {
      if (p.squad.holdArea || p.living.every((u) => u.garrison)) continue;
      const key = `${p.squad.team}:${p.squad.regimentId ?? p.squad.id}`;
      const list = groups.get(key) ?? [];
      list.push(p);
      groups.set(key, list);
    }
    const claims = new Map<number, number>();
    for (const [key, group] of groups) {
      const units = group.flatMap((p) => p.living.filter((u) => !u.garrison));
      if (!units.length) continue;
      const x = units.reduce((n, u) => n + u.x, 0) / units.length,
        y = units.reduce((n, u) => n + u.y, 0) / units.length;
      const candidates = positions.filter(
        (p) => p.squad.team !== group[0].squad.team,
      );
      if (!candidates.length) continue;
      const command = group[0].squad.regimentId
        ? commands?.get(group[0].squad.regimentId)
        : undefined;
      const enemy =
        candidates.find((p) => p.squad.id === command?.targetSquad) ??
        candidates.reduce((best, p) => {
          const cost = (q: SquadPosition) =>
            Math.hypot(q.x - x, q.y - y) + (claims.get(q.squad.id) ?? 0) * 40;
          return cost(p) < cost(best) ? p : best;
        });
      claims.set(enemy.squad.id, (claims.get(enemy.squad.id) ?? 0) + 1);
      const target = enemy.living[0];
      let destination: Point = { x: target.x, y: target.y };
      if(rules.highlandBowAscent && index && group.length===1 && group[0].squad.kind==="archer") {
        let march=marches.get(terrain);
        if(!march)marches.set(terrain,march=new TerrainMarch());
        const {aim,shooting}=bowPlan(terrain).advance(group[0],candidates,terrain,index,march,time,decisions);
        const goals=aim?.route && aim.spot && aim.target ?
          march.goals(group[0],aim.target.squad,aim.spot,terrain,dt,time,decisions,false,{route:aim.route,shooting}) :
          new Map<number,Point>();
        result.set(group[0].squad.id,{target:aim?.target?.id??-1,points:[],goals});
        continue;
      }
      if (rules.highlandBowReengage && group.length===1 && group[0].squad.kind==="archer") {
        let march=marches.get(terrain);
        if(!march)marches.set(terrain,march=new TerrainMarch());
        const aim=bowPlan(terrain).ground(group[0],candidates,terrain,time);
        const goals=aim.spot && aim.target ?
          march.goals(group[0],aim.target.squad,aim.spot,terrain,dt,time,decisions) : new Map<number,Point>();
        result.set(group[0].squad.id,{target:aim.target?.id??-1,points:[],goals});
        continue;
      }
      if (rules.terrainMarch && command && group.length === 1 && group[0].squad.kind === "archer" &&
          terrain.elevation(target) >= terrain.highland.height*.95) {
        let march = marches.get(terrain);
        if (!march) marches.set(terrain,march=new TerrainMarch());
        const center={x,y}, reach=Math.min(...units.map(u=>terrain.attackRange(u)));
        const normal=Math.atan2(y-target.y,x-target.x);
        const clearance=Math.max(...units.map(u=>Math.abs(u.slotX)+u.stats.radius));
        const ground=[0,1,-1,2,-2,3,-3,4,-4,5,-5,6].flatMap(turn=>[.78,.92,.62].map(f=>{
          const a=normal+turn*Math.PI/6;
          return {x:target.x+Math.cos(a)*reach*f,y:target.y+Math.sin(a)*reach*f};
        })).filter(p=>terrain.elevation(p)===0 && terrain.isFree(p,clearance) &&
          terrain.canArrowTravel(p,target))
          .sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y));
        const spot=ground.find(p=>terrain.canMove(center,p,clearance)) ?? ground[0];
        // Bows never choose an uphill march just because the opposing unit is on a platform.
        const goals=spot?march.goals(group[0],enemy.squad.id,spot,terrain,dt,time,decisions):new Map<number,Point>();
        result.set(group[0].squad.id,{points:[],target:target.id,goals});
        continue;
      }
      if (
        group[0].squad.kind === "archer" &&
        enemy.living.some((u) => u.garrison) &&
        !units.some((u) =>
          enemy.living.some((v) => terrain.canAttack(u, v, true)),
        )
      ) {
        const reach = terrain.attackRange(units[0]) * 0.85;
        const firing = [
          0,
          -Math.PI / 4,
          Math.PI / 4,
          -Math.PI / 2,
          Math.PI / 2,
          Math.PI,
        ]
          .map((angle) => ({
            x: target.x + Math.sin(angle) * reach,
            y: target.y + Math.cos(angle) * reach,
          }))
          .filter(
            (p) =>
              terrain.elevation(p) < 0.1 &&
              terrain.isFree(p, 16) &&
              terrain.canAttack(p, target, true),
          )
          .sort(
            (a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y),
          )[0];
        // Reposition on the ground for a clear lob instead of routing the entire bow regiment uphill.
        const ramp = terrain.highland.ramps[0];
        destination = firing ?? { x: ramp.entry.x, y: ramp.entry.y };
      }
      if (
        group[0].squad.kind === "archer" &&
        terrain.canAttack({ x, y }, target, true)
      ) {
        const d = Math.hypot(target.x - x, target.y - y) || 1;
        const reach = terrain.attackRange({ ...units[0], x, y }) * 0.85;
        destination = {
          x: target.x + ((x - target.x) / d) * Math.min(d, reach),
          y: target.y + ((y - target.y) / d) * Math.min(d, reach),
        };
      }
      // A nearby soldier below a cliff can be farther away by road than a soldier
      // already on the platform. Keep an entrance/exit in the shared tail route.
      const destinationAbove = terrain.elevation(destination) >= 0.95;
      const opposite = units.filter(
        (u) => terrain.elevation(u) >= 0.95 !== destinationAbove,
      );
      const tails = opposite.length ? opposite : units;
      const from = tails.reduce((best, u) =>
        Math.hypot(u.x - destination.x, u.y - destination.y) >
        Math.hypot(best.x - destination.x, best.y - destination.y)
          ? u
          : best,
      );
      const assault = rules.rampAssault && destinationAbove && group[0].squad.kind !== "archer";
      if (rules.terrainMarch && assault && command && group.length === 1) {
        let march = marches.get(terrain);
        if (!march) marches.set(terrain,march=new TerrainMarch());
        const approach = terrain.highland.ramps
          .slice().sort((a,b)=>Math.hypot(a.exit.x-target.x,a.exit.y-target.y)-
            Math.hypot(b.exit.x-target.x,b.exit.y-target.y))[0].exit;
        const gap=Math.hypot(approach.x-target.x,approach.y-target.y)||1;
        const stop=Math.min(gap,units[0].stats.range+target.stats.radius-1);
        const staging={x:target.x+(approach.x-target.x)*stop/gap,y:target.y+(approach.y-target.y)*stop/gap};
        const goals=march.goals(group[0],enemy.squad.id,staging,terrain,dt,time,decisions);
        result.set(group[0].squad.id,{points:[],target:target.id,goals});
        continue;
      }
      const radius = Math.max(...units.map(u => u.stats.radius));
      const span = Math.max(radius, ...units.map(u => Math.abs(u.slotX)));
      const clearance = assault ? Math.max(radius, Math.min(span + radius + 2,
        ...terrain.highland.ramps.map(r => r.width / 2 - 2))) : 16;
      const points = terrain.navigation.route(
        `${key}:${enemy.squad.id}`,
        from,
        destination,
        clearance,
        decisions,
        decisions?.throttled("pathPlanning") ? target.id : undefined,
      );
      for (const p of group)
        result.set(p.squad.id, { points, target: target.id,
          ...(assault ? { laneScale: Math.min(1,(clearance-radius)/span) } : {}) });
    }
    return result;
  }

  /** Terrain-specific goals use the ordinary movement, spatial queries and combat system. */
  function highlandIntent(
    unit: Soldier,
    route: AssaultRoute | undefined,
    terrain: BattleTerrain,
    index: SpatialIndex,
    store: SoldierStore,
    heroAnchor: Point,
    regiments?: FormationCommandPlanner,
    marchingSlot?: Point,
    decisions?: DecisionSchedule,
    hold?: Squad["holdArea"],
    time = 0,
  ): { destination?: Point; engaging?: boolean } {
    if (unit.attackAt >= 0) {
      if (rules.rangedLine && unit.kind === "archer" || (store.get(unit.attackTarget)?.hp ?? 0) > 0) return {};
      unit.attackAt = -1;
      unit.attackTarget = -1;
    }
    const range = terrain.attackRange(unit);
    const ranged = unit.kind === "archer";
    let target: Soldier | undefined,
      distance = Infinity;
    let refresh = decisions?.due("targeting") ?? true;
    const inside=(at: Point, margin = 0)=>!hold || Math.hypot(at.x-hold.center.x,at.y-hold.center.y)<=hold.radius-margin;
    if ((!refresh || rules.engagement === "v1" || ranged && rules.highlandBowAscent) && unit.target >= 0) {
      const locked = store.get(unit.target);
      if (locked && locked.hp > 0 && inside(locked) && terrain.canAttack(unit, locked, ranged)) {
        const d = Math.hypot(locked.x - unit.x, locked.y - unit.y);
        const legal = ranged
          ? d <= range + locked.stats.radius
          : d <= B.localEngage + locked.stats.radius &&
            ((rules.engagement === "v1" && d <= range + locked.stats.radius) ||
              terrain.canMove(unit, meleeApproach(unit, locked, range), unit.stats.radius));
        if (legal && (!refresh || d <= range + locked.stats.radius)) {
          target = locked;
          distance = d;
        }
      }
      refresh = !target;
    }
    if (refresh) {
      decisions?.record("targeting");
      const nearby = index.nearby(
        unit.x,
        unit.y,
        ranged ? range + B.steeringQueryPadding : B.localEngage,
        unit.team === 0 ? 1 : 0,
      );
      for (const candidate of nearby) {
        if (candidate.hp <= 0 || !inside(candidate) || !terrain.canAttack(unit, candidate, ranged)) continue;
        const d = Math.hypot(candidate.x - unit.x, candidate.y - unit.y);
        if (
          d < distance &&
          (ranged
            ? d <= range + candidate.stats.radius
            : (rules.engagement === "v1" && d <= range + candidate.stats.radius) ||
              terrain.canMove(unit, meleeApproach(unit, candidate, range), unit.stats.radius))
        ) {
          target = candidate;
          distance = d;
        }
      }
      index.changeTarget(unit, target?.id ?? -1);
    }
    if (target && distance <= range + target.stats.radius) {
      unit.facing = Math.atan2(target.x - unit.x, unit.y - target.y);
      if (!rules.rangedLine && unit.kind === "archer" && distance < 40) {
        const d = distance || 1,
          p = {
            x: unit.x + ((unit.x - target.x) / d) * 20,
            y: unit.y + ((unit.y - target.y) / d) * 20,
          };
        const inside =
          !unit.garrison || terrain.elevation(p) === terrain.highland!.height;
        if (inside && terrain.canMove(unit, p, unit.stats.radius)) {
          unit.movementIntent = "repositioning";
          return { destination: p };
        }
      }
      unit.stuck = undefined;
      return {};
    }
    if (unit.garrison) {
      if(rules.highlandBowReengage && ranged && terrain.elevation(unit)===terrain.highland!.height) {
        const destination=bowPlan(terrain).relocate(unit,terrain,index,time,rules.highlandBowAscent);
        if(destination) unit.movementIntent="repositioning";
        return {destination};
      }
      if (
        Math.hypot(unit.x - unit.garrison.home.x, unit.y - unit.garrison.home.y) >
        12
      ) {
        unit.movementIntent = "repositioning";
        return { destination: unit.garrison.home };
      }
      return {};
    }
    if(hold) {
      const destination=target&&!ranged?meleeApproach(unit,target,range):{
        x:hold.center.x+unit.slotX,y:hold.center.y+unit.slotY,
      };
      if(inside(destination,unit.stats.radius) && terrain.canMove(unit,destination,unit.stats.radius)) {
        unit.movementIntent=target?"engaging":"repositioning";
        return {destination,engaging:!!target};
      }
      return {};
    }
    const command = unit.regimentId && regiments?.commands.get(unit.regimentId);
    const offset = command && command.squadOffsets.get(unit.squad);
    const slot =
      marchingSlot ??
      (command && offset
        ? {
            x: command.center.x + offset.x + unit.slotX,
            y: command.center.y + offset.y + unit.slotY,
          }
        : unit);
    if (
      target &&
      unit.kind !== "archer" &&
      (!regiments || regiments.allowsPursuit(unit, target, slot))
    ) {
      unit.movementIntent = "engaging";
      return { destination: meleeApproach(unit, target, range), engaging: true };
    }
    if (unit.hero) {
      unit.movementIntent = "marching";
      return {
        destination: terrain.waypoint(unit, heroAnchor, unit.stats.radius),
      };
    }
    if (route?.goals) {
      unit.movementIntent = "marching";
      const waypoint=route.goals.get(unit.id);
      const lane=rules.highlandBowAscent&&ranged ? bowPlan(terrain).settleLane(unit,waypoint,terrain,index,time) : undefined;
      return { destination: lane??waypoint, engaging: true };
    }
    if (route?.laneScale !== undefined && route.points.length) {
      // Follow the last visible leg of the shared route. A reachable old slot
      // on the wrong side of a cliff must not supersede that leg.
      for (let i = route.points.length - 1; i > 0; i--) {
        const p = route.points[i];
        const destination = { x: p.x + unit.slotX * route.laneScale, y: p.y };
        if (!terrain.canMove(unit, destination, unit.stats.radius)) continue;
        unit.movementIntent = "marching";
        return { destination, engaging: true };
      }
    }
    if (marchingSlot && terrain.canMove(unit, marchingSlot, unit.stats.radius)) {
      unit.movementIntent = "marching";
      return { destination: marchingSlot };
    }
    if (route?.points.length) {
      const goal = terrain.navigation.waypoint(
        unit,
        route.points,
        unit.stats.radius,
      );
      const spaced = {
        x:
          goal.x +
          Math.max(-24, Math.min(24, unit.slotX + (offset ? offset.x : 0))),
        y:
          goal.y +
          Math.max(-24, Math.min(24, unit.slotY + (offset ? offset.y : 0))),
      };
      unit.movementIntent = "repositioning";
      return {
        destination: terrain.canMove(unit, spaced, unit.stats.radius)
          ? spaced
          : goal,
        engaging: true,
      };
    }
    return {};
  }

  return { planHighlandRoutes, highlandIntent };
}
