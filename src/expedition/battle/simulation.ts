import { expeditionBalance as B } from "../data/balance";
import type { BattleView, Soldier, Squad } from "../model";
import { SoldierStore } from "./soldier-store";
import { SpatialIndex } from "./spatial-index";
import { BattleTerrain } from "./terrain";
import { moveArmy } from "./movement";
import { resolveCollisions } from "./collision";
import { CombatSystem } from "./combat";
import { settleMotion } from "./motion";
import type { BattleStepObserver } from "./observation";
import { BattleEvents, BattleStatistics } from "./events";
import { createBattleSessionId } from "./timing";
import { createBattleView } from "./view";
import { FormationMarch } from "./formation-march";
import { RunEffects } from "./run-effects";
import {
  RegimentFormation,
  type FormationCommandPlanner,
} from "./regiment-formation";

export interface SimulationDeployment {
  squads: Squad[];
  hero?: Soldier;
}

/** One scheduler for expedition and IDLEARMY; deployment and settlement belong to the mode. */
export abstract class BattleSimulation<D extends SimulationDeployment, R> {
  readonly sessionId = createBattleSessionId();
  readonly events = new BattleEvents(this.sessionId);
  readonly statistics = new BattleStatistics();
  readonly store = new SoldierStore();
  readonly index = new SpatialIndex();
  readonly terrain: BattleTerrain;
  readonly squads: Squad[];
  readonly combat: CombatSystem;
  readonly view: BattleView;
  readonly formation: FormationMarch;
  readonly regimentalFormation: FormationCommandPlanner;
  protected readonly deployment: D;
  tick = 0;
  time = 0;
  result: R | null = null;
  private measuredAI = 0;

  get lastAIMilliseconds(): number {
    return this.measuredAI;
  }

  protected constructor(
    scene: BattleView["setup"],
    deploy: (store: SoldierStore, terrain: BattleTerrain) => D,
    effects = new RunEffects(),
    createPlanner: (
      squads: readonly Squad[],
      deployment: D,
    ) => FormationCommandPlanner = (squads) => new RegimentFormation(squads),
    private readonly options: {
      readonly opposingContactScale?: number;
      readonly blockMeleeThroughObstacles?: boolean;
    } = {},
  ) {
    this.events.subscribe((event) => this.statistics.consume(event));
    this.terrain = new BattleTerrain(
      scene.terrain,
      scene.world,
      scene.highlandId,
      options.blockMeleeThroughObstacles,
    );
    this.deployment = deploy(this.store, this.terrain);
    this.squads = this.deployment.squads;
    this.regimentalFormation = createPlanner(this.squads, this.deployment);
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
      scene.hero,
      undefined,
      this.events,
      effects,
    );
    this.view = createBattleView(this, scene);
  }

  protected abstract resolveResult(): R | null;

  step(measureAI = false, observer?: BattleStepObserver): void {
    if (this.result) return;
    observer?.begin("result");
    const dt = 1 / B.hz;
    this.time += dt;
    this.tick++;
    this.events.beginTick();
    this.store.setTime(this.time);
    observer?.begin("spatial");
    this.index.rebuild(this.store.units);
    observer?.begin("movement");
    const aiStarted = measureAI ? performance.now() : 0;
    moveArmy(
      this.store,
      this.squads,
      this.deployment.hero,
      this.index,
      this.terrain,
      this.time,
      dt,
      this.formation,
      this.regimentalFormation,
    );
    if (measureAI) this.measuredAI = performance.now() - aiStarted;
    observer?.begin("collision");
    resolveCollisions(
      this.store,
      this.index,
      this.terrain,
      this.options.opposingContactScale,
    );
    observer?.begin("motion");
    settleMotion(this.store.units, this.terrain, dt, this.time, this.events);
    observer?.begin("spatial");
    this.index.rebuild(this.store.units);
    observer?.begin("combat");
    this.combat.tick(this.time, this.tick);
    observer?.begin("result");
    this.result = this.resolveResult();
    observer?.end();
  }
}
