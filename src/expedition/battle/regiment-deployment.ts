import { expeditionBalance as B, troops } from "../data/balance";
import { regimentRules as R } from "../data/regiments";
import { regimentLevels } from "../data/regiment-levels";
import type { BattleSetup, Point, Squad, Team } from "../model";
import type { SoldierStore } from "./soldier-store";
import { RunEffects } from "./run-effects";
import { assignSlots } from "./formation-slots";
import type { BattleTerrain } from "./terrain";

function memberPositions(
  count: number,
  pitch: number,
  staggered: boolean,
  columnLimit: number = R.memberColumns,
): Point[] {
  const points: Point[] = [];
  const columns = Math.min(columnLimit, count);
  for (let row = 0; points.length < count; row++) {
    const width = Math.max(1, columns - Number(staggered && row % 2 === 1));
    for (let col = 0; col < width && points.length < count; col++)
      points.push({
        x: (col - (width - 1) / 2) * pitch,
        y: row * pitch * (staggered ? R.staggerRowRatio : 1),
      });
  }
  return points;
}

export function deployRegiments(
  setup: BattleSetup,
  store: SoldierStore,
  terrain: BattleTerrain,
  team: Team = 0,
  firstSquadId = 0,
): Squad[] {
  const squads: Squad[] = [],
    roster = new Map(setup.roster.map((s) => [s.id, s]));
  const effects = new RunEffects(setup.runUpgrades),
    used = new Set<number>(),
    slots = new Set<number>();
  let enemyX = 24,
    enemyY = terrain.world.enemyFrontY,
    shelfDepth = 0;
  let enemyOrdinal = 0;
  if (team === 1 && setup.enemyDeployment) {
    const width = setup.regiments!.reduce(
      (sum, g) =>
        sum +
        (Math.min(R.enemyRegimentColumns, g.memberSoldierIds.length + 1) + 1) *
          (troops[g.kind].radius * 2 + R.memberGap),
      0,
    );
    if (width <= terrain.world.width - R.enemySideInset * 2)
      enemyX = Math.max(
        R.enemySideInset,
        Math.min(
          terrain.world.width - R.enemySideInset - width,
          setup.enemyDeployment.centerX - width / 2,
        ),
      );
  }
  const shelves = new Map<number, Squad[]>();
  const obstacles = terrain.definition.obstacles;
  const radius = Math.max(...Object.values(troops).map((t) => t.radius));
  const originY = Math.max(
    terrain.world.friendlyOriginY,
    ...obstacles.map((o) => o.y + o.height + radius + R.deploymentInset),
  );
  const depth = Math.max(
    0,
    ...setup.regiments!.flatMap((g) =>
      memberPositions(
        g.memberSoldierIds.length + 1,
        troops[g.kind].radius * 2 + R.memberGap,
        obstacles.length > 0,
      ).map((p) => p.y),
    ),
  );
  // Keep all five rows below the bridge. Staggering preserves physical spacing
  // instead of projecting multiple troops onto the same obstacle edge.
  const rowHeight = Math.min(
    R.cellHeight,
    (terrain.world.height - R.deploymentInset - radius - originY - depth) /
      (R.rows - 1),
  );
  for (const regiment of setup.regiments!) {
    if (
      !Number.isInteger(regiment.slotIndex) ||
      regiment.slotIndex < 0 ||
      (team === 0 && regiment.slotIndex >= R.rows * R.columns) ||
      slots.has(regiment.slotIndex) ||
      regiment.memberSoldierIds.length > R.maxMembers ||
      regiment.level < 1 ||
      regiment.level > R.maxLevel ||
      !Number.isSafeInteger(regiment.leaderId) ||
      regiment.leaderId < 0 ||
      roster.has(regiment.leaderId) ||
      used.has(regiment.leaderId)
    )
      throw new Error("Invalid regiment deployment");
    slots.add(regiment.slotIndex);
    const pitch = troops[regiment.kind].radius * 2 + R.memberGap;
    const positions = memberPositions(
      regiment.memberSoldierIds.length + 1,
      pitch,
      obstacles.length > 0,
      team === 1 ? R.enemyRegimentColumns : R.memberColumns,
    );
    const anchor = {
      x:
        terrain.world.width / 2 +
        ((regiment.slotIndex % R.columns) - (R.columns - 1) / 2) * R.cellWidth,
      y: originY + Math.floor(regiment.slotIndex / R.columns) * rowHeight,
    };
    if (team === 1) {
      const halfWidth =
        Math.max(...positions.map((p) => Math.abs(p.x))) + pitch;
      const groupDepth = Math.max(...positions.map((p) => p.y)) + pitch * 2;
      let placed = false;
      for (let attempt = 0; attempt < 10000; attempt++) {
        if (enemyX + halfWidth * 2 > terrain.world.width - 24) {
          enemyX = 24;
          enemyY -= shelfDepth;
          shelfDepth = 0;
        }
        if (enemyY - groupDepth < 12)
          throw new Error("Enemy regiments exceed deployment space");
        anchor.x = enemyX + halfWidth;
        anchor.y = enemyY - pitch;
        if (
          positions.every((p) => {
            const point = { x: anchor.x + p.x, y: anchor.y - p.y };
            return (
              terrain.isFree(point, troops[regiment.kind].radius) &&
              terrain.elevation(point) === 0
            );
          })
        ) {
          enemyX += halfWidth * 2;
          shelfDepth = Math.max(shelfDepth, groupDepth);
          placed = true;
          break;
        }
        enemyX += halfWidth * 2;
        shelfDepth = Math.max(shelfDepth, groupDepth);
      }
      if (!placed) throw new Error("No legal enemy regiment deployment");
      for (const p of positions) p.y *= -1;
    }
    const members = [regiment.leaderId, ...regiment.memberSoldierIds];
    // A distinct, central front slot for the leader, not a second overlapping body.
    const firstRow = positions.slice(
      0,
      Math.min(R.memberColumns, positions.length),
    );
    firstRow.sort((a, b) => Math.abs(a.x) - Math.abs(b.x));
    positions.splice(0, firstRow.length, ...firstRow);
    for (let offset = 0; offset < positions.length; offset += B.squadSize) {
      const local = positions.slice(offset, offset + B.squadSize),
        center = local.reduce(
          (p, v) => ({
            x: p.x + v.x / local.length,
            y: p.y + v.y / local.length,
          }),
          { x: 0, y: 0 },
        );
      const squad: Squad = {
        id: firstSquadId + squads.length,
        team,
        kind: regiment.kind,
        regimentId: regiment.regimentId,
        x: anchor.x + center.x,
        y: anchor.y + center.y,
        members: [],
        reformAt: 0,
        formation: setup.formation ?? "standard",
        deploymentHome: {
          x: anchor.x + center.x - terrain.world.width / 2,
          y:
            anchor.y +
            center.y -
            (team === 0
              ? terrain.world.frontY
              : terrain.world.height - terrain.world.frontY),
        },
        deploymentSlots: local.map((p) => ({
          x: p.x - center.x,
          y: p.y - center.y,
        })),
      };
      squad.home = { ...squad.deploymentHome! };
      const level = regimentLevels[regiment.level as 1 | 2 | 3];
      const stats = effects.stats(
        {
          ...troops[regiment.kind],
          hp:
            troops[regiment.kind].hp *
            (1 + setup.bonuses.health + level.hpBonus),
          damage:
            troops[regiment.kind].damage *
            (1 + setup.bonuses.damage + level.damageBonus),
        },
        regiment.kind,
      );
      for (const id of members.slice(offset, offset + B.squadSize)) {
        const leader = id === regiment.leaderId;
        const entry = leader
          ? {
              id,
              kind: regiment.kind,
              regimentId: regiment.regimentId,
              wounded: false,
            }
          : roster.get(id);
        if (
          !entry ||
          entry.kind !== regiment.kind ||
          used.has(id) ||
          entry.regimentId !== regiment.regimentId
        )
          throw new Error("Invalid regiment ownership");
        used.add(id);
        const elite =
          team === 1 &&
          !leader &&
          enemyOrdinal++ < (setup.enemyEliteCount ?? 0);
        const baseStats =
          team === 0
            ? stats
            : {
                ...troops[entry.kind],
                hp:
                  troops[entry.kind].hp *
                  setup.enemyScale *
                  (elite
                    ? (setup.enemyEliteHealth ?? 1)
                    : (setup.enemyHealthScale ?? 1)),
                damage:
                  troops[entry.kind].damage *
                  setup.enemyScale *
                  (elite
                    ? (setup.enemyEliteDamage ?? 1)
                    : (setup.enemyDamageScale ?? 1)),
                armor: troops[entry.kind].armor * (setup.enemyArmorScale ?? 1),
              };
        const u = store.add(entry.kind, team, squad.x, squad.y, {
          rosterId: team === 0 ? id : -1,
          stats: leader
            ? {
                ...baseStats,
                hp: baseStats.hp * (1 + R.leaderHealthBonus),
                damage: baseStats.damage * (1 + R.leaderDamageBonus),
              }
            : baseStats,
          healthRatio: entry.wounded ? B.woundRatio : 1,
        });
        u.squad = squad.id;
        u.visualTier = regiment.level;
        u.leader = leader;
        u.regimentId = regiment.regimentId;
        squad.members.push(u.id);
      }
      assignSlots(squad, store);
      for (const id of squad.members) {
        const u = store.require(id);
        u.x = squad.x + u.slotX;
        u.y = squad.y + u.slotY;
        terrain.constrain(u);
        u.prevX = u.x;
        u.prevY = u.y;
      }
      squads.push(squad);
      if (team === 1 && !obstacles.length) {
        const row = shelves.get(enemyY) ?? [];
        row.push(squad);
        shelves.set(enemyY, row);
      }
    }
  }
  if (used.size !== setup.roster.length + setup.regiments!.length)
    throw new Error("Missing regiment members");
  for (const row of shelves.values()) {
    const units = row.flatMap((s) => s.members.map((id) => store.require(id)));
    const left = Math.min(...units.map((u) => u.x - u.stats.radius));
    const right = Math.max(...units.map((u) => u.x + u.stats.radius));
    const shift = terrain.world.width / 2 - (left + right) / 2;
    for (const s of row) {
      s.x += shift;
      s.home!.x += shift;
      s.deploymentHome!.x += shift;
    }
    for (const u of units) {
      u.x += shift;
      u.prevX = u.x;
    }
  }
  return squads;
}

export function denseSlots(squad: Squad): Point[] {
  const pitch = troops[squad.kind].radius * 2 + R.memberGap;
  return squad.members.map((_, i) => ({
    x: ((i % R.enemyColumns) - (R.enemyColumns - 1) / 2) * pitch,
    y: -Math.floor(i / R.enemyColumns) * pitch,
  }));
}
export function denseEnemyHomes(
  squads: Squad[],
  terrain: BattleTerrain,
): Map<number, Point> {
  const homes = new Map<number, Point>();
  const population = squads.reduce((n, s) => n + s.members.length, 0);
  const maxWidth = Math.min(
    terrain.world.width - R.enemySideInset * 2,
    Math.max(
      R.enemyMinWidth,
      Math.sqrt(population) * R.enemyWidthPerRootSoldier,
    ),
  );
  const radius = Math.max(...Object.values(troops).map((t) => t.radius));
  let y: number = Math.min(
      terrain.world.enemyFrontY,
      ...(terrain.highland ? [] : terrain.definition.obstacles).map(
        (o) => o.y - radius - R.deploymentInset,
      ),
    ),
    row: { s: Squad; width: number; height: number }[] = [],
    rowWidth = 0;
  const flush = () => {
    if (!row.length) return;
    const height = Math.max(...row.map((p) => p.height));
    if (y - height < R.enemyTopInset)
      throw new Error("Dense deployment exceeds battlefield space");
    let x = -rowWidth / 2;
    for (const p of row) {
      const home = {
        x: x + p.width / 2,
        y: y - (terrain.world.height - terrain.world.frontY),
      };
      homes.set(p.s.id, home);
      p.s.deploymentHome = { ...home };
      x += p.width;
    }
    y -= height;
    row = [];
    rowWidth = 0;
  };
  // Melee screens occupy the front shelves; archers always get their own rear shelf.
  for (const ranged of [false, true]) {
    for (const s of squads
      .filter((s) => (s.kind === "archer") === ranged)
      .sort(
        (a, b) => troops[b.kind].radius - troops[a.kind].radius || a.id - b.id,
      )) {
      const pitch = troops[s.kind].radius * 2 + R.memberGap,
        width = R.enemyColumns * pitch + R.enemySquadGap,
        height =
          Math.ceil(s.members.length / R.enemyColumns) * pitch +
          R.enemySquadGap;
      if (rowWidth + width > maxWidth) flush();
      row.push({ s, width, height });
      rowWidth += width;
    }
    flush();
  }
  return homes;
}
