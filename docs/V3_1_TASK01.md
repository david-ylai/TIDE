# Tidefront V3.1 Task 01

## Scope

This implementation combines the regiment task and its supplementary route-map specification. The supplement takes precedence: maximum regiment level is 3, each upgrade adds up to 5 real soldiers, and new expeditions use the route-map flow. No V2/legacy source, original stage definitions, attack-animation rules, hero skills or terrain rules were rewritten. No screenshots, recordings or ZIP files were generated. No GitHub deployment was performed.

Package version: `3.1.0-alpha.1`. Save schema: **4** (the storage key remains `tidefront.expedition.v3`).

## Structure

- `src/expedition/regiment-model.ts`: owned regiment and route-state contracts.
- `src/expedition/data/regiments.ts`: capacities, upgrade costs, unlock order and deployment geometry.
- `src/expedition/data/routes.ts`: route variants and ordinary/elite enemy scaling.
- `src/expedition/data/basic-upgrades.ts`: versioned simple reward definitions.
- `src/expedition/campaign/regiments.ts`: buy, reinforce, upgrade, sell and move/swap transactions.
- `src/expedition/campaign/routes.ts`: deterministic map, reachable nodes and copied stage variants.
- `src/expedition/battle/regiment-deployment.ts`: real individual positions, ownership and local stats.
- `src/expedition/platform/regiment-validation.ts`: membership, slot and route-history validation.
- `src/expedition/ui/regiment-view.ts`, `campaign-map-view.ts`, `regiments.css`: board, map and responsive shop.
- Existing `GameController`, save migration, reward validation and battle deployment integrate these modules. UI actions do not directly mutate game state.

## Owned Regiments

A regiment stores `regimentId`, `kind`, `name`, `level`, `slotIndex`, `memberSoldierIds` and `investedGold`. Initial soldiers remain infantry 24, spearmen 8, archers 8. Their IDs and wounds remain individual; buying a regiment does not create a 50-person combat icon.

| Action | Rule |
| --- | --- |
| Buy | New independent Lv.1 regiment with 10 soldiers; infantry 80, spearman 100, archer 100, cavalry 180 gold |
| Reinforce | +1, +10 or fill; 8/10/10/18 gold per soldier; capped at 50 |
| Lv.1 to Lv.2 | 80 gold; +5 soldiers up to cap; cumulative HP +5%, damage +3% |
| Lv.2 to Lv.3 | 120 gold; +5 soldiers up to cap; cumulative HP +10%, damage +6% |
| Full regiment upgrade | Stat improvement only; visible full-capacity notice; never exceeds 50 |
| Sell | Confirmation; floor(50% of recorded spending); remove owned soldiers and release cell |
| Free initial/legacy groups | No invented historical spending and no free refund value |

Only preparation permits these transactions. IDs are never reused after sale. No negative balances, repeated refunds or empty-army battle entry. Existing wounds still return at half maximum HP next battle; reinforcement adds new healthy individuals, not paid healing.

## Deployment Board

Five rows, ten columns, one regiment per cell. Unlocks grow from the centre frontline to connected flank/rear cells:

| Stage | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Cells | 6 | 9 | 12 | 15 | 18 | 21 | 24 | 28 | 31 | 34 | 37 | 40 | 43 | 47 | 50 |
| Fixed enemies | 60 | 90 | 132 | 178 | 225 | 304 | 376 | 479 | 594 | 682 | 901 | 1088 | 1330 | 1575 | 1680 |

Drag/drop on desktop or select-then-tap on touch: empty cells move, occupied cells swap. Locked cells reject both. Upgrade buttons remain on each occupied cell without requiring hover. Mobile board pans internally; the shop is a collapsible drawer and its battle button stays outside the scrollable content. No body scrolling.

Cells map into the existing 960 x 1120 battlefield. Each member has a radius-spaced local position; regiments are still subdivided into existing maximum-16-person AI squads. Different regiment upgrades affect only their members. Bridge deployment starts on safe banks and uses staggered friendly rows instead of pushing multiple soldiers onto obstacle edges. The hero starts relative to the actual deployed frontline, with boundary protection even when only the last archer cell is occupied. Existing formation changes retain the chosen regiment deployment rather than discarding the board. A casualty-boundary fix lets surviving off-centre formations translate toward enemies without teleportation or retaining the bounds of dead wings.

## Campaign and Rewards

New expedition: hero -> preparation -> battle -> result -> free three-choice reward -> map -> confirm connected next node -> preparation. Chapters still contain the original 15 stages; layers 5/10/15 merge. The last victory banks the run and creates no stage 16.

The map has actual nodes, roads, completed/current/available/locked states and chapter entries. Terrain variants and slightly weighted enemy compositions use cloned original stages. Side route rewards vary by only -2%/+2%. The map seed and visited path persist; reloading neither rerolls the map nor repeats rewards. Confirming a node does not start battle or award money.

New basic rewards: all-soldier health +5%, damage +5%, or armor +1 percentage point; free choice once per nonterminal victory. Existing runs retain their original seeded reward candidate/history validation and acquired abilities.

Enemy counts are fixed by stage, **not** increased in response to purchases. Ordinary HP is 75%/78%/80% by chapter, damage 60%, armor 65%. Damage is below the initial suggested range because repeated half-health casualties otherwise produced a steep attrition wall. Stages 5/10/15 retain 3/5/8 stronger individuals (125% HP, 110% damage, normal armor); the entire enemy army is not treated as elite. Hero/unit base stats, prices per soldier, terrain effects and wound rules are otherwise unchanged.

## Save Compatibility

Versions 1-3 migrate through existing rules and then to version 4. Existing roster IDs, gold, stage, wounds, abilities and reward history are retained. Legacy armies are grouped by kind in blocks of at most 50. If an old early-stage army needs more cells than the normal new-run unlock count, only its occupied legacy cells are grandfathered; soldiers are not deleted and no gold is awarded. Version 4 validates unique owners, cell occupancy and connected route history. Unknown future versions remain protected from overwrite. V2 storage is untouched.

## Verification

The automated UI audit uses DOM geometry, real clicks/touch taps, real battle flow and canvas pixel/count checks without capturing media. It covers 390x844, 430x932, 768x1024, 1024x768, 1366x768, 1440x900, 1920x1080 and 740x390, including refresh persistence and the archived V2 entry.

Reproducible checks:

```text
npm run typecheck
npm run lint
npm run test -- --maxWorkers=2
npm run build
npm run audit:v3:ui
npm run audit:v31:performance
```

### Results

- Typecheck, lint and production build: passed. The `/TIDE/` production base-path browser check passed on desktop and phone-sized viewports.
- 429 regression assertions in 59 files passed in the final two-worker batch, including all 37 route-node deployment smoke cases. Machine-readable report: `docs/audit-data/v31-regression-tests.json`.
- Seven long-campaign/determinism tests were run separately: the three new regiment campaigns and the existing four-test campaign suite passed. Combined coverage is 436 tests. The full default parallel attempt had two 5-second test timeouts; the unchanged assertions passed after limiting workers to two. An initial new regression fixture omitted the required damage timestamp; that fixture was corrected and passed in the final batch.
- Each of the three new campaigns cleared all 15 stages using earned gold, actual buy/reinforce/upgrade/move actions, real combat, active hero skills and the existing half-health wound rule. No gold was injected into these campaigns. These are viable mixed-army deployments, not a claim that every army or route wins.
- UI audit passed eight viewport sizes, including touch taps, drawer collapse/expansion, drag/swap, buy/sell/upgrade, reload, reward/map flow and V2 startup. Report: `docs/audit-data/v31-ui.json`. No media captured.
- Performance/LOD count audit passed all six army sizes at both viewport sizes. Report: `docs/audit-data/v31-performance.json`. Every LOD drew every living individual, including all 6250 soldiers plus a separate hero in the largest initial scene.

| New campaign hero | Stage 15 army | Enemies | Battle seconds | Survivors |
| --- | ---: | ---: | ---: | ---: |
| Warrior | 1535 | 1680 | 83 | 753 |
| Ranger | 1562 | 1680 | 61 | 931 |
| Mage | 1562 | 1680 | 60 | 969 |

Desktop Edge, 1366x768, first 11 simulated seconds, 20 warm-up + 200 measured ticks:

| Soldiers | Simulation mean / p95 ms | Rendering mean / p95 ms |
| --- | ---: | ---: |
| 200 vs 300 | 3.76 / 6.40 | 3.11 / 8.70 |
| 800 vs 800 | 14.30 / 22.50 | 8.11 / 13.00 |
| 800 vs 1200 | 16.80 / 24.00 | 9.70 / 13.80 |
| 1000 vs 1000 | 16.76 / 21.70 | 9.57 / 13.50 |
| 1000 vs 1500 | 23.23 / 30.10 | 12.06 / 17.70 |
| 2500 vs 3750 | 61.74 / 80.00 | 29.82 / 33.60 |

The phone-sized 390x844 viewport on the same desktop measured 60.48 ms simulation and 30.51 ms rendering at 2500 vs 3750. This is **not an iPhone benchmark**. These measurements are per simulation step and render, not measured display FPS. The largest case exceeds the 50 ms budget of the 20 Hz simulation before rendering; it is an integrity/stress pass, **not a smooth real-time performance pass**. The audit covers the opening 11 seconds, not a full maximum-size battle or a sustained 4x-speed session.

## Remaining Limits

- The 2500-versus-3750 stress scene uses an explicit mixed troop composition; arbitrary all-large-radius enemy compositions may exceed the current deployment area's packing capacity and are rejected rather than overlapped or hidden.
- Desktop responsive tests do not establish iOS Safari performance, touch-device latency or App Store readiness.
- The owned-army maximum is 50 regiments x 50 soldiers. Reaching it through ordinary campaign gold is not guaranteed by the 15-stage economy.
- The 16-person squad movement and existing AI remain in use. This is not a rewrite of late-battle pathfinding or terrain-specific crowd behavior.
