import type { FormationId, Point, Squad, Team } from "./domain";
import type { BattlefieldGeometry } from "./domain";
import type { BattleRules } from "./rules";

export interface FormationLayout {
  homes: Map<number, Point>;
  width: number;
  mainWidth: number;
  rowSpacing: number;
  depth: number;
}

export function createFormationLayout(
  rules: BattleRules,
) {
  const { balance: B, unitProfiles: troops, formations, maps: battlefields } = rules;

  /** Pack whole, unchanged 4x4 squads; never scale their positions into overlapping rows. */
  function formationLayout(
    squads: readonly Squad[],
    team: Team,
    id: FormationId,
    world: BattlefieldGeometry = battlefields.legacy,
  ): FormationLayout {
    const definition = formations[id];
    const side = squads
      .filter((s) => s.team === team)
      .sort((a, b) => a.id - b.id);
    const main = side.filter((s) => s.kind !== "cavalry");
    const riders = side.filter((s) => s.kind === "cavalry");
    const radius = Math.max(
      troops.infantry.radius,
      troops.spearman.radius,
      troops.archer.radius,
    );
    const localWidth = (definition.columns - 1) * definition.columnSpacing;
    const localDepth =
      (Math.ceil(B.squadSize / definition.columns) - 1) * definition.rowSpacing;
    const bodyWidth = localWidth + radius * 2;
    const riderWidth = localWidth + troops.cavalry.radius * 2;
    const available = world.height - world.frontY - localDepth - B.formationInset;
    const maximum = Math.min(
      world.width * B.formationMaxWidthRatio,
      world.width - B.formationInset * 2,
    );
    const direction = team === 0 ? 1 : -1;
    const large =
      side.reduce((n, s) => n + s.members.length, 0) >= B.formationLargeArmyCount;

    function pack(
      width: number,
      gap: number,
      rowSpacing: number,
      rearGap: number,
    ): FormationLayout {
      rowSpacing = Math.max(
        rowSpacing,
        localDepth +
          (riders.length ? troops.cavalry.radius : radius) * 2 +
          B.formationMinSquadGap,
      );
      const rowsAvailable = Math.floor(available / rowSpacing) + 1;
      const wingColumns = riders.length
        ? Math.max(1, Math.ceil(riders.length / (rowsAvailable * 2)))
        : 0;
      const wingWidth = wingColumns
        ? wingColumns * riderWidth + (wingColumns - 1) * gap
        : 0;
      const mainWidth = main.length
        ? width - (riders.length ? 2 * (wingWidth + gap) : 0)
        : 0;
      const pitch = Math.max(
        localWidth + gap,
        bodyWidth + B.formationMinSquadGap,
      );
      const columns = Math.max(
        1,
        Math.floor((mainWidth - bodyWidth) / pitch) + 1,
      );
      const homes = new Map<number, Point>();
      let row = 0;
      const guardGroup =
        id === "archerGuard" ? main.filter((s) => s.kind === "infantry") : [];
      const guardColumns = guardGroup.length
        ? Math.min(
            columns,
            Math.max(2, Math.ceil(guardGroup.length / rowsAvailable)),
          )
        : 0;

      for (const kind of definition.order) {
        if (kind === "cavalry") continue;
        const group = main.filter((s) => s.kind === kind);
        if (!group.length) continue;
        const guards = id === "archerGuard" && kind === "infantry";
        const central = id === "archerGuard" && guardColumns > 0;
        const count = guards
          ? guardColumns
          : central
            ? Math.max(1, columns - guardColumns)
            : columns;
        const startY = guards
          ? 0
          : row * rowSpacing + (kind === "archer" ? rearGap : 0);
        for (let i = 0; i < group.length; i++) {
          const n = Math.min(count, group.length - Math.floor(i / count) * count);
          const column = i % count;
          const usable = Math.max(
            0,
            mainWidth -
              bodyWidth -
              (central && !guards ? guardColumns * pitch : 0),
          );
          const spacing = large && n > 1 ? usable / (n - 1) : pitch;
          const x = guards
            ? (column % 2 ? 1 : -1) *
              ((mainWidth - bodyWidth) / 2 - Math.floor(column / 2) * pitch)
            : (column - (n - 1) / 2) *
              Math.min(spacing, usable / Math.max(1, n - 1));
          homes.set(group[i].id, {
            x,
            y: (startY + Math.floor(i / count) * rowSpacing) * direction,
          });
        }
        if (!guards) row += Math.ceil(group.length / count);
      }
      for (let i = 0; i < riders.length; i++) {
        const wing = i % 2 ? 1 : -1;
        const index = Math.floor(i / 2);
        const column = index % wingColumns;
        const x = main.length
          ? Math.max(
              mainWidth / 2 + gap + riderWidth / 2,
              wingColumns === 1
                ? (world.width * definition.widthRatio) / 2 + B.flankClearance
                : 0,
            ) +
            column * (riderWidth + gap)
          : riderWidth / 2 + gap / 2 + column * (riderWidth + gap);
        homes.set(riders[i].id, {
          x: wing * x,
          y: Math.floor(index / wingColumns) * rowSpacing * direction,
        });
      }
      const occupiedWidth = Math.max(
        0,
        ...side.map(
          (s) =>
            Math.abs(homes.get(s.id)!.x) * 2 +
            localWidth +
            troops[s.kind].radius * 2,
        ),
      );
      return {
        homes,
        width: Math.max(width, occupiedWidth),
        mainWidth,
        rowSpacing,
        depth: Math.max(0, ...[...homes.values()].map((p) => p.y * direction)),
      };
    }
    const normalGap = B.formationSquadGap;
    const rowsAvailable = Math.floor(available / definition.squadRowSpacing) + 1;
    const wingColumns = riders.length
      ? Math.ceil(riders.length / (rowsAvailable * 2))
      : 0;
    const wingReserve = wingColumns
      ? 2 * (wingColumns * riderWidth + wingColumns * normalGap)
      : 0;
    const desired = Math.max(
      world.width * definition.widthRatio,
      large && main.length
        ? world.width * B.formationLargeMainRatio + wingReserve
        : 0,
    );
    let width = Math.min(maximum, desired);
    let layout = pack(
      width,
      normalGap,
      definition.squadRowSpacing,
      B.formationRearGap,
    );
    while (
      (layout.depth > available || layout.width > maximum) &&
      width < maximum
    ) {
      width = Math.min(maximum, width + world.width * B.formationWidthStep);
      layout = pack(
        width,
        normalGap,
        definition.squadRowSpacing,
        B.formationRearGap,
      );
    }
    if (
      layout.depth > available ||
      layout.width > maximum ||
      (large &&
        main.length &&
        layout.mainWidth < world.width * B.formationLargeMainRatio)
    )
      layout = pack(
        maximum,
        B.formationMinSquadGap,
        definition.squadRowSpacing,
        B.formationRearGap,
      );
    if (layout.depth > available)
      layout = pack(
        maximum,
        B.formationMinSquadGap,
        B.formationMinRowSpacing,
        B.formationRearGap,
      );
    if (layout.depth > available)
      layout = pack(
        maximum,
        B.formationMinSquadGap,
        B.formationMinRowSpacing,
        B.formationMinRearGap,
      );
    if (
      layout.depth > available ||
      layout.width > maximum ||
      (main.length && layout.mainWidth < bodyWidth)
    )
      throw new Error(
        `Formation exceeds non-overlapping deployment space: ${side.length} squads`,
      );
    return layout;
  }

  function formationHomes(
    squads: readonly Squad[],
    team: Team,
    id: FormationId,
    world: BattlefieldGeometry = battlefields.legacy,
  ): Map<number, Point> {
    const side = squads.filter((s) => s.team === team);
    if (side.length && side.every((s) => s.deploymentHome))
      return new Map(
        side.map((s) => [s.id, { ...(s.home ?? s.deploymentHome!) }]),
      );
    return formationLayout(squads, team, id, world).homes;
  }

  function formationWidthRatio(
    squads: readonly Squad[],
    team: Team,
    id: FormationId,
  ): number {
    return formationLayout(squads, team, id).width / B.width;
  }

  function formationHalfWidth(
    squads: readonly Squad[],
    team: Team,
  ): number {
    return Math.max(
      0,
      ...squads
        .filter((s) => s.team === team && s.home)
        .map(
          (s) =>
            Math.abs(s.home!.x) +
            ((formations[s.formation].columns - 1) *
              formations[s.formation].columnSpacing) /
              2 +
            troops[s.kind].radius,
        ),
    );
  }

  return { formationLayout, formationHomes, formationWidthRatio, formationHalfWidth };
}
