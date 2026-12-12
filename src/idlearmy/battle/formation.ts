import type { Point, Soldier, Squad } from "../../battle-core/domain";
import type { RegimentCommand } from "../../battle-core/regiment-formation";
import { formationQuality, type FormationProgress } from "../progression";
import type { UnitRole } from "./contracts";

/** V4 uses the engine's real individual entities; it does not mirror HP or positions. */
export interface BattleSoldier extends Soldier {
  readonly armyId: string;
  readonly formationId: string;
  readonly role: UnitRole;
  readonly basePower: number;
}

export class BattleFormation {
  readonly progress: Readonly<FormationProgress>;
  readonly units: readonly BattleSoldier[];

  constructor(
    progress: Readonly<FormationProgress>,
    readonly officer: BattleSoldier,
    readonly soldiers: readonly BattleSoldier[],
    private readonly squad: Squad,
  ) {
    this.progress = progress;
    this.units = Object.freeze([officer, ...soldiers]);
  }

  get center(): Readonly<Point> {
    let x = 0,
      y = 0,
      count = 0;
    for (const u of this.units) {
      if (u.hp <= 0) continue;
      x += u.x;
      y += u.y;
      count++;
    }
    return count
      ? { x: x / count, y: y / count }
      : { x: this.squad.x, y: this.squad.y };
  }

  get pattern() {
    return this.squad.formation;
  }

  get quality() {
    return formationQuality(this.progress);
  }

  /** Officer availability, not an assertion that this formation can coordinate. */
  get commandMode(): "officer" | "fallback" {
    return this.officer.hp > 0 ? "officer" : "fallback";
  }

  /** Copies tactical intent, not the planner's mutable command or path buffers. */
  intent(commands: ReadonlyMap<string, RegimentCommand>) {
    const command = commands.get(this.squad.regimentId!);
    return {
      heading:
        command?.targetSquad === undefined
          ? this.squad.team === 0
            ? 0
            : Math.PI
          : command.heading,
      targetGroup: command?.targetSquad ?? null,
      destination: command
        ? { ...command.destination }
        : { x: this.squad.x, y: this.squad.y },
      advancing: this.squad.advancing ?? false,
    };
  }
}
