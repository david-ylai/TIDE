# Tidefront V3 - expedition architecture

The full-field battle HUD, commander-token deployment board and parchment
campaign UI are documented in [V3_1_UI_REMAKE.md](V3_1_UI_REMAKE.md). These replace
the older three-column screens and miniature-army preparation preview only;
the individual-soldier battle, recovery and save rules below remain unchanged.

The isolated three-round decision trial is documented in
[V3_1_DECISION_TRIALS.md](V3_1_DECISION_TRIALS.md). It reuses the existing
GameController and v7 validation with an optional reward policy and namespaced
storage; production chapter data and gameplay defaults are unchanged. Human
replay-value feedback is still required before expanding the trial design.

Current version: 3.1.0-alpha.2. The latest shared enemy/player regiment commands, height-aware arrow rules, 85% casualty recovery and save v7 are documented in [V3_1_REGIMENT_REPAIR.md](V3_1_REGIMENT_REPAIR.md). This supersedes the permanent-casualty rule in [V3_1_REGIMENT_LEADERS.md](V3_1_REGIMENT_LEADERS.md), which still documents independent leaders and per-person preparation previews. Existing battlefield geometry and navigation remain in [V3_1_ASSAULT.md](V3_1_ASSAULT.md). The sections below retain the original 3.0 context where not superseded. This is not finished art or a certified iOS build.

## Four implementation gates

1. Individual combat: four unit roles, independent HP, windup/impact timing, squads, gap filling, collision and hero escort.
2. Expedition lifecycle: purchased roster, half-health casualties, total-wipe end, gold recruitment, persistent profile and isolated saves.
3. Content and scale: 3 chapters / 15 encounters, spatial terrain, capped meta growth and 1000 vs 1000 simulation audits.
4. Integration: responsive playable UI, automatically framed battlefield, replaceable visual assets, browser click tests and V2 compatibility.

Gate status is tracked in `V3-IMPLEMENTATION.md`. Automated victory is a regression signal, not evidence that the final game is already fun or well balanced.

## File ownership

```text
src/main.ts                         selects V3 or preserved ?version=2
src/v2-entry.ts                     original UI/controller/save namespace
src/expedition/
  model.ts                         shared contracts, no rendering dependencies
  data/balance.ts                  unit/hero stats, prices, simulation constants
  data/terrains.ts                 spatial zones and physical obstacles
  data/chapters/                   three separate five-stage encounter lists
  data/campaign.ts                 chapter assembly and capped meta upgrades
  battle/soldier-store.ts          each soldier's HP, position and action state
  battle/spatial-index.ts          RBush broad phase and local target queries
  battle/deployment.ts             squad allocation, role bands and reformation
  battle/movement.ts               local engagement, escort and movement ordering
  battle/squad-tactics.ts          approach lanes and committed cavalry backline routes
  battle/steering.ts               local friendly avoidance and bounded rank detours
  battle/motion.ts                 resolved travel, stable facing and charge accounting
  battle/collision.ts              friendly soft / hostile hard separation
  battle/terrain.ts                point queries, constraints, bridge waypoint
  battle/combat.ts                 attack timing, arrows, charges and hero skill
  battle/engine.ts                 fixed-step system ordering and termination
  campaign/progress.ts             recruitment, rewards, recovery and meta actions
  platform/storage.ts              StoragePort, save validation and migrations
  rendering/unit-cache.ts          bounded-size procedural/sprite frame cache
  rendering/pixel-unit.ts          original pixel fallback silhouettes and weapon poses
  rendering/terrain-art.ts         cached procedural terrain backdrop
  rendering/renderer.ts            camera, units, remains and effects only
  ui/view.ts + game.css            responsive views, text and selectors
  app/game-controller.ts           actions, lifecycle, storage and frame scheduling
  app/battle-clock.ts              1x / 2x / 4x fixed-step scheduling and bounded catch-up
src/data/unit-visuals.ts            the sole formal-unit-art entry point
src/rendering/                     shared SpriteAtlas and visual definitions
tests/expedition-*.test.ts          V3 regression and scale tests
scripts/audit-expedition-ui.mjs     real browser navigation/click/screenshot audit
```

The battle module has no DOM, storage or image-size dependencies. The UI calls controller actions. Campaign mutations belong to pure-domain actions; neither the renderer nor data configuration resolves damage. V2 remains in place and `legacy_v1/` is unchanged.

## Battle ordering

### V3.1 command ownership (2026-11-29)

For grouped armies, `RegimentFormation.update` is an intent planner only. It
chooses the target squad, physical contact frontage, two-dimensional heading,
wait/re-engage state and charge-bracing intent. It never writes squad anchors or
soldier positions. Contact uses the remaining living enemies, not empty original
slots or global Y coordinates. Claim lanes stay within the real contact width and
the existing pursuit leash, so a lone sideways archer remains reachable.

`advanceRegimentSquads` in `formation-march.ts` is the only grouped-squad anchor
writer. It consumes commands, existing cavalry flank goals and shared highland
waypoints. Highland turns pace against a reachable member rather than a centroid
inside a cliff. Ramp slots compress to the existing opening without changing
collision radii, terrain geometry or movement stats. `squad-tactics.ts` and
`highland-tactics.ts` resolve routes for the commanded target, not a competing
target selection. Individual movement retains local avoidance, legal short
pursuit, contact fighting, firing/retreat and collision; it does not decide march
anchors. Dead commanders do not remove these runtime commands.

Ungrouped legacy armies retain `FormationMarch.advance` and their existing
support-slot flow. The engine still only schedules its fixed-step systems. No
balance, level, UI, save-schema or V2 changes are required by this convergence.

Contract tests count ordinary members, leaders and the global hero separately.
Rendering tests compare living IDs at every LOD; corpse draws are additional
presentation, not living soldiers. Simulated canvases provide a real container
rectangle so uniform viewport projection is exercised. Save tests target v7 and
the existing per-regiment `round(casualties * 0.85)` recovery with stable IDs.

Short regressions live in `tests/expedition-command.test.ts`: the captured
three-archer geometry, seeded early openings, commander death, bridge charge,
cavalry backline damage and rear-ramp infantry/pike support. Final acceptance
uses the existing earned-gold three-class campaign fixtures and one full suite;
failures are followed only by relevant short cases. Browser audits do not capture
screenshots or video. See `V3_1_COMMAND_CONVERGENCE.md` for measured results.

The isolated short performance pass is recorded in
[V3_1_PERFORMANCE_PASS.md](V3_1_PERFORMANCE_PASS.md). An optional
`BattleStepObserver` marks phase boundaries without exposing mutable battle data.
Collision candidates retain their original order and all three separation
passes, while a weakly owned workspace reuses scratch buffers. No-op projection
is skipped only on proven free, obstacle-free endpoints; highland segment
constraints always run. Exact before/after replay audits remain in the existing
performance script; short checks are not a replacement for release acceptance.

The controller uses BattleClock to accumulate elapsed time at 1x, 2x or 4x and runs the same 20 Hz fixed step. Rendering is independent. Pausing and background visibility stop simulation and cooldowns; resuming never fast-forwards hidden time. Catch-up is bounded on slow devices; overload reduces effective real-time speed rather than skipping collisions or changing combat delta.

Each step: rebuild local spatial index -> move squad anchors and soldiers -> three separation passes with obstacle projection -> derive actual movement/facing/charge -> rebuild index -> resolve committed attack impacts -> check army wipe, victory or safety timeout.

Squads contain up to 16 people. They steer and assign slots only; damage never uses squad population as an aggregate multiplier. Every soldier has an independent ID, target, HP, windup, impact, cooldown and charge distance. Depleted rows recenter and refill; anchor recovery subtracts **both** X and Y slot offsets to avoid drift. Arrival epsilon stays below a swamp-slowed per-tick step.

Heavy infantry holds the front with armor. Spearmen can stop an approaching, front-facing charge. Squads approach separate nearby enemy groups rather than all converging on the enemy army centroid. On open maps, cavalry commits to an enemy ranged squad: move outward, bypass the front, then turn into the backline. It only fights a blocking melee unit at actual contact, rather than chasing distant front ranks. Both armies use these rules. The bridge disables this open-ground raid; dead ranged squads release the order. Cavalry uses its existing movement stat, and charges still require traveled distance and a cooldown.

Cavalry deploys on the wings, with extra columns/rows for large populations. Each rider independently completes outward/bypass/attack phases, so a stopped squad leader cannot freeze the wing. Living ranged targets remain committed; eliminated targets release the raid. A physical enemy screen takes priority over a farther locked target.

Local friendly avoidance follows same-direction traffic instead of repeatedly dodging it. Free detours remain committed briefly; a fully blocked unit waits 0.2 seconds before retrying. Slot arrival has a dead zone and resume threshold, while moving anchors keep slow terrain advances from stalling. Long detours require an engagement or recovery request and both legs must pass obstacle checks, including on bridge maps. Exhausting three quick recovery attempts changes to slower retries rather than permanently abandoning movement. Motion animation and charge distance use post-collision travel, so tiny collision corrections do not animate a sprint. These transient orders are not saved.

Soft/hard circle distances and all three separation passes are retained. A conservative RBush candidate list is reused between passes, with a rebuild for unusually large corrections. Avoidance never teleports units or disables collisions.

Archers stop in range and only briefly retreat at close distance. A hero escorts nearby infantry/spearmen rather than chasing on a separate whole-map path. A hero's surviving alone does not postpone an army wipe. Active skill definitions are in `data/hero-skills.ts`: warrior radius/reach 62, damage 52, windup 0.4 seconds and 12 targets; ranger radius 65, reach 340, damage 38, windup 0.3 seconds and 6 targets/arrows; mage radius 60, reach 320, damage 48, windup 0.25 seconds plus 0.55-second delay and 16 targets. Cooldown remains 12 seconds. The warrior follows its living caster during windup and is cancelled if the hero dies first; an empty circle consumes no cooldown. Presentation consumes immutable events and truthful impact radii, never resolves damage.

RBush is the established spatial-query dependency rather than scanning every unit pair: <https://github.com/mourner/rbush>. Circle separation and steering are game-specific, not a full rigid-body physics simulation. The bridge uses a deliberately simple central-opening waypoint, not a general navigation mesh.

## Task 05 AI ownership

- `data/ai-rules.ts` holds pursuit/claim weights, archer hysteresis and cavalry route budgets. It changes no unit HP, damage, armor, prices or terrain effects.
- `battle/local-targeting.ts` scores nearby reachable melee targets using the existing RBush, stable IDs, front/lane alignment and reusable target claim counts. Physical blockers override distant pursuits; a small knockback does not constantly swap an otherwise valid contact target. Movement ends at weapon reach rather than at the target center.
- `battle/ranged-distance.ts` owns transient firing/retreat state: preferred range is 82% of terrain-adjusted maximum, danger 46, resume 74, reevaluation 0.15s, transition cooldown 0.6s, retreat leash 80. A real melee threat may cancel an unreleased draw; arrows already released still resolve once. Blocked retreat falls back to defensive fire, not indefinite freezing. Retreat steering rejects a detour back toward its threat.
- Existing `formation-slots.ts` reserves nearby rear squads for depleted front lanes on the 0.7s refresh, retains engaged slots and assigns individual vacancies uniquely. Reformation moves bodies normally. Leading reachable lanes pace the army; the bridge uses leading-row origins, full-row clearance and distinct columns rather than projecting everyone onto the same wall-edge point.
- Melee knockback tolerance never keeps an archer locked outside its actual firing range when a legal in-range replacement exists. A regression test covers both target selection and the resulting attack start.
- On obstacle maps, cavalry's non-flanking fallback joins the existing shared formation march instead of independently driving every wing into the same entrance. Distinct squad homes and ordinary body movement are preserved. Exhausted/depleted front recovery and one-tick clearance lookahead are restricted to obstacle queues; healthy open-field pacing remains unchanged.
- Constrained cavalry also participates in same-kind reserve assignment. Non-raiding cavalry uses the shared legal melee-target scoring instead of choosing an out-of-leash archer and discarding the entire decision. Archer post-retreat cooldown holds the resume-fire safety band while allowing fire, so support slots cannot immediately pull it back toward a threat.
- Existing `squad-tactics.ts` distributes cavalry wing choices using lane claims and pike exposure. A no-progress/deadline failure changes sides, then falls back to a frontal approach for 8s after two failed attempts. Each rider retains its independent outward/bypass/runup/impact/reform phases; actual motion and the existing combat system still own charge validity and damage.
- These additions are runtime-only fields on soldiers/orders, not changes to roster, campaign or save schema. All sides use the same rules. No new AI engine, per-soldier A*, timers, all-army collision scans or renderer combat mutations were introduced.
- `npm run audit:ai` runs eight seeded natural scenarios through the real engine, writes metrics plus named failed gates, and exits nonzero on failure. `scripts/ai-metrics.ts` is an observation-only instrument; its extra queries are outside simulation/AI timing. The optional attack-start observer measures range at actual initiation, not after another soldier's knockback. Engine timing is opt-in and disabled in normal play.
- Metrics distinguish continuously available rear-slot assignment from physical arrival through an occupied front, and retreat-state oscillation from ordinary path/collision direction changes. Unresolved/censored observations and raw motion reversals remain in the report; they are not silently counted as successful fills.
- Participation is also reported per side and troop kind, including deaths and survivors without an attack, so aggregate ratios cannot conceal an inactive cavalry wing or rear rank.

## Expedition and resources

New runs start with 40 purchased-roster soldiers and 120 gold. Recruitment adds permanent roster IDs for that run. The default is no combat recruitment or automated spawning.

Victory grants stage supply plus kill gold **once**, during settlement. Survivors start the next battle at full maximum HP; casualties start at 50% of maximum HP. A second casualty does not compound to 25%. Wounds do not delete purchased soldiers. A wipe ends the run before recovery; there is no same-stage defeat-gold farming loop. A 180-second safety timeout also ends an unresolved run and is explicitly displayed, rather than hanging indefinitely.

Gold only recruits. Permanent points are banked at terminal settlement, once; meta upgrades are capped at five levels and only available outside an active run. Fresh runs snapshot those bonuses. Ending an untouched opening run grants zero points, so the exit action cannot farm growth.

The economy smoke tests spend only earned gold. The warrior uses a ranged-support rotation (3 infantry, 2 spearmen, 4 archers, 1 cavalry); ranger/mage use the existing mixed rotation (2 infantry, 1 spearman, 2 archers, 1 cavalry). The runs grow beyond 1000 soldiers without injected money or restored wounds. The original warrior purchase rotation lost the last encounter after removing remote melee-skill targeting; this is recorded rather than weakening enemies or allowing a wipe to count as victory. Different purchases and skill timing can still lose.

## Saves and platform boundary

V3 uses `tidefront.expedition.v3`, schema version 1. V2 keys are neither read as V3 nor overwritten. There is intentionally no automatic conversion from V2's incompatible morale/full-recovery/XP rules.

`migrateExpeditionSave` is the validation/migration entry point for future schema revisions. Unknown versions and damaged saves are preserved and put the new session into visibly warned temporary mode. Interrupted battles reload into preparation with the same roster; no rewards were settled. Settlement reloads cannot rebank points. Browser storage exceptions show a warning rather than breaking battle startup.

`StoragePort` is the platform adapter boundary. Battle simulation and visual configuration can be reused in a worker or native shell without importing UI. An actual Capacitor project, Xcode signing, iPhone thermal/memory testing and App Store submission are **not** included in this release.

## Terrain and camera

- Plains: open space for frontage and flanking.
- Bridge: solid obstacles physically funnel units through a 170-unit opening.
- Swamp: only units in the mud move at 52% speed and cannot accumulate charge.
- Forest: only units inside cover have 60% ranged reach and slower movement.
- Highland: standing on either stone platform gives 128% ranged reach, for either army.

World resolution is 960 x 1120, independent of browser width. Canvas uses equal-ratio `object-fit: contain`. An internal camera fits the living units with margins, at a maximum 1.75x zoom for early small armies, and smoothly returns to an overview as armies spread. Every live soldier is still submitted for drawing at every LOD.

Desktop >=1200px uses intelligence / battlefield / command columns. Tablet 768-1199px uses battlefield plus a command column. Mobile <768px uses HUD / battlefield / fixed command rows with internal list scrolling. Short landscape phones use a compact side panel. Start and skill controls do not scroll away with the list.

## Deferred art contract

Formal images are optional. The current UI follows the selected Tiny Swords-style direction using original Canvas pixel silhouettes, bright terrain, banners, troop portraits and compact commands. No official Tiny Swords sprite pack is bundled. Characters stay upright; their weapons follow facing and attack phase, avoiding whole-character spinning. All five LODs still represent one actual soldier per logical soldier; effects may be limited but populations may not.

To replace art, edit an entry in `expeditionUnitVisuals` or `expeditionHeroVisuals` in `src/data/unit-visuals.ts`. All four troops and three heroes have independent LOD/asset entries:

1. Assign player/enemy PNG or sprite-sheet data independently for each LOD.
2. Supply `frameWidth`, `frameHeight`, `anchorX`, `anchorY`, and idle/walk/attack/hit/death frame definitions.
3. Use `displayWidth` / `displayHeight` for logical visual size. Image pixel dimensions never become collision radii, reach or speed.
4. Keep source atlases modest. V3 normalizes frames into small 64x64 cached canvases, with up to eight sampled phases and eight normalized facing directions. Procedural idle/walk states reuse fewer frames. It does not redraw large source PNGs for every person every frame.
5. Attack phases remain synchronized to engine windup/impact, not to an artist changing frame sizes or frame rate.

`SpriteAtlas` handles asset loading and malformed frame layouts. A failed load or failed draw falls back to the procedural soldier. Missing images never block startup. V2's original atlas tests remain active.

No official art, particles-as-soldiers, hidden population thinning, aggregate combat resolution or native release is claimed.

## Reproducible checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run audit:v3
npm run dev -- --host 127.0.0.1 --port 5174 --strictPort
# In another terminal:
npm run audit:v3:ui
```

The browser audit uses isolated contexts, not the player's saved browser profile. On Windows it uses installed Edge; other systems require `npx playwright install chromium`. `PLAYWRIGHT_CHANNEL` can select another installed channel. Screenshots and the JSON report go to `artifacts/v3/`.

Development-only `?lab=1000` starts a non-saving 1000 vs 1000 procedural battle. `window.tidefrontDiagnostics` is a read-only snapshot of timing/counts, not a state mutation API. `?version=2` opens the preserved V2.

## Remaining product work

- Human playtests for pacing and counter readability; scripted wins do not establish fun or accessibility.
- Balance the early area-skill wipe and narrow late-game winning margins without turning meta upgrades into a mandatory grind.
- Profile real iPhones before choosing whether a worker/GPU renderer is necessary. Desktop/headless timing is not an iOS performance guarantee.
- Import the user's art style through the atlas boundary after gameplay testing.
- More elaborate maps require a navigation implementation beyond the current bridge waypoint.
- The existing development toolchain has known audit findings; production dependencies reported zero vulnerabilities. Do not expose dev/test servers publicly.
