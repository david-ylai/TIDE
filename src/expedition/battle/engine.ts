import { expeditionBalance as B } from "../data/balance";
import type {
  BattleResult,
  BattleSetup,
  FormationId,
  SkillStatus,
} from "../model";
import { SoldierStore } from "./soldier-store";
import { SpatialIndex } from "./spatial-index";
import { deploy } from "./deployment";
import { BattleTerrain } from "./terrain";
import { moveArmy } from "./movement";
import { resolveCollisions } from "./collision";
import { CombatSystem } from "./combat";
import { settleMotion } from "./motion";
import type { DamageObserver } from "./observation";
import { BattleEvents, BattleStatistics, observeDamageFacts } from "./events";
import { createBattleSessionId } from "./timing";
import { battleResult } from "./lifecycle";
import { createBattleView } from "./view";
import { FormationMarch } from "./formation-march";
import { formations } from "../data/formations";
import { RunEffects } from "./run-effects";
import { RegimentGrowth } from "./regiment-growth";

export class BattleEngine {
  readonly sessionId = createBattleSessionId();
  readonly events = new BattleEvents(this.sessionId);
  readonly statistics = new BattleStatistics();
  readonly store = new SoldierStore();
  readonly index = new SpatialIndex();
  readonly terrain;
  readonly squads;
  readonly hero;
  readonly combat;
  readonly view;
  readonly formation;
  readonly growth;
  tick = 0;
  time = 0;
  result: BattleResult | null = null;
  private measuredAI = 0;
  get lastAIMilliseconds(): number {
    return this.measuredAI;
  }
  constructor(
    readonly setup: BattleSetup,
    observeDamage?: DamageObserver,
  ) {
    this.events.subscribe((event) => this.statistics.consume(event));
    if (observeDamage) this.events.subscribe(observeDamageFacts(observeDamage));
    this.terrain = new BattleTerrain(
      setup.terrain,
      setup.world,
      setup.highlandId,
    );
    const deployment = deploy(setup, this.store);
    this.squads = deployment.squads;
    this.hero = deployment.hero;
    this.formation = new FormationMarch(
      this.squads,
      this.store,
      this.terrain.world,
    );
    this.store.sealDeployment();
    this.index.rebuild(this.store.units);
    this.combat = new CombatSystem(
      this.store,
      this.index,
      this.terrain,
      setup.hero,
      undefined,
      this.events,
      new RunEffects(setup.runUpgrades),
    );
    this.growth = new RegimentGrowth(setup, this.store);
    this.view = createBattleView(this);
  }
  step(measureAI = false): void {
    if (this.result) return;
    const dt = 1 / B.hz;
    this.time += dt;
    this.tick++;
    this.events.beginTick();
    this.store.setTime(this.time);
    this.index.rebuild(this.store.units);
    const aiStarted = measureAI ? performance.now() : 0;
    moveArmy(
      this.store,
      this.squads,
      this.hero,
      this.index,
      this.terrain,
      this.time,
      dt,
      this.formation,
    );
    if (measureAI) this.measuredAI = performance.now() - aiStarted;
    resolveCollisions(this.store, this.index, this.terrain);
    settleMotion(this.store.units, this.terrain, dt, this.time, this.events);
    this.index.rebuild(this.store.units);
    this.combat.tick(this.time, this.tick);
    this.result = battleResult(this.store, this.time);
    if (this.result && this.setup.regiments)
      this.result.regimentProgress = this.growth.snapshot();
  }
  useSkill(): boolean {
    return this.requestSkill() === "cast";
  }
  requestSkill(): SkillStatus {
    return this.result
      ? "finished"
      : this.combat.requestSkill(this.hero, this.time);
  }
  setFormation(id: FormationId): boolean {
    if (this.result || !Object.hasOwn(formations, id)) return false;
    this.formation.change(id);
    return true;
  }
}
