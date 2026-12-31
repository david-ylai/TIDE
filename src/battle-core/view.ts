import type {
  BattleView,
  BattleImpactView,
  Impact,
  Soldier,
  BattleUnitView,
  UnitStats,
} from "./domain";
import { spearHeading } from "./soldier-ai/spear-heading";
import type { BattleSimulation, SimulationDeployment } from "./simulation";

function readonlyFields<T extends object, K extends keyof T>(
  source: T,
  keys: readonly K[],
): Readonly<Pick<T, K>> {
  const view = {};
  for (const key of keys)
    Object.defineProperty(view, key, {
      enumerable: true,
      get: () => source[key],
    });
  return Object.freeze(view) as Readonly<Pick<T, K>>;
}
class VisualStats implements Readonly<UnitStats> {
  readonly #source: UnitStats;
  constructor(source: UnitStats) {
    this.#source = source;
    Object.freeze(this);
  }
  get hp() {
    return this.#source.hp;
  }
  get armor() {
    return this.#source.armor;
  }
  get damage() {
    return this.#source.damage;
  }
  get speed() {
    return this.#source.speed;
  }
  get range() {
    return this.#source.range;
  }
  get radius() {
    return this.#source.radius;
  }
  get interval() {
    return this.#source.interval;
  }
  get windup() {
    return this.#source.windup;
  }
}
class VisualSoldier implements BattleUnitView {
  get archetypeId() { return this.#source.archetypeId; }
  readonly #source: Soldier;
  readonly stats: Readonly<UnitStats>;
  readonly #spear?: (unit: Soldier) => number;
  constructor(source: Soldier, private readonly steadyCourse:boolean, spear?: (unit: Soldier) => number) {
    if (source.kind === "spearman") this.#spear = spear;
    this.#source = source;
    this.stats = new VisualStats(source.stats);
    Object.freeze(this);
  }
  get id() {
    return this.#source.id;
  }
  get armyId() {
    return this.#source.armyId;
  }
  get formationId() {
    return this.#source.formationId;
  }
  get role() {
    return this.#source.role ?? (this.#source.hero ? "hero" : this.#source.leader ? "officer" : "soldier");
  }
  get kind() {
    return this.#source.kind;
  }
  get meleeStyle() {
    return this.#source.meleeStyle;
  }
  get chargeArmed() {
    return this.#source.chargeArmed;
  }
  get team() {
    return this.#source.team;
  }
  get hero() {
    return this.#source.hero;
  }
  get leader() {
    return this.#source.leader;
  }
  get regimentId() {
    return this.#source.regimentId;
  }
  get x() {
    return this.#source.x;
  }
  get y() {
    return this.#source.y;
  }
  get hp() {
    return this.#source.hp;
  }
  get heading() {
    const u=this.#source;
    if (this.#spear) return this.#spear(u);
    // Display the marching spear along the intended step. Heading remains
    // turn-limited in combat, including brace, thrust and interception.
    if(this.steadyCourse && u.kind==="spearman" && u.moving && u.hp>0 && u.attackAt<0 && u.intendedTravel){
      const {x,y}=u.intendedTravel;
      if(Math.abs(y)>.15)return Math.atan2(x,-y);
    }
    return u.heading;
  }
  get hitUntil() {
    return this.#source.hitUntil;
  }
  get attackStarted() {
    return this.#source.attackStarted;
  }
  get castUntil() {
    return this.#source.castUntil;
  }
  get deathAt() {
    return this.#source.deathAt;
  }
  get moving() {
    return this.#source.moving;
  }
  get walkDistance() {
    return this.#source.walkDistance;
  }
  get state() {
    return this.#source.state;
  }
  get visualTier() {
    return this.#source.visualTier;
  }
}
const impactFields: readonly (keyof Omit<Impact, "projectilePath">)[] = [
  "id",
  "source",
  "target",
  "at",
  "created",
  "originX",
  "originY",
  "damage",
  "radius",
  "kind",
  "team",
  "sessionId",
  "createdTick",
  "dueTick",
  "x",
  "y",
  "skill",
  "castId",
  "attackId",
  "launchAt",
  "launched",
  "telegraphRadius",
  "maxTargets",
  "knockback",
  "controlSeconds",
  "piercing",
  "upgradeId",
  "aftershock",
];

// Stable getter facades avoid cloning thousands of soldiers each animation frame.
export function createBattleView(
  engine: Pick<BattleSimulation<SimulationDeployment, unknown>, "sessionId" | "time" | "tick" | "store" | "combat" | "events" | "result">,
  scene: BattleView["setup"],
  steadyCourse=false,
  spearFacing=false,
): BattleView {
  // Combat clears attackAt on impact. Keep the event's actual axis for
  // that frame even when the victim dies or another target is selected.
  const impacts = spearFacing ? new Map<number, { tick: number; heading: number }>() : undefined;
  if (impacts) engine.events.subscribe(e => {
    if (e.type !== "damage" || e.observation?.source.kind !== "spearman") return;
    const { source, target } = e.observation;
    if (source.x !== target.x || source.y !== target.y)
      impacts.set(source.id, { tick: e.tick, heading: Math.atan2(target.x - source.x, source.y - target.y) });
  });
  const spear = impacts ? (u: Soldier) => {
    const hit = impacts.get(u.id);
    return spearHeading(u, engine.store, engine.tick, hit?.tick === engine.tick ? hit.heading : undefined);
  } : undefined;
  const units: readonly BattleUnitView[] = Object.freeze(
    engine.store.units.map((unit) => new VisualSoldier(unit,steadyCourse,spear)),
  );
  const impactViews = new WeakMap<Impact, BattleImpactView>();
  const alive = readonlyFields(engine.store.alive, [0, 1]);
  const setup = readonlyFields(scene, [
    "terrain",
    "hero",
    "highlandId",
  ]);
  const world = scene.world ? Object.freeze({ ...scene.world }) : undefined;
  return Object.freeze({
    projection: "battle-view" as const,
    get sessionId() {
      return engine.sessionId;
    },
    get tick() {
      return engine.tick;
    },
    get time() {
      return engine.time;
    },
    setup: Object.freeze({ ...setup, world }),
    get events() {
      const events = engine.events.gameplay;
      return engine.events.hasEventWindow ? events : Object.freeze([...events]);
    },
    ...(engine.events.hasEventWindow ? { readEvents: engine.events.read.bind(engine.events) } : {}),
    store: Object.freeze({
      units,
      get alive() {
        return Object.freeze([alive[0], alive[1]]);
      },
    }),
    combat: Object.freeze({
      get impacts() {
        if (engine.events.hasEventWindow && engine.result !== null) return Object.freeze([]);
        return Object.freeze(
          engine.combat.impacts.map((impact) => {
            let view = impactViews.get(impact);
            if (!view) {
              view = readonlyFields(impact, impactFields);
              impactViews.set(impact, view);
            }
            return view;
          }),
        );
      },
      get events() {
        const events = engine.events.presentation;
        return engine.events.hasEventWindow ? events : Object.freeze([...events]);
      },
    }),
  });
}
