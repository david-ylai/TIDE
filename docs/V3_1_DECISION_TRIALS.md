# V3.1 Three continuous decision trials

Status (2026-11-30): implementation and short technical checks completed;
human replay-value gate pending. This is not a balance certification or release
acceptance. Stages 5/10/15 have not been expanded.

## Play and isolation

- Entry: `?trial=campaign&seed=310031`; existing showcase entry
  `?trial=menu&showcase=1` also opens the continuous trial. Diagnostic A/B/C
  trials remain available. The main hero-selection screen links to the trial.
- Current GameController, 5x10 board, buy/+5/sell, combat, 85% recovery, rewards
  and route actions are reused, not a second game engine.
- Initial neutral profile, 360 gold, existing initial regiments (40 ordinary
  soldiers, three leaders and one hero). Subsequent gold is earned normally.
- Storage is prefixed `tidefront.decision-trial.v1.<seed>.`, including
  presentation preferences. Main `tidefront.expedition.v3` is untouched.
- Trial metadata v1 holds preparation/draft checkpoints, reports and optional
  human feedback. Checkpoints use the existing v7 migration/validation.
- Retry restores the exact pre-battle draft; rebuild restores preparation
  before purchases. Both restore IDs, gold, rewards, layout and seed, discarding
  later reports/feedback. Neither farms accumulated rewards.

## Scenes and decisions

| Round | Terrain | Ordinary enemies (leaders additional) | Decision |
| --- | --- | --- | --- |
| A: frontal clash | Plains | 64 infantry, 24 archers | Reinforce front and preserve rear support |
| B west: bow flank | Plains | 16 cavalry, 32 infantry, 32 archers | Right-wing cavalry raid versus front protection |
| B east: forest line | Forest | 72 infantry, 12 archers | Holding front versus restricted ranged/charge terrain |
| C: bridge | Bridge | 24 pikes, 64 cavalry, 24 archers | Defend the choke, intercept and replace front losses |

These are isolated trial projections; production chapters, prices, statistics,
AI, collision and terrain geometry are unchanged. The sole runtime deployment
extension centers a trial enemy shelf when it fits the existing legal area;
normal setups omit it and retain their original placement.

Prebattle intelligence shows real enemy composition, threat direction, terrain
constraints, a short hint, starting gold and spending. Round B uses the existing
`1:west` / `1:east` fork; C enters existing `2:center`. No new campaign nodes.

## Rewards, skills and reports

- A trial reward policy injects only offer creation/eligibility into existing
  settlement, selection and strict save validation. Default policies and save
  schema are unchanged. Enemies/terrain are not inputs to the reward policy.
- Eligible owned-army tactics: shield-cover, steady-pike, rider-reform.
  At least one generic option (field-armor/reserves/skill-drill) remains.
- Actual next-battle checks: shield-cover recorded 221 protected incoming
  damage events; steady-pike added the configured six-unit brace extension and
  recorded eight charge interceptions; rider-reform recorded seven recharge
  transitions and 13 cavalry soldiers dealing damage to enemy archers.
  These are event counts, not unique lives saved or proof of optimal balance.
- Skill opportunity reuses the real targeting planner and height-aware legality,
  respecting death, control and cooldown. It never auto-casts or modifies stats.
  Dense targets are a present opportunity, not a guarantee they survive windup.
- Warrior/front fixed-seed comparison: immediate opening request returned
  `noTarget`, zero hits. Waiting for actual melee contact and at least three
  current targets produced two real hits / 24.3 damage. This does not claim a
  successful opening cast wasted its cooldown.
- Reports select at most two turning points from real damage/death/position
  observations: cavalry damaging bows, enemy charges intercepted, gap filling,
  hero hits. Absence is reported rather than fabricated.

## Same-budget measurements

Seed 310031. Each row starts with the same 360-gold budget and the same enemy
setup for its scene. Pike plan spends 350, retaining ten; front/flank spend 360.
These are single-seed exploratory observations, not statistical balance results.

| Scene | Plan | Seconds | Ordinary casualties | Cavalry hitting archers | Enemy charges intercepted |
| --- | --- | ---: | ---: | ---: | ---: |
| A | Front | 28.20 | 6 | 0 | 0 |
| A | Flank | 16.25 | 1 | 15 | 0 |
| A | Pike | 34.70 | 3 | 0 | 0 |
| B west | Front | 47.60 | 18 | 0 | 0 |
| B west | Flank | 29.00 | 9 | 16 | 3 |
| B west | Pike | 32.50 | 4 | 0 | 4 |
| C | Front | 35.35 | 6 | 0 | 6 |
| C | Flank | 19.45 | 4 | 11 | 1 |
| C | Pike | 37.85 | 4 | 0 | 3 |

Front plan filled one real opening in A; front in B filled two. An equal
80-gold comparison bought ten ordinary members either way: reinforcing retained
three regiments (35.90s, five casualties); a new infantry regiment added a leader
and occupied a fourth slot (36.60s, seven casualties, two gap fills versus one).
There is a measurable distinction but not yet evidence of a compelling tradeoff.

Important unresolved result: cavalry still finishes the bridge fastest despite
adding existing enemy pikes to the isolated bridge composition. Pike protection
works, but a strong build-choice advantage is not proven. Do not change global
prices or declare all three plans equally attractive on this evidence.

Data: `audit-data/decision-trials.json`. Reproduce with
`npx vite-node scripts/measure-decision-trials.ts`.

## Verification and human gate

- Typecheck, lint and one production build pass. Related tests passed in scoped
  batches (74 distinct cases: 14 decision-trial, 18 rewards, 11 deployment,
  15 immersive UI, 15 formation/save and one all-LOD individual-render case).
  The new control-hint test initially used a nonexistent timer field; corrected
  to the actual tick-based control contract and only that case was rerun.
  This is not a full-suite pass claim.
- Three heroes each finish three actual short battles, strict v7 reward reload,
  repeatable retry, east branch, next-battle tactics, real gap filling, skill
  timing, corrupted metadata preservation and forged reward rejection covered.
- Browser audit: 1366x768, 1440x900, 1920x1080, 390x844, 430x932, 768x1024,
  1024x768: purchase/+5/reload/isolation/body bounds pass. Full natural three-round
  UI flow, rewards, fork, repeat with identical result and feedback reachability
  checked at 1366x768 and 390x844. No screenshots or recordings.
- Audit never submits fabricated human feedback. Final report asks which scene
  deserves replay (including none), which choice mattered and the next build;
  answers are stored locally only. The player must also send feedback in chat
  for the next development pass.
- Step 9 remains pending real player feedback. Only after that feedback and
  design convergence should step 10 run the full suite and all three classes'
  15-stage campaigns, migration, LOD count and operation/observation performance.
  This turn deliberately does not repeat full campaigns or large stress tests.

## Main files

`data/decision-trials.ts`: pure scene/budget/pool configuration.
`trials/decision-campaign.ts`: isolation, checkpoints, scene projections, feedback.
`trials/decision-rewards.ts`: army-conditioned offer policy.
`trials/decision-report.ts`: event-derived turning points.
`trials/skill-opportunity.ts`: read-only current targeting opportunity.
`ui/decision-view.ts` / `decision.css`: scoped intelligence/routes/reports/form.
`main.ts`, `app/game-controller.ts`: entry and existing action integration.
`campaign/rewards.ts`, `progress.ts`, `platform/reward-validation.ts`, `storage.ts`:
optional policy with unchanged production defaults.
`model.ts`, `battle/deployment.ts`, `regiment-deployment.ts`: validated optional
runtime centering, no persisted structure change.
`tests/expedition-decision-trial.test.ts`, `tests/fixtures/decision-play.ts`:
short real-battle regressions. `scripts/audit-decision-trials.mjs`: browser actions.
