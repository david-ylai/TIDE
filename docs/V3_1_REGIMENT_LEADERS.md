# V3.1 Independent Regiment Leaders

## Ownership and recovery

- `Regiment.leaderId` is a persistent ID from the existing `nextSoldierId` allocator, separate from `memberSoldierIds` and the ordinary `RunState.roster`.
- `Regiment.level` and `killCount` are the leader's rank and group military merit. Ordinary soldiers have neither individual levels nor experience.
- Buying a regiment creates one leader and ten ordinary soldiers. Add-five only adds ordinary members, up to fifty; a full regiment deploys fifty-one independent bodies. The existing opening forty ordinary soldiers are preserved, with one additional leader for each of their three groups.
- Battle leaders have `leader: true`, `hero: false`, a persistent `rosterId` and their own runtime ID, HP, attacks and collision body. Hero skills and upgrades do not apply as hero abilities to leaders.
- Dead leaders remain dead for the entire battle. The next deployment reconstructs the same persistent leader at full HP with preserved rank and merit. No recruitment fee or replacement ID is created.
- Ordinary casualties are removed from both roster and group membership during settlement. They do not return next stage. Capacity remains purchased space; the existing add-five transaction purchases new IDs to fill it.
- Save schema six migrates versions one through five, retaining gold, living ordinary IDs, military merit, board positions and existing upgrade state. Legacy wounded flags are retained for their pre-existing one-time half-health deployment; newly settled regiment casualties are removed, never marked for recurring recovery. Old settled casualties still listed in a result are removed on migration. V2 saves and code are untouched.

## Rank and appearance

- Existing thresholds remain fifteen and forty group kills, maximum rank three. The health observer credits a confirmed death once to the source's owner, whether the source is leader or ordinary soldier; later group kills still count if the leader has fallen.
- Ordinary bonuses remain conservative: rank two +5% HP/+3% damage; rank three +10% HP/+6% damage. Only the owning group is affected. Leaders additionally have +20% base HP and +12% base damage; radius and speed are unchanged.
- Rank changes immediately update the whole group's `visualTier` without adding individuals or reviving dead bodies. Newly purchased ordinary soldiers deploy with the current group tier.
- Cached art keys include troop kind, group equipment tier and leader flag, not per-person equipment objects. Straw hat/ragged gear, cloth cap/militia gear and helmet/armor have distinct shapes. All troops keep their weapons; steel is muted, bodies use clearer role colors. Leaders carry a standard and draw 22% larger without increasing collision radius.
- Preparation draws exactly one larger leader plus every owned ordinary member on each regiment canvas. It uses the same frame cache and equipment tier as battle. Card text is reduced to name, leader rank, merit bar and add-five. Detailed counts remain in the selected-group panel.

## Cohesion

- `RegimentFormation` owns each group's center, movement destination, heading, contact radius and child-squad offsets independently of any leader's life state.
- Existing per-soldier slots and collision remain authoritative. Open-ground child anchors correct excessive drift using normal bounded steps; reserves fill within the same regiment rather than borrowing unrelated groups.
- Non-contact melee pursuit is limited to seventy units from its slot, with a ninety-unit local contact region and a regroup condition at one hundred ten units of body drift. Enemies already in weapon contact remain attackable; this is not a rigid stationary grid.
- Child squads share target/side commands, including cavalry's committed flanking route. Cavalry retains independent rider phases, while obstacle columns and highland groups retain existing legal waypoint paths. Cohesion does not project units across a wall or teleport them.

## Focused verification

- Core leader/domain/UI tests: thirty-four passing test cases across seven test files, including migration of an already settled v5 casualty.
- Additional focused compatibility checks: thirty lifecycle/save/view contracts, five small deployment checks, eight terrain/arrow/ramp checks, seven archer checks and four cavalry/pike checks. Long archived replay, full campaign and scale cases were deliberately excluded.
- Two real small battles: normal group advanced 202.80 world units, delivered eight hits and 97.2 damage, maximum radius around its centroid 63.76; leader-first casualty group advanced 192.87, delivered eight hits and 97.2 damage, maximum radius 61.02. The dead front slot was refilled; the next-stage flow retained ordinary losses and restored the same leader ID.
- Browser DOM/canvas validation at 1366x768 and 390x844: opening previews drew 25/9/9 bodies, a newly purchased 1+10 preview became 1+15 after add-five, reload preserved the leader ID, Start was clickable, no body overflow, and actual battle drew the complete live-soldier count. No screenshots or recordings.
- No full fifteen-stage simulations, 400/800/2500-person performance audits, ZIP generation or deployment in this pass. Long-campaign balance, maximum-scale feel and physical iOS behavior remain unverified.
- The pre-existing missing player-elite catalog was not invented or replaced in this pass. Existing troop types use the shared tier/leader rendering path.
