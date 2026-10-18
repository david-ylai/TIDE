# V3.1 Preparation and Highland Horde Pass

Scope: the existing V3.1 engine and save version 5. No V2 code, new troops,
heroes, extra stages, screenshots, video recordings or archives are introduced.

## Preparation

- `ui/regiment-view.ts`: each occupied cell contains one +5 purchase, equipment
  portrait, troop name, level, member count and kill-progress bar. Selecting a
  regiment exposes its sell action and optional detailed statistics in the shop.
- `campaign/regiments.ts`: `regimentPurchase` produces the exact count, price
  and required capacity. `addRegimentMembers` atomically adds up to five actual
  roster members, extends capacity only as needed and charges the troop's price
  per added member. The last purchase below fifty charges only the remaining
  people. Levels, kills, existing soldier IDs and wounds are unchanged.
- `app/game-controller.ts` owns purchases and board navigation. The previous
  separate expansion/reinforcement UI actions are no longer exposed. Their
  domain helpers remain for older fixtures and compatibility; there is no
  second roster system or paid combat-level upgrade.
- `ui/preparation.css`: a main board and right-hand shop on desktop; a board,
  compact two-column shop and anchored start row on phones. Body scrolling and
  board horizontal scrolling are disabled. Smaller screens page between the
  left/right five columns, retain all fifty positions and allow cross-page
  selection/moves. Only the board/shop contents can scroll vertically.
- No serialized fields were added. Existing capacities, investments, kills,
  equipment levels and soldier ownership remain valid in save version 5.

## Actual Highland Geometry

All three variants use a 400 x 220 platform at (650, 310), formerly 690 x 260.
The front cliff is (630, 530, 440, 20). Side cliffs enclose the platform; rear
openings connect to the same ramps used by navigation, deployment and drawing.

| Stage | Variant     | Rear ramp(s), world units                   |
| ----- | ----------- | ------------------------------------------- |
| 6     | single-rear | x=700, width=100, y=220, height=102         |
| 9     | twin-rear   | x=700 and 900, width=100, y=220, height=102 |
| 13    | narrow-rear | x=815, width=70, y=220, height=102          |

Guard centers are (730, 440) and (970, 440). Each holds at most fifty archers
with distinct valid positions. Remaining enemies deploy on legal lowland cells.
Ground texture is faint small grass/stone speckling, not a large tiled grid.
The frontal warning label was removed; rear entry markings remain.

## Arrow Occlusion

`BattleTerrain.attackRange` is the single range calculation. An archer on high
ground receives +160 world units once; its base stats are never mutated.

Lowland-to-platform rays must enter through a legal rear ramp opening. Frontal
cliffs and crossing the solid mountain block them. Elevated defenders can fire
downhill. Acquisition, attack start, release and damage share `canAttack`.
Homing arrows cancel when a moving target becomes occluded. Piercing arrows
clip their travelled segment at terrain instead of continuing through it.
Damage uses the projectile's launch position, not the shooter's later position.

## Real Enemy Horde

`routeRules.enemyHorde` scales the previous V3.1 armies: count x3, health x0.3,
damage x0.3, armor x0.7; movement speed and troop roles stay unchanged. The
initial health/damage x0.4 experiment caused the earned-gold warrior campaign to wipe
at stage 2, so enemy damage was reduced to x0.3. After the crowd fix, the ranger's
5040-enemy finale still exceeded 180 seconds with 118 enemies left, so enemy
health was also reduced to x0.3 to accelerate actual frontline deaths rather
than extending the battle limit. Existing chapter/elite
scales still apply once. Player prices, stats, rewards and wound rules are kept.

Actual enemies per stage:
180, 270, 396, 534, 675, 912, 1128, 1437, 1782, 2046, 2703, 3264, 3990, 4725, 5040.

The deployment capacity is now 8000 per side; the player roster cap remains 2500. No counts are silently clamped, merged or hidden by LOD.

## Verification

- All 15 stage counts and all connected route variants: exact deployment,
  legal initial positions, finite movement and conserved live/dead counts.
- Actual infantry and cavalry rear-ramp assault: elevation, route positions,
  no wall crossing, real melee damage and defender kills checked.
- Pikes: real second-line damage, with a living infantry screen and legal LOS.
- Arrows: blocked frontal acquisition/release, legal rear damage, downhill
  damage, moving shooter/target and piercing terrain-stop tests.
- Eight browser viewports: 390x844, 430x932, 768x1024, 1024x768,
  1366x768, 1440x900, 1920x1080 and 740x390. Buy/sell/+5, tap swap,
  desktop drag, start, body overflow and actual canvas pixels checked.
- All fifty late-game cells are reachable on phone and desktop; bottom-row
  purchase, sell and the anchored start action pass hit testing.
- 400v400 and 800v800 complete highland fights finish in 35.95 and 45.25 game
  seconds, kill all enemies and conserve individual counts. Node elapsed times
  under concurrent test load are not FPS measurements.

Real highland attack observations (not just AI state labels):

| Troop    | Reached rear | Reached plateau | Defender kills | Wall crossings |
| -------- | ------------ | --------------- | -------------- | -------------- |
| Infantry | 82           | 77              | 100            | 0              |
| Cavalry  | 88           | 84              | 100            | 0              |

Both assaults remove all 576 defender HP. Pikes also deliver five supported
second-line hits for 28.8 actual damage, with legal terrain lines of attack.

Machine-readable evidence is under `docs/audit-data/v31-horde-*` and
`v31-preparation-*`. Timing reports distinguish initial simulation samples,
rendering, and full-fight completion; desktop phone-sized viewports do not
constitute physical iOS measurements.

Desktop Edge (1366x768) timing samples, first 11 game seconds, 200 measured
steps after warm-up, run separately after the regression suite completed:

The 400/800 cases use twin-rear highland. The 2500+5040 case is an all-live mixed
plains stress fixture, not an end-to-end measurement of the final forest boss.
Drawing timings measure default adaptive-LOD renderer calls in an isolated
canvas harness, not full-UI display-present FPS.

| Actual soldiers | Simulation mean / P95 (ms per step) | Drawing mean (ms per render) |
| --------------- | ----------------------------------- | ---------------------------- |
| 400 + 400       | 18.68 / 25.60                       | 4.39                         |
| 800 + 800       | 28.71 / 38.90                       | 7.86                         |
| 2500 + 5040     | 71.96 / 93.60                       | 35.61                        |

At deployment, all five LODs draw exactly 800, 1600 and 7540 soldiers respectively,
plus one hero. During combat, live/drawn counts decline only through recorded
deaths, and live plus dead totals remain conserved. Maximum-population simulation exceeds the 50ms fixed-step budget in this
sample. This remains a performance limitation, not a claim of smooth iOS play.
No population reduction was used to conceal it.

The rear-replacement regression now specifies its original controlled enemy
strength, because the live weak horde no longer causes losses in an 80v80 duel.
It still requires real friendly casualties, rear movement and rear attacks;
21 rear attackers and 16 casualties were observed. The legacy unregimented
warrior smoke bot uses a denser archer screen for the new flat highground range;
all recruitment remains paid from earned gold, with no reward effects injected.

### Reproduced Swamp Queue Fix

The first complete matrix found a real ranger stage-10 failure: 1160 vs 2046,
timeout at 180 game seconds, 804 allies and 37 enemy archers still alive.
The authentic prepared save after nine victories is retained as
`audit-data/v31-ranger-checkpoint.json`; the separate ranger-test report records
the pre-fix reproduction, not a final passing gate.

The existing one-tick lookahead recovery had been restricted to terrain with
static obstacles. Large open/swamp queues therefore kept using a long blocked
lookahead even after exhausting recovery attempts. `battle/steering.ts` now
allows that same recovery on the expanded V3.1 open terrain as well, while
retaining the archived small world's open-ground steering. Speeds, collision passes,
body clearance, soldier counts, attack roles and the 180-second battle limit
are unchanged. A new regression covers both plains and swamp clearance.

At the initial health x0.4 setting, replaying the identical saved force and upgrades
won at 84.65 game seconds with 907 allies, zero enemies. No units were teleported, healed or removed to
achieve this. `scripts/replay-v31-checkpoint.ts` replays that prepared force using
the currently configured balance; its outcome can differ after the final HP tune.

The preparation board also skips the already-hidden battlefield's redraw;
battle rendering continues to draw every individual. This keeps recruitment
and board interaction from paying for an invisible maximum-population scene.

### Lateral Cleanup Regression

The first health-x0.3 full run passed 484/486 tests: warrior completed fifteen
stages, but mage/ranger timed out in the final forest battle. A saved force
from the earlier health-x0.4 campaign completed that same final stage at
91.75 seconds under the new balance. That successful replay is not substituted
for the failing from-stage-one campaigns.

A focused physical regression reproduces a separate concrete pursuit dead zone:
a deployed infantry squad cannot close a 160-unit lateral gap because the
wide-field anchor keeps a 255-unit alignment deadband, larger than local
engagement/leash distances. Before the fix, its rightmost soldier remained at
x=833.4 for twenty game seconds and dealt no melee damage. The regression now
requires real lateral movement and actual non-hero damage.

`formation-march.ts` reduces that alignment deadband only when the opposing
melee screen has disappeared and its remaining main line consists of archers.
It translates the existing formation anchor and preserves relative homes,
soldier speed, pursuit leashes, physical collision and the full-front pacing.
It does not teleport units or change terrain navigation.

`scripts/continue-v31-campaign.ts --new-ranger` records authentic prepared
states through the same earned-gold actions and reward choices as the campaign
regression, for replaying failures without inventing progressed soldiers.

The alignment-only matrix passed all 487 tests across 68 files, including all
fifteen stages for warrior, ranger and mage. Final-stage times were 135, 119 and
125 game seconds respectively. Its separate report is
`audit-data/v31-horde-alignment-tests.json`.

### Ranged Remnant Positioning

An authentic failed prepared force is retained as
`audit-data/v31-ranger-fresh-stage-15-prepared.json`. Before alignment it timed
out with twelve enemies left; alignment alone still left 135 in that exact
saved force. Neither outcome is substituted for a successful identical-save replay.

The positions exposed a second issue: rear archers waited for an actively
engaged melee screen even when the enemy had only archers left. Their soldiers
remained hundreds of world units behind the remaining targets. A new forest
regression freezes the friendly infantry in place and requires actual archer
movement and non-hero ranged damage, without changing their HP, speed or range.

`ranged-support.ts` now uses the already-issued shared squad target when the
expanded battlefield's enemy has no melee troops remaining. It keeps internal
slots, a bounded lateral adjustment and terrain-adjusted preferred shooting
distance. Squads with no reachable lateral firing lane are not sent forward.
Highland assault AI and normal screened fights retain their previous paths.
No per-soldier global enemy search is added. A broader formation-pacing
experiment was not kept; final front-line pacing rules are unchanged.

Replaying the identical prepared force with the ranged-remnant fix completes
at 170.65 game seconds: victory, 1898 surviving allies and zero enemies.
The battle limit remains 180 seconds. Evidence is
`audit-data/v31-horde-final-ranged-replay.json`; no roster, wounds, levels,
upgrades or resources were changed between the compared runs.

## Final Quality Checks

- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run test -- --maxWorkers=4`: 68 files, 488 tests passed, zero failures.
- `npm run build`: passed. V2 asset hashes are unchanged.
- Latest production bundle: desktop 1366x768 and phone-sized 390x844 checks
  pass buy/save/reload/start, nonblank pixels, exact live/drawn counts and no
  body overflow. No screenshots or video were captured.

All three from-stage-one, earned-gold campaigns finish all fifteen stages,
including settlement, three-choice rewards, the branching map and save migration.
Their final 2500-versus-5040 battles finish at warrior 134, ranger 106 and mage
121 game seconds, with 1919, 2033 and 1977 allies remaining respectively.
No soldiers, resource rewards, hero effects or victories were injected by these
campaign tests. Isolated performance fixtures are separate from this evidence.

The independent timing refresh completed all six desktop/phone-sized cases,
including exact counts at every LOD and live/dead conservation. The table above
uses its desktop measurements. The phone-sized maximum-population case measures
72.36ms simulation and 34.68ms rendering on the same desktop browser; it is not
an iOS device measurement. Timing differences from earlier concurrent runs are
not claimed as a code-only performance improvement.

## Pre-existing Missing Content

The live V3.1 source contains four ordinary troop kinds, but no implemented
elite-regiment catalog or pre-5/10/15 elite choice for 陷陣營, 虎豹騎 and 神臂弩兵.
Those are not silently claimed as preserved/completed and were not invented as
part of this interface/terrain pass. Existing ordinary three-choice rewards,
branching map and kill-based level 1-3 progression remain in scope.
