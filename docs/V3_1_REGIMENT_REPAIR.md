# V3.1 regiment AI, highland arrows and casualty recovery

This pass supersedes the permanent ordinary-casualty rule in
V3_1_REGIMENT_LEADERS.md. It does not modify V2, campaign content, prices,
equipment progression, deployment UI or collision radii.

## Deployment and command ownership

- Player and enemy regiments use the same deployRegiments implementation.
  enemy-regiments.ts converts the existing enemy composition into runtime
  regiments of at most 50 ordinary members plus one leader. Ordinary enemy
  population and weak-soldier multipliers are preserved; leaders are additional
  real bodies with unique runtime IDs, not replacements for ordinary troops.
- Enemies occupy non-overlapping shelves, with archers behind melee. Open-ground
  shelves are centered. Highland guards preserve complete regiment membership:
  at most two groups, 100 ordinary archers plus two leaders; other groups stay
  on legal ground positions.
- RegimentFormation owns center, direction, shared target, contact frontage,
  rear waiting depth and child-squad offsets independently of leader health.
  Targets are retained between command refreshes; target claims allocate
  separate frontage lanes and queue deeper claimants.
- The old whole-army march remains for ungrouped legacy setups. It reports
  grouped army centroids for the existing camera, but does not compete for
  regiment anchors. Anchors follow actual bodies with bounded lead; local
  collisions still determine whether waiting troops can move.
- Individual pursuit is leashed to the regiment and local slot. Vacancies in
  sub-squads refill normally; a completely eliminated leading sub-squad no
  longer pins the remaining ranks. Cavalry retain committed side routes,
  while excessive separation requests a safe return toward the regiment.
  Highland route goals use bounded offsets rather than identical endpoints.

## Highland arrows

arrow-trajectory.ts supplies a distance-scaled parabolic arc. Terrain tests
the minimum trajectory height across each intersected solid platform/wall
interval, including the launch and target elevations. A concave parabola has
its minimum at the interval endpoints, so no per-arrow 3D physics is needed.

Acquisition, release and damage share BattleTerrain.canAttack. Piercing
projectiles test the travelled portion of their complete arc rather than
inventing a new trajectory at each intermediate point. Arrow rendering uses
the same arc curvature. Moving targets are rechecked before damage.

Exposed platform targets can be hit from the ground. Insufficient arcs and
solid terrain still block actual damage. Blocked ground archer regiments
first seek a legal ground firing position instead of all climbing the ramp.
Guard archers remain on the platform. The existing +160 range is queried,
never written into base stats, and disappears off the platform. Ground
movement and melee still cannot cross the frontal cliff.

## Recovery and save v7

- For each regiment: recovered = Math.round(ordinaryDeaths * 0.85).
- Restore the first recovered original casualty IDs in ascending order.
  Keep survivors, remove only permanent casualties and never allocate new IDs.
- Restored casualties retain the existing wounded deployment rule: 50% of
  their current maximum HP. Survivors recover fully; leaders deploy at full HP
  with their original persistent ID, rank and military merit.
- Settlement is phase-guarded, rejects duplicate casualty IDs and stores the
  recovered ID list with the result. Reload validates membership and counts;
  it does not run recovery again.
- Saves v1-v6 migrate to v7. Already-settled old results receive an empty
  recovered list and are not retrospectively awarded replacement soldiers.
  Unknown future saves remain protected by the existing repository.
- Defeat still ends and banks the expedition. Recovery is recorded in the
  final roster but does not resurrect the run or enable another stage.

## Verification scope

Focused tests check real movement and damage, enemy counts/leaders, grouped
contact with leaders initially killed, bridge movement, uphill/downhill
arrows, solid occlusion, ground repositioning, pierce travel, guard positions,
range bonus, recovery rounding from 0 to 50 casualties, original IDs, wounded
HP, repeated settlement, reload, migration and terminal defeat. Adjacent
archer, cavalry, pike, event and route/save contract tests are also selected.

No full 15-stage combat simulation, large army stress test, screenshot,
video or ZIP is produced. Large-army frame time and full-campaign balance
are not certified by these small scenarios.

Final checks: typecheck, lint and one production build passed. The selected
suite passed 144 cases: 93 regiment/recovery/preview/UI/archer/route cases,
10 highland cases, 7 cavalry/pike cases, 2 small deployment cases and 30
legacy event/identity/save contract cases, plus 2 tiny infantry/cavalry
assault cases that actually used the rear ramp, ascended and damaged a
platform defender without crossing a wall. Long simulations in these files
were filtered out, not executed.

A fresh isolated Edge session at 1366x768 successfully opened the 50-cell
board, started and paused a battle, and wrote save v7 without page errors or
body overflow. The live renderer audit reported 227 non-hero bodies alive
and 227 drawn (43 friendly, 184 enemy), plus one separately drawn hero.
This brief opening check is not a performance benchmark. The archived V2
production JS and CSS hashes remained unchanged.
