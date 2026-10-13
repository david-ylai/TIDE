import { battleTrials, trialDefaults } from "../data/battle-trials";
import type { BattleSetup, HeroKind } from "../model";
import { troops } from "../data/balance";
import {
  showcaseBudget,
  showcaseLoadouts,
  showcaseScenes,
  type ShowcaseLoadout,
} from "../data/showcase-trials";

export interface TrialOptions {
  trialId: "A" | "B" | "C" | null;
  hero: HeroKind;
  seed: number;
  showcase?: boolean;
  loadout?: ShowcaseLoadout;
}
export function parseTrialOptions(
  params: URLSearchParams,
): TrialOptions | null {
  if (!params.has("trial")) return null;
  const id = params.get("trial"),
    hero = params.get("hero");
  const seed = Number(params.get("seed") ?? trialDefaults.seed);
  return {
    trialId: id === "A" || id === "B" || id === "C" ? id : null,
    hero: hero === "ranger" || hero === "mage" ? hero : trialDefaults.hero,
    seed:
      Number.isSafeInteger(seed) && seed >= 1 && seed <= 2147483647
        ? seed
        : trialDefaults.seed,
    ...(params.get("showcase") === "1"
      ? {
          showcase: true,
          loadout: Object.hasOwn(showcaseLoadouts, params.get("loadout") ?? "")
            ? (params.get("loadout") as ShowcaseLoadout)
            : ("line" as const),
        }
      : {}),
  };
}
export function trialSetup(
  id: "A" | "B" | "C",
  hero: HeroKind,
  seed: number,
  options?: Pick<TrialOptions, "showcase" | "loadout">,
): BattleSetup {
  const trial = battleTrials.find((entry) => entry.id === id)!;
  const scene = options?.showcase ? showcaseScenes[id] : null;
  const friendly = options?.showcase
    ? showcaseLoadouts[options.loadout ?? "line"].units
    : trial.friendly;
  let nextId = 0;
  return {
    roster: friendly.flatMap(({ kind, count }) =>
      Array.from({ length: count }, () => ({
        id: nextId++,
        kind,
        wounded: false,
      })),
    ),
    enemies: (scene?.enemies ?? trial.enemies).map((entry) => ({ ...entry })),
    terrain: scene?.terrain ?? "plains",
    hero,
    seed,
    enemyScale: 1,
    bonuses: { health: 0, damage: 0, income: 0 },
    ...(scene ? { formation: scene.formation } : {}),
  };
}
export function trialBudget(options: TrialOptions) {
  if (!options.showcase) return null;
  const units = showcaseLoadouts[options.loadout ?? "line"].units;
  const spent = units.reduce(
    (total, u) => total + troops[u.kind].cost * u.count,
    0,
  );
  return {
    budget: showcaseBudget,
    spent,
    remaining: showcaseBudget - spent,
    soldiers: units.reduce((n, u) => n + u.count, 0),
  };
}
