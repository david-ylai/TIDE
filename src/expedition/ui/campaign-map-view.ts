import type { RunState } from "../model";
import { availableNodes, campaignMap, routeStage } from "../campaign/routes";
import { stages } from "../data/campaign";
import { terrains } from "../data/terrains";
import { campaignMapPresentation as P } from "../data/map-presentation";
export function campaignMapView(run: RunState, selected?: string): string {
  const map = campaignMap(run.route!.mapSeed),
    available = new Set(availableNodes(run).map((n) => n.nodeId)),
    visited = new Set(run.route!.visitedNodeIds),
    byId = new Map(map.nodes.map((n) => [n.nodeId, n]));
  return `<section class="tf-campaign" aria-label="遠征戰役地圖"><div class="tf-map-scroll" tabindex="0" aria-label="戰役地圖，可向上下檢視">
    <div class="tf-map-world" style="height:${P.height}px"><canvas data-campaign-art aria-hidden="true"></canvas>
    <svg class="tf-map-roads" viewBox="0 0 ${P.width} ${P.height}" preserveAspectRatio="none" aria-hidden="true">${map.edges
      .map((e) => {
        const a = byId.get(e.fromNodeId)!,
          b = byId.get(e.toNodeId)!;
        return `<path d="M ${a.x} ${a.y + P.topInset} C ${a.x + 25} ${a.y + 38 + P.topInset}, ${b.x - 25} ${b.y - 38 + P.topInset}, ${b.x} ${b.y + P.topInset}" class="${visited.has(a.nodeId) && visited.has(b.nodeId) ? "traveled" : visited.has(a.nodeId) && available.has(b.nodeId) ? "open-road" : ""}"/>`;
      })
      .join("")}</svg>
    ${[0, 1, 2].map((chapter) => `<div class="tf-map-region" style="top:${chapter * 450 + 40 + P.topInset}px"><span>第 ${chapter + 1} 章</span><strong>${stages[chapter * 5].chapter}</strong></div>`).join("")}
    ${map.nodes
      .map((n) => {
        const current = n.nodeId === run.route!.currentMapNodeId,
          done = visited.has(n.nodeId),
          active = available.has(n.nodeId);
        return `<button type="button" data-action="route-peek" data-node="${n.nodeId}" data-map-current="${current}" class="tf-map-node ${done ? "done" : ""} ${current ? "current" : ""} ${active ? "available" : ""} ${selected === n.nodeId ? "selected" : ""}" style="left:${n.x / 6}%;top:${n.y + P.topInset}px" ${!active ? "disabled" : ""} aria-pressed="${selected === n.nodeId}" aria-label="第${n.stageIndex + 1}關 ${terrains[n.terrainId].name}${done ? " 已完成" : active ? " 可前往" : " 未解鎖"}">
        <span class="tf-map-standard"><i data-lucide="${done ? "check" : (n.stageIndex + 1) % 5 === 0 ? "crown" : active ? "swords" : "lock-keyhole"}"></i></span><strong>${n.chapterIndex + 1}-${(n.stageIndex % 5) + 1}</strong><small>${terrains[n.terrainId].name}</small></button>`;
      })
      .join("")}</div></div></section>`;
}
export function routePanel(run: RunState, selected?: string): string {
  const node = availableNodes(run).find((n) => n.nodeId === selected),
    stage = node ? routeStage(run, node.nodeId) : null;
  if (!node || !stage) return "";
  return `<section class="tf-route-order" aria-label="選中關卡"><button type="button" class="tf-route-dismiss" data-action="route-dismiss" aria-label="關閉關卡情報" title="關閉關卡情報"><i data-lucide="x"></i></button><div class="tf-route-order-info"><span>第 ${node.stageIndex + 1} 關 · ${terrains[node.terrainId].name}</span><h2>${stages[node.stageIndex].name}</h2><p>${stage.hint}</p><div><span><i data-lucide="swords"></i>${stage.enemies.reduce((n, g) => n + g.count, 0)}</span><span><i data-lucide="coins"></i>${stage.reward}</span></div></div><button type="button" data-action="route-enter" data-node="${node.nodeId}" class="tf-primary">前往此處<i data-lucide="chevron-right"></i></button></section>`;
}
