# V3.1 immersive UI remake

## Scope and reference

The four supplied reference images guide composition only: full-field armies,
parchment cartography and draggable commander tokens. No source-game characters,
icons or imagery were copied. Tidefront's existing atlas/cache and procedural
terrain remain the source of unit art.

This pass changes presentation and controller UI actions, not combat rules,
AI, prices, recovery, campaign content or save v7. The preparation portrait is
an explicit commander-token interface, not a replacement for individually
rendered soldiers in battle.

## Screens

1. Preparation: the full-width 5x10 board is the primary surface. A cell shows
   one large cropped leader portrait, troop type, stars and ordinary headcount.
   Selection exposes a compact contextual +5 / detail / sell command.
   Recruitment and the owned roster are in an optional drawer. The battle
   button stays in a separate fixed footer, outside all scrolling regions.
   Desktop drag/drop, touch source/destination selection, wings, zoom and
   native board panning retain all 50 slots.
2. Battle: the canvas covers the entire viewport. A translucent HUD contains
   stage, both forces, time, speed and pause. Camera controls and hero skill
   remain floating controls rather than sidebars. Settings are collapsible.
   Small per-regiment identification pennants are additive decoration and
   do not replace any soldier or depend on leader survival.
3. Map: original parchment cartography, mountain/forest sketches, a river,
   dotted roads and banner nodes fill the main surface. Visited, available,
   selected and locked nodes have different presentation. Only selecting a
   reachable node opens an advance order. Graph nodes, edges and progress
   remain the original data; UI-only top inset keeps banners below the HUD.
   Selecting/dismissing information preserves map scroll and does not save.

## Main files

- ui/immersive-view.ts: live screen composition using existing controller actions.
- ui/regiment-view.ts and ui/preparation.css: leader tokens, selection and drawer.
- ui/campaign-map-view.ts and ui/immersive.css: full-field HUD and cartographic UI.
- app/game-controller.ts: drawer/focus actions, portrait/map painting and preserved
  map/board scroll; state-changing transactions still use existing campaign APIs.
- rendering/leader-portrait.ts: same atlas tier/leader frame, transparent padding
  crop, equal-axis fit and safe uncropped fallback.
- rendering/renderer.ts and rendering/viewport.ts: container-sized backing store,
  one uniform world-to-screen scale and bounded camera pan/zoom. Canvas dimensions
  no longer force a world-aspect letterbox or anisotropic character scaling.
- rendering/campaign-map-art.ts: original deterministic cartographic illustration.
- rendering/regiment-standards.ts: readable army identification with no game-state
  mutation. model.ts / battle/view.ts expose only a frozen regimentId getter.
- data/map-presentation.ts: display geometry only, not campaign coordinates.

## Verification

Related unit tests cover token fields, stars, member counts, transparent crops,
atlas fallback, equal aspect scaling, read-only pennants, contextual purchases,
map graph identity, locked nodes and unchanged progress.

scripts/audit-immersive-ui.mjs uses isolated browser storage and reports numbers
only. It checks 1366x768, 1920x1080, 390x844, 430x932, 768x1024, 1024x768 and
740x390. Operations include purchase, +5, insufficient gold, sale, drag or
cross-wing touch swap, zoom, full-field battle, pause/speed/camera, original
37-node map selection/dismiss/entry and a migrated-slot fixture reaching cell49.
Pixel probes check nonblank portraits/map/canvas without taking screenshots.
The old audit-regiment-board.mjs entry point now runs this replacement UI audit.

No full campaign combat simulation, large army stress test, screenshot,
recording, ZIP or automatic deployment belongs to this pass.

Final verification: typecheck, lint, 69 related unit tests and one production
build passed. All seven browser dimensions passed the operations above, with
no page errors or body overflow and cell49 still deployable. The short live
audit counted 227 soldiers alive and 227 drawn, plus the hero. Production
output also passed recruitment, reload and battle-entry checks at 1366x768
and 390x844, with 238 alive and 238 drawn after recruitment. Archived V2
JS/CSS hashes remained unchanged. This is not a large-army performance claim.
