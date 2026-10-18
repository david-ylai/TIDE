import { stages } from "../data/campaign";
import { routeRules as R } from "../data/routes";
import { troops } from "../data/balance";
import type { RunState, StageDefinition } from "../model";
import type { CampaignMapNode, CampaignMapEdge } from "../regiment-model";
import { rewardSeed } from "./rewards";
import { highlandStages, highlands } from "../data/highlands";

export function campaignMap(seed: number): {
  nodes: CampaignMapNode[];
  edges: CampaignMapEdge[];
} {
  const nodes: CampaignMapNode[] = [],
    edges: CampaignMapEdge[] = [];
  for (let i = 0; i < stages.length; i++) {
    const merge = i === 0 || (i + 1) % 5 === 0;
    const variants = merge ? [R.variants[1]] : R.variants;
    const chapter = Math.floor(i / 5);
    for (const [v, variant] of variants.entries())
      nodes.push({
        nodeId: `${i}:${variant.id}`,
        stageIndex: i,
        chapterIndex: chapter,
        terrainId: highlandStages[i + 1]
          ? "highland"
          : merge
            ? stages[i].terrain
            : R.chapterTerrains[chapter][(v + (seed % 3) + i) % 3],
        enemyVariantId: variant.id,
        rewardModifier: merge ? 1 : variant.rewardModifier,
        x: variant.x,
        y: 55 + i * R.rowHeight,
      });
    if (i)
      for (const from of nodes.filter((n) => n.stageIndex === i - 1))
        for (const to of nodes.filter((n) => n.stageIndex === i))
          edges.push({ fromNodeId: from.nodeId, toNodeId: to.nodeId });
  }
  return { nodes, edges };
}
export function initialiseRoute(run: RunState): void {
  if (run.route) return;
  run.route = {
    mapSeed: rewardSeed(run.id, 0),
    currentMapNodeId: `${run.stage}:center`,
    selectedNextNodeId: null,
    visitedNodeIds: Array.from({ length: run.stage }, (_, i) => `${i}:center`),
  };
  if (run.result?.victory)
    run.route.visitedNodeIds.push(run.route.currentMapNodeId);
}
export function availableNodes(run: RunState): CampaignMapNode[] {
  if (run.phase !== "map" || !run.route || run.banked) return [];
  const map = campaignMap(run.route.mapSeed);
  const reachable = new Set(
    map.edges
      .filter((e) => e.fromNodeId === run.route!.currentMapNodeId)
      .map((e) => e.toNodeId),
  );
  return map.nodes.filter(
    (n) =>
      n.stageIndex === run.stage &&
      reachable.has(n.nodeId) &&
      !run.route!.visitedNodeIds.includes(n.nodeId),
  );
}
export function enterRoute(run: RunState, nodeId: string): boolean {
  if (!availableNodes(run).some((n) => n.nodeId === nodeId)) return false;
  run.route!.selectedNextNodeId = nodeId;
  run.route!.currentMapNodeId = nodeId;
  run.phase = "preparation";
  return true;
}
export function routeStage(
  run: RunState,
  nodeId = run.route?.currentMapNodeId,
): StageDefinition {
  const map = run.route ? campaignMap(run.route.mapSeed) : null;
  const node = map?.nodes.find((n) => n.nodeId === nodeId);
  const original = stages[node?.stageIndex ?? run.stage];
  const stage = structuredClone(original);
  if (node) {
    stage.terrain = node.terrainId;
    stage.reward = Math.floor(stage.reward * node.rewardModifier);
  }
  if (run.regiments && highlandStages[stage.id]) {
    stage.highlandId = highlandStages[stage.id];
    stage.terrain = "highland";
    stage.hint = highlands[stage.highlandId].hint;
  }
  if (run.rewardVersion !== "basic") {
    if (run.regiments)
      stage.enemies = stage.enemies.map((g) => ({
        ...g,
        count: g.count * R.enemyHorde.count,
      }));
    return stage;
  }
  const variant =
    R.variants.find((v) => v.id === node?.enemyVariantId) ?? R.variants[1];
  const total = Math.round(
    R.expectedArmy[stage.id - 1] * R.enemyRatios[stage.id - 1],
  );
  const weighted = stage.enemies.map((g) => ({
    ...g,
    weight: g.count * (g.kind === variant.favoredKind ? 1.1 : 1),
  }));
  const sum = weighted.reduce((n, g) => n + g.weight, 0);
  let remaining = total;
  stage.enemies = weighted.map((g, i) => {
    const count =
      i === weighted.length - 1
        ? remaining
        : Math.floor((total * g.weight) / sum);
    remaining -= count;
    return { kind: g.kind, count: count * R.enemyHorde.count };
  });
  // Route composition shifts stay small and reuse the original encounter roles.
  stage.hint = `${stage.hint} 敵軍單兵較弱，留意包圍與兵種克制。`;
  stage.enemyScale = 1;
  if (highlandStages[stage.id]) {
    stage.highlandId = highlandStages[stage.id];
    stage.terrain = "highland";
    stage.hint = highlands[stage.highlandId].hint;
  }
  return stage;
}
export function estimatedPower(stage: StageDefinition): number {
  return stage.enemies.reduce(
    (n, g) =>
      n + g.count * Math.sqrt(troops[g.kind].hp * troops[g.kind].damage),
    0,
  );
}
