import { SoldierStore } from "../../src/expedition/battle/soldier-store";
import { SpatialIndex } from "../../src/expedition/battle/spatial-index";
import { CombatSystem } from "../../src/expedition/battle/combat";
import { BattleTerrain } from "../../src/expedition/battle/terrain";
import { expeditionBalance as B } from "../../src/expedition/data/balance";
import type { UnitKind } from "../../src/expedition/model";

// Contact-only timing fixture: excludes pursuit and defender retaliation, but uses real attack scheduling and HP.
export function measureContact(attackerKind: UnitKind, defenderKind: UnitKind) {
  const store = new SoldierStore(),
    index = new SpatialIndex();
  const attacker = store.add(attackerKind, 0, 480, 514),
    defender = store.add(defenderKind, 1, 480, 500);
  defender.cooldown = B.maxSeconds;
  attacker.target = defender.id;
  const combat = new CombatSystem(
    store,
    index,
    new BattleTerrain("plains"),
    "warrior",
  );
  let tick = 0;
  while (defender.hp > 0 && tick < B.hz * 15) {
    defender.x = 480;
    defender.y = 500;
    index.rebuild(store.units);
    combat.tick(tick / B.hz, tick);
    tick++;
  }
  return {
    attacker: attackerKind,
    defender: defenderKind,
    contactSeconds: defender.deathAt,
    firstWindup: attacker.stats.windup,
    hp: defender.stats.hp,
    armor: defender.stats.armor,
    damage: attacker.stats.damage,
    interval: attacker.stats.interval,
  };
}
