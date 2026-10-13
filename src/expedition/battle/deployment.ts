import { expeditionBalance as B, heroes, troops } from "../data/balance";
import type { BattleSetup, Squad, Team } from "../model";
import { SoldierStore } from "./soldier-store";
import { formations } from "../data/formations";
import { formationHomes } from "./formation-layout";
import { assignSlots } from "./formation-slots";
import { BattleTerrain } from "./terrain";
import { RunEffects } from "./run-effects";
export { assignSlots } from "./formation-slots";

export function deploy(
  setup: BattleSetup,
  store: SoldierStore,
): { squads: Squad[]; hero: ReturnType<SoldierStore["add"]> } {
  const squads: Squad[] = [];
  const effects = new RunEffects(setup.runUpgrades);
  const neutralEffects = new RunEffects();
  if (
    !Object.hasOwn(formations, setup.formation ?? "standard") ||
    !Object.hasOwn(heroes, setup.hero) ||
    !Object.values(setup.bonuses).every((n) => Number.isFinite(n) && n >= 0)
  )
    throw new Error("Invalid battle setup");
  const ids = new Set<number>();
  for (const entry of setup.roster) {
    if (
      !Number.isSafeInteger(entry.id) ||
      entry.id < 0 ||
      ids.has(entry.id) ||
      !Object.hasOwn(troops, entry.kind) ||
      typeof entry.wounded !== "boolean"
    )
      throw new Error("Invalid roster ID");
    ids.add(entry.id);
  }
  if (
    !Number.isFinite(setup.enemyScale) ||
    setup.enemyScale <= 0 ||
    setup.enemies.some(
      (g) =>
        !Number.isSafeInteger(g.count) ||
        g.count < 0 ||
        !Object.hasOwn(troops, g.kind),
    ) ||
    setup.roster.length > B.capacity ||
    setup.enemies.reduce((n, g) => n + g.count, 0) > B.capacity
  )
    throw new Error("Invalid deployment");
  const terrain = new BattleTerrain(setup.terrain);
  for (const team of [0, 1] as const) {
    const formationId =
      team === 0 ? (setup.formation ?? "standard") : "standard";
    const entries =
      team === 0
        ? [...setup.roster]
        : setup.enemies.flatMap((g) =>
            Array.from({ length: g.count }, () => ({
              id: -1,
              kind: g.kind,
              wounded: false,
            })),
          );
    for (const kind of formations[formationId].order) {
      const group = entries.filter((e) => e.kind === kind);
      for (let offset = 0; offset < group.length; offset += B.squadSize) {
        const squad: Squad = {
          id: squads.length,
          team,
          kind,
          x: B.width / 2,
          y: team === 0 ? B.formationFrontY : B.height - B.formationFrontY,
          members: [],
          reformAt: 0,
          formation: formationId,
        };
        for (const entry of group.slice(offset, offset + B.squadSize)) {
          const scale = team === 0 ? 1 : setup.enemyScale;
          const soldier = store.add(kind, team, squad.x, squad.y, {
            rosterId: entry.id,
            healthRatio: entry.wounded ? B.woundRatio : 1,
            stats: (team === 0 ? effects : neutralEffects).stats(
              {
                ...troops[kind],
                hp:
                  troops[kind].hp *
                  scale *
                  (team === 0 ? 1 + setup.bonuses.health : 1),
                damage:
                  troops[kind].damage *
                  scale *
                  (team === 0 ? 1 + setup.bonuses.damage : 1),
              },
              kind,
            ),
          });
          soldier.squad = squad.id;
          squad.members.push(soldier.id);
        }
        assignSlots(squad, store);
        squads.push(squad);
      }
    }
    const homes = formationHomes(squads, team, formationId);
    for (const squad of squads.filter((s) => s.team === team)) {
      squad.home = homes.get(squad.id)!;
      squad.x += squad.home.x;
      squad.y += squad.home.y;
      for (const id of squad.members) {
        const u = store.require(id);
        u.x = squad.x + u.slotX;
        u.y = squad.y + u.slotY;
        terrain.constrain(u);
        u.prevX = u.x;
        u.prevY = u.y;
      }
    }
  }
  const definition = heroes[setup.hero];
  const hero = store.add(
    definition.kind,
    0,
    B.width / 2,
    B.formationFrontY +
      formations[setup.formation ?? "standard"].hero[setup.hero].initialY,
    {
      hero: true,
      heroKind: setup.hero,
      stats: effects.stats(
        {
          ...troops[definition.kind],
          ...definition.stats,
          hp: (definition.stats.hp ?? 200) * (1 + setup.bonuses.health),
          damage: (definition.stats.damage ?? 25) * (1 + setup.bonuses.damage),
        },
        definition.kind,
        setup.hero,
      ),
    },
  );
  return { squads, hero };
}

export function teamCenter(
  squads: readonly Squad[],
  store: SoldierStore,
  team: Team,
): { x: number; y: number } | null {
  let x = 0,
    y = 0,
    count = 0;
  for (const squad of squads) {
    if (squad.team !== team) continue;
    const alive = squad.members.reduce(
      (n, id) => n + Number(store.require(id).hp > 0),
      0,
    );
    x += squad.x * alive;
    y += squad.y * alive;
    count += alive;
  }
  return count ? { x: x / count, y: y / count } : null;
}
