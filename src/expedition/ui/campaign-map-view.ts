import type { RunState } from "../model";
import { availableNodes, campaignMap, routeStage } from "../campaign/routes";
import { stages } from "../data/campaign";
import { terrains } from "../data/terrains";
import { routeRules } from "../data/routes";
export function campaignMapView(run: RunState): string {
  const map = campaignMap(run.route!.mapSeed),
    available = new Set(availableNodes(run).map((n) => n.nodeId)),
    visited = new Set(run.route!.visitedNodeIds),
    byId = new Map(map.nodes.map((n) => [n.nodeId, n]));
  return `<section class="tf-campaign"><header><strong>遠征路線</strong><span>選擇下一個戰場</span></header><div class="tf-map-scroll"><div class="tf-map-world" style="height:${routeRules.height}px"><svg class="tf-map-roads" viewBox="0 0 600 ${routeRules.height}" aria-hidden="true">${map.edges
    .map((e) => {
      const a = byId.get(e.fromNodeId)!,
        b = byId.get(e.toNodeId)!;
      return `<path d="M ${a.x} ${a.y} C ${a.x} ${a.y + 45}, ${b.x} ${b.y - 45}, ${b.x} ${b.y}" class="${visited.has(a.nodeId) && visited.has(b.nodeId) ? "traveled" : ""}"/>`;
    })
    .join("")}</svg>${map.nodes
    .map((n) => {
      const current = n.nodeId === run.route!.currentMapNodeId,
        done = visited.has(n.nodeId),
        active = available.has(n.nodeId);
      return `<button type="button" data-action="route-peek" data-node="${n.nodeId}" data-map-current="${current}" class="tf-map-node ${done ? "done" : ""} ${current ? "current" : ""} ${active ? "available" : ""}" style="left:${n.x / 6}%;top:${n.y}px" ${!active ? "disabled" : ""} aria-label="第${n.stageIndex + 1}關 ${terrains[n.terrainId].name}${current ? " 目前位置" : ""}"><i data-lucide="${current ? "flag" : done ? "check" : (n.stageIndex + 1) % 5 === 0 ? "crown" : active ? "mountain" : "lock-keyhole"}"></i><strong>${n.chapterIndex + 1}-${(n.stageIndex % 5) + 1} ${terrains[n.terrainId].name}</strong><small>${current ? "目前位置" : done ? "已完成" : active ? "可前往" : n.stageIndex % 5 === 0 ? "下一章入口" : "未抵達"}</small></button>`;
    })
    .join("")}</div></div></section>`;
}
export function routePanel(run: RunState, selected?: string): string {
  const node = availableNodes(run).find((n) => n.nodeId === selected),
    stage = node ? routeStage(run, node.nodeId) : null;
  return `<div class="tf-panel-heading"><span class="tf-overline">戰役地圖</span><h2>選擇行軍路線</h2></div><div class="tf-scroll tf-route-detail">${node && stage ? `<strong>${stages[node.stageIndex].name}</strong><h3>${terrains[node.terrainId].name}</h3><p>${terrains[node.terrainId].effect}</p><dl><dt>敵軍預估</dt><dd>${stage.enemies.reduce((n, g) => n + g.count, 0)} 人</dd><dt>通關賞金</dt><dd>${stage.reward} 金幣</dd></dl><p>${stage.hint}</p>` : `<p>請選擇亮起的路線節點。</p>`}</div><div class="tf-panel-foot"><button type="button" data-action="route-enter" data-node="${node?.nodeId ?? ""}" class="tf-primary" ${node ? "" : "disabled"}>前往此處<i data-lucide="chevron-right"></i></button></div>`;
}
