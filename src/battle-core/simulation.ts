import type { BattleView, Soldier, Squad } from "./domain";
import type { BattleKernel } from "./kernel";
import type { SoldierStore } from "./soldier-store";
import type { SpatialIndex } from "./spatial-index";
import type { BattleTerrain } from "./terrain";
import type { CombatSystem } from "./combat";
import type { BattleStepObserver } from "./observation";
import { BattleStatistics, type BattleEvents } from "./events";
import { createBattleSessionId } from "./timing";
import { createBattleView } from "./view";
import type { FormationMarch, FormationPacePolicy } from "./formation-march";
import type { CombatEffectSource } from "./combat-effects";
import type { FormationCommandPlanner } from "./regiment-formation";
import { DecisionSchedule, type DecisionIntervals } from "./decision-schedule";
import type { BattleMovementPolicy } from "./movement-policy";
import type { MovementArbiter } from "./soldier-ai/soldier-ai";
import type { ContactPlanner } from "./contact-line";

export interface BattleRuntime {
  readonly kernel: BattleKernel;
}

export interface SimulationDeployment {
  squads: Squad[];
  hero?: Soldier;
}

/** One scheduler for expedition and IDLEARMY; deployment and settlement belong to the mode. */
export abstract class BattleSimulation<D extends SimulationDeployment, R> {
  readonly sessionId = createBattleSessionId();
  readonly events: BattleEvents;
  readonly statistics = new BattleStatistics();
  readonly store: SoldierStore;
  readonly index: SpatialIndex;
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
  private stepping = false;
  private failure?: Readonly<{ tick: number; message: string }>;
  private readonly decisions?: DecisionSchedule;
  private readonly arbiter?: MovementArbiter;
  describeMovement() { return this.arbiter?.inspect(); }
  exportAI(format:"json"|"csv"){return this.arbiter?.recovery?.export(format,this.store.units,this.hz);}
  observeSoldier(id?:number){
    if(id===undefined || !this.arbiter?.recovery)return;
    const u=this.store.get(id);
    if(!u)return;
    const cmd=u.regimentId?this.regimentalFormation.commands.get(u.regimentId):undefined;
    return structuredClone({id,tick:this.tick,team:u.team,radius:u.stats.radius,squad:u.squad,target:u.target,position:{x:u.x,y:u.y},
      destination:cmd?.destination,route:cmd?.pursuit?.get(id)??u.avoidance,charge:u.chargeDistance,
      heading:u.chargeHeading,collision:u.stuck,line:this.contactLine?.get(id),
      maneuver:this.describeManeuvers()?.find(row=>row.id===id),
      fill:this.describeFrontRank()?.filter(row=>row.owner===id || row.backup===id),
      chargeGoal:u.chargeGoal,round:u.chargeRound,armed:u.chargeArmed,blockedBy:u.avoidance,
      movement:this.arbiter.inspect().find(row=>row.id===id),recovery:this.arbiter.recovery.inspect(id)});
  }
  private readonly contactLine?: ContactPlanner;
  readonly hz: number;

  get lastAIMilliseconds(): number {
    return this.measuredAI;
  }
  get fault() { return this.failure; }
  get acceptsCommands(): boolean { return this.result === null && !this.failure; }
  describeFrontRank() { return this.contactLine?.inspectFront?.(); }
  describeManeuvers() { return this.contactLine?.inspectManeuvers?.(); }
  describeContactLine() { return this.contactLine?.inspect(); }

  protected constructor(
    scene: BattleView["setup"],
    deploy: (store: SoldierStore, terrain: BattleTerrain) => D,
    private readonly runtime: BattleRuntime,
    private readonly options: {
      readonly effects?: CombatEffectSource;
      readonly createPlanner?: (squads: readonly Squad[], deployment: D) => FormationCommandPlanner;
      readonly opposingContactScale?: number;
      readonly blockMeleeThroughObstacles?: boolean;
      readonly decisionIntervals?: DecisionIntervals;
      readonly detailedAttackFacts?: boolean;
      readonly keepObstacleExitBounded?: boolean;
      readonly marchPace?: FormationPacePolicy;
      readonly traversal?: BattleMovementPolicy;
    } = {},
  ) {
    const { kernel } = runtime;
    this.hz = kernel.hz;
    this.arbiter = kernel.movement.createArbiter();
    this.contactLine = kernel.movement.createContactLine();
    if (options.decisionIntervals)
      this.decisions = new DecisionSchedule(options.decisionIntervals);
    this.events = new kernel.events.BattleEvents(this.sessionId, options.detailedAttackFacts);
    this.store = new kernel.soldierStore.SoldierStore(
      options.detailedAttackFacts ? () => {
        this.events.assertWritable();
        if (!this.acceptsCommands) throw new Error("Cannot mutate a closed battle");
      } : undefined,
    );
    this.index = new kernel.spatialIndex.SpatialIndex();
    this.events.subscribeCore((event) => this.statistics.consume(event));
    const recovery=this.arbiter?.recovery;
    if(recovery)this.events.subscribeCore(event=>recovery.record(event,this.store));
    // Only the opt-in profile tracks this. The first damage event,
    // including charge impact damage, identifies the original enemy squad.
    const opponents = this.contactLine?.firstMountedOpponent;
    if (opponents) this.events.subscribeCore(event => {
      if (event.type !== "damage" || event.amount <= 0 || event.sourceId === null || event.targetId === null) return;
      const rider = this.store.get(event.sourceId);
      if (rider?.kind !== "cavalry" || opponents.has(rider.squad)) return;
      const foe = this.store.get(event.targetId);
      if (foe && foe.team !== rider.team && foe.squad >= 0) opponents.set(rider.squad, foe.squad);
    });
    this.terrain = new kernel.terrain.BattleTerrain(
      scene.terrain,
      scene.world,
      scene.highlandId,
      options.blockMeleeThroughObstacles,
      options.keepObstacleExitBounded,
      options.traversal,
    );
    this.deployment = deploy(this.store, this.terrain);
    this.squads = this.deployment.squads;
    this.regimentalFormation = options.createPlanner
      ? options.createPlanner(this.squads, this.deployment)
      : new kernel.regimentFormation.RegimentFormation(this.squads);
    this.formation = new kernel.formationMarch.FormationMarch(
      this.squads,
      this.store,
      this.terrain.world,
    );
    this.store.sealDeployment();
    this.index.rebuild(this.store.units);
    this.combat = new kernel.combat.CombatSystem(
      this.store,
      this.index,
      this.terrain,
      scene.hero,
      undefined,
      this.events,
      options.effects,
      options.detailedAttackFacts,
    );
    this.view = createBattleView(this, scene, kernel.steadyCourse, kernel.spearFacing);
  }

  protected abstract resolveResult(): R | null;
  protected onSettled?(result: R): void;

  step(measureAI = false, observer?: BattleStepObserver): void {
    this.events.assertWritable();
    if (this.stepping || this.failure) throw new Error("Cannot step an active or failed battle");
    if (this.result) return;
    this.stepping = true;
    try {
      const timer=measureAI?this.arbiter?.recovery:undefined;
      const start=timer?performance.now():0;
      this.fixedTick(measureAI, observer);
      timer?.measure(performance.now()-start);
    } catch (error) {
      this.failure = Object.freeze({
        tick: this.tick, message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    } finally {
      this.stepping = false;
    }
  }

  private fixedTick(measureAI: boolean, observer?: BattleStepObserver): void {
    observer?.begin("result");
    const dt = 1 / this.hz;
    const { kernel } = this.runtime;
    this.time += dt;
    this.tick++;
    this.decisions?.startTick(this.tick, observer?.decision?.bind(observer));
    this.events.beginTick();
    this.store.setTime(this.time);
    observer?.begin("spatial");
    this.index.rebuild(this.store.units);
    observer?.begin("movement");
    const aiStarted = measureAI ? performance.now() : 0;
    this.arbiter?.begin(this.tick);
    kernel.movement.moveArmy(
      this.store,
      this.squads,
      this.deployment.hero,
      this.index,
      this.terrain,
      this.time,
      dt,
      this.formation,
      this.regimentalFormation,
      this.decisions,
      this.options.marchPace,
      this.contactLine,
      this.arbiter,
      this.combat.frontThreats(this.time),
      observer?.movement?.bind(observer),
    );
    if (measureAI) this.measuredAI = performance.now() - aiStarted;
    observer?.begin("collision");
    kernel.collision.resolveCollisions(
      this.store,
      this.index,
      this.terrain,
      this.options.opposingContactScale,
      this.contactLine,
    );
    this.arbiter?.settle(this.store);
    observer?.begin("motion");
    kernel.motion.settleMotion(this.store.units, this.terrain, dt, this.time, this.events);
    observer?.begin("spatial");
    this.index.rebuild(this.store.units);
    observer?.begin("combat");
    this.combat.tick(this.time, this.tick);
    this.arbiter?.afterCombat(this.store, u => kernel.charge.isControlled(u,this.time) || this.time<(u.castUntil??0));
    observer?.begin("result");
    this.result = this.resolveResult();
    if (this.result !== null) this.onSettled?.(this.result);
    observer?.end();
  }
}
