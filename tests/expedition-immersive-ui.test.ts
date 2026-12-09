import { describe, it, expect, vi } from "vitest";
import {
  newProgress,
  newRegimentRun,
  beginBattle,
  settleBattle,
  nextStage,
} from "../src/expedition/campaign/progress";
import { selectRunUpgrade } from "../src/expedition/campaign/rewards";
import { availableNodes, campaignMap } from "../src/expedition/campaign/routes";
import { immersiveScreen } from "../src/expedition/ui/immersive-view";
import {
  regimentBoard,
  regimentSelection,
  regimentStars,
} from "../src/expedition/ui/regiment-view";
import {
  campaignMapView,
  routePanel,
} from "../src/expedition/ui/campaign-map-view";
import { drawLeaderPortrait } from "../src/expedition/rendering/leader-portrait";
import { clampCamera, viewportFit } from "../src/expedition/rendering/viewport";
import type { UnitFrameCache } from "../src/expedition/rendering/unit-cache";
import type { ViewModel } from "../src/expedition/ui/view";
import { regimentStandards } from "../src/expedition/rendering/regiment-standards";
import { BattleEngine } from "../src/expedition/battle/engine";
import { battleSetup } from "../src/expedition/campaign/progress";
function fixture() {
  const progress = newProgress();
  progress.run = newRegimentRun(progress.profile, "warrior", "immersive");
  const vm: ViewModel = {
    progress,
    screen: "preparation",
    hero: "warrior",
    tab: "recruit",
    batch: 10,
    warning: "",
    shopOpen: false,
  };
  return { progress, run: progress.run, vm };
}
describe("Immersive UI presentation contracts", () => {
  it("falls back to the full atlas frame when pixel cropping is unavailable, without breaking the UI", () => {
    const { run } = fixture(),
      drawImage = vi.fn();
    const frame = {
      width: 64,
      height: 64,
      getContext: () => ({
        getImageData: () => {
          throw new Error("unreadable");
        },
      }),
    };
    const canvas = {
      width: 192,
      height: 192,
      dataset: {},
      getContext: () => ({ clearRect: vi.fn(), drawImage }),
    };
    expect(() =>
      drawLeaderPortrait(
        canvas as unknown as HTMLCanvasElement,
        run.regiments![0],
        { get: () => frame } as unknown as UnitFrameCache,
      ),
    ).not.toThrow();
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(drawImage.mock.calls[0].slice(1, 5)).toEqual([0, 0, 64, 64]);
  });
  it("identifies each regiment after its leader dies through a read-only projection, without hiding or replacing soldiers", () => {
    const { run } = fixture(),
      battle = new BattleEngine({
        ...battleSetup(run),
        enemies: [{ kind: "infantry", count: 5 }],
      });
    const before = battle.store.units.length;
    const standards = regimentStandards(battle.view.store.units);
    expect(standards).toHaveLength(run.regiments!.length + 1);
    expect(standards.every((u) => u.leader)).toBe(true);
    const leader = battle.store.units.find((u) => u.team === 0 && u.leader)!;
    battle.store.hurt(leader, 1e6, 0);
    const replacement = regimentStandards(battle.view.store.units).find(
      (u) => u.regimentId === leader.regimentId,
    )!;
    expect(replacement.id).not.toBe(leader.id);
    expect(replacement.hp).toBeGreaterThan(0);
    expect(Reflect.set(replacement, "regimentId", "wrong")).toBe(false);
    expect(battle.store.units.length).toBe(before);
  });
  it("replaces the preparation columns with a full board, optional drawer and fixed fight action without mutating progress", () => {
    const { progress, run, vm } = fixture(),
      before = structuredClone(progress);
    const html = immersiveScreen(vm)!;
    expect(html).not.toContain('class="tf-intel"');
    expect(html).not.toContain('class="tf-command"');
    expect(html.match(/data-board-slot=/g)).toHaveLength(50);
    expect(html.match(/data-leader-portrait=/g)).toHaveLength(
      run.regiments!.length,
    );
    expect(html).not.toContain("tf-army-drawer");
    expect(html).toContain('data-action="fight"');
    const drawer = immersiveScreen({ ...vm, shopOpen: true })!;
    expect(drawer.match(/data-action="regiment-buy"/g)).toHaveLength(4);
    expect(drawer.match(/data-action="regiment-focus"/g)).toHaveLength(
      run.regiments!.length,
    );
    expect(progress).toEqual(before);
  });
  it.each([1, 2, 3])(
    "shows %i stars and ordinary count without XP bars or mini-armies",
    (level) => {
      const { run } = fixture(),
        g = run.regiments![0];
      g.level = level;
      const html = regimentBoard(run, g.regimentId);
      expect(html).toContain(regimentStars(level));
      expect(html).toContain(
        `aria-label="${g.memberSoldierIds.length}名普通士兵"`,
      );
      expect(html).not.toContain("data-regiment-preview");
      expect(html).not.toContain("<progress");
      expect(html).not.toContain("Lv.");
      expect(regimentSelection(run, g.regimentId)).toContain(
        'data-action="regiment-add"',
      );
    },
  );
  it.each([1, 2, 3])(
    "uses the battlefield atlas tier %i, crops transparent margins and paints exactly one leader",
    (level) => {
      const { run } = fixture(),
        g = run.regiments![0];
      g.level = level;
      const pixels = new Uint8ClampedArray(64 * 64 * 4);
      for (let y = 10; y < 45; y++)
        for (let x = 22; x < 42; x++) pixels[(y * 64 + x) * 4 + 3] = 255;
      const frame = {
        width: 64,
        height: 64,
        getContext: () => ({ getImageData: () => ({ data: pixels }) }),
      };
      const get = vi.fn(() => frame),
        drawImage = vi.fn();
      const canvas = {
        width: 192,
        height: 192,
        dataset: {},
        getContext: () => ({
          clearRect: vi.fn(),
          drawImage,
          imageSmoothingEnabled: true,
        }),
      };
      drawLeaderPortrait(canvas as unknown as HTMLCanvasElement, g, {
        get,
      } as unknown as UnitFrameCache);
      expect(get).toHaveBeenCalledWith(g.kind, 0, "idle", 0, 0, 0, level, true);
      expect(drawImage).toHaveBeenCalledTimes(1);
      const args = drawImage.mock.calls[0];
      expect(args.slice(1, 5)).toEqual([22, 10, 20, 35]);
      expect(Number(args[7]) / Number(args[8])).toBeCloseTo(20 / 35);
      expect(canvas.dataset).toEqual({ tier: String(level), drawn: "1" });
    },
  );
  it("keeps battle controls and skill but removes large intelligence and management panels", () => {
    const { vm } = fixture(),
      html = immersiveScreen({ ...vm, screen: "battle" })!;
    expect(html).toContain("tf-war-hud");
    expect(html).toContain("data-battle-canvas");
    for (const action of [
      "pause",
      "speed",
      "skill",
      "camera-in",
      "camera-out",
      "camera-reset",
    ])
      expect(html).toContain(`data-action="${action}"`);
    expect(html).not.toContain('class="tf-intel"');
    expect(html).not.toContain('class="tf-command"');
    expect(html).not.toContain("tf-unit-row");
  });
  it("uses the existing route nodes, edges and progress; only selected available nodes show an advance order", () => {
    const { progress, run, vm } = fixture();
    beginBattle(run);
    settleBattle(progress, {
      victory: true,
      reason: "victory",
      deadRosterIds: [],
      kills: 0,
      casualties: 0,
      seconds: 1,
    });
    nextStage(run);
    selectRunUpgrade(
      run,
      run.pendingOffer!.offerId,
      run.pendingOffer!.candidates[0],
    );
    const before = structuredClone(progress),
      graph = campaignMap(run.route!.mapSeed),
      node = availableNodes(run)[0];
    const html = campaignMapView(run, node.nodeId);
    expect(html.match(/data-action="route-peek"/g)).toHaveLength(
      graph.nodes.length,
    );
    expect(html.match(/<path /g)).toHaveLength(graph.edges.length);
    expect(html).toContain("data-campaign-art");
    expect(html).toContain("tf-map-standard");
    expect(routePanel(run)).toBe("");
    expect(routePanel(run, run.route!.currentMapNodeId)).toBe("");
    expect(routePanel(run, node.nodeId)).toContain('data-action="route-enter"');
    expect(
      immersiveScreen({ ...vm, screen: "map", selectedRoute: node.nodeId }),
    ).not.toContain('class="tf-command"');
    expect(progress).toEqual(before);
  });
  it.each([
    [1366, 768],
    [1920, 1080],
    [390, 844],
    [430, 932],
  ])(
    "fits %ix%i with one uniform world scale and bounded camera",
    (width, height) => {
      const world = { x: 1700, y: 1500 },
        scale = viewportFit(width, height, world);
      expect(scale).toBeGreaterThan(0);
      const point = clampCamera(
        { x: -100, y: 99999 },
        width,
        height,
        scale,
        world,
      );
      expect(point.x).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(world.y);
      const sprite = { width: 20 * scale, height: 30 * scale };
      expect(sprite.width / sprite.height).toBeCloseTo(2 / 3);
    },
  );
});
