# V3.1 command convergence

## Scope

Preserve the incoming dirty worktree, V2, `legacy_v1/`, balance, campaign content,
UI design and save v7. Runtime command/march ownership and test contracts only.

## Diagnosis

- Fixed seed `v31-warrior`, stage 1: at 90 simulated seconds, 38 friendly bodies
  and 6 enemy bowmen remained. Regiments reported waiting even with lateral gaps
  and unreachable claim lanes.
- Captured short geometry: friendly virtual regiment centers `(1121,523)`,
  `(1140,63)`, `(882,124)`; three enemy bowmen at `(1235,501)`, `(1209,457)`,
  `(1096,405)`. All three classes originally stalled for 40 seconds with 42
  friendly bodies and 3 bowmen still alive. The hero and enemy leader are dead in
  this fixture, isolating regiment command from hero skills.
- Global-Y waiting, historical empty ranks, oversized claim lanes and competing
  anchor writers prevented local pursuit from reaching the assigned contact.
- Highland turns exposed a second conflict: the virtual body mean can fall
  inside the mountain while front and rear rows occupy different road segments.
  Projecting an anchor toward that mean stopped legal ramp travel. Wide row slots
  also need compression to the actual ramp opening, not opposing wall faces.
- A side approach without completed charge runup is not a valid frontal-pike
  interception fixture. The short bridge regression uses actual frontal starting
  positions and retains the original braced-stop assertion and collision rules.

## Ownership

1. Regiment intent: target, contact front, heading, hold/re-engage, anticipate a
   frontal charge. No squad-coordinate writes.
2. Squad march: one anchor writer, local slots and shared terrain/flank routes.
3. Soldier: bounded local approach, attack, retreat, steering and collision.

No per-person timers or map searches. Commanders remain independent entities;
their death does not delete orders. Legacy ungrouped march is retained.

## Architecture gates

- 11 short command regressions pass, including all three captured remnants,
  warrior stage 1, ranger/mage stage 2, dead-leader anchor writes, cavalry damage,
  real bridge interception and two compact rear-ramp starts.
- Original highland second-line damage and bridge/pike behavioral assertions are
  retained and pass in their focused runs.
- Save v7, legacy migration, per-regiment 85% recovery, stable IDs and independent
  leader next-battle revival retain the current production rules.
- Living ordinary members, leaders and hero are compared by actual drawn IDs at
  all five LODs. Death-pose rendering is counted separately.

## Final acceptance

- `npm run typecheck`, `npm run lint`, `npm run build`: passed in the final pass.
- V2 output remains `v2-entry-Bx20VIx5.js` / `v2-entry-Cr2GUu1w.css`.
- Browser UI: 8 sizes passed (1366x768, 1440x900, 1920x1080, 390x844,
  430x932, 768x1024, 1024x768, 740x390). Recruit, add five, sell, swap,
  preparation-to-battle, camera controls, route selection and slot 49 work.
  No body overflow or page errors; 227 living non-hero bodies / 227 drawn in
  each opening battle. The 37-node route graph is preserved.
- The single full suite completed: **74 files / 584 tests passed**, with no failed
  test assertions. All three V3.1 heroes completed all 15 earned-gold regiment
  stages. Each stage checked ordinary/leader/hero counts, unique IDs, v7 reload
  and casualty recovery. The legacy ungrouped three-class 15-stage smoke tests
  also passed. Full-suite wall time was 2,781.81 seconds with two workers.
- **The full command exited 1, not clean green.** Three unhandled
  `ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING` errors came from this agent's temporary
  inspector stack probe, which evaluated `import('node:inspector')` inside the
  Vitest VM. That probe is not repository code. Its close operation was replaced
  with the built-in inspector close API and the inspector endpoint is closed.
  No application test assertion or campaign stage failed. The JSON reporter's
  `success: true` describes assertions only; it must not override the exit code
  and unhandled-error summary in `audit-data/v31-convergence-test.log`.
- In accordance with the requested failure protocol, the full suite and campaign
  were **not rerun**. Only the six related short remnant/opening cases were run
  afterward, without inspector: 6 passed, 0 unhandled errors, exit 0.
- Large-browser sample: 800 ordinary soldiers per side produces 1,634 non-hero
  bodies plus one hero (16 friendly / 18 enemy commanders); 1,000 per side
  produces 2,040 non-hero bodies plus one hero. All five LODs draw every living
  body. After 11 simulated seconds, live/drawn are 1,273/1,273 and 1,585/1,585,
  respectively, on both 1366x768 and 390x844 viewports. Timing was measured while
  the complete tests were also running, not as an isolated device benchmark.
- Production-build UI also passes on desktop and phone: 238 live / 238 drawn,
  purchase + save reload + battle, no overflow. No media or ZIP was captured.

## Reproduction and remaining verification

- Regression fixtures: `tests/expedition-command.test.ts`; seeds `v31-warrior`,
  `v31-ranger`, `v31-mage`. Early stage cases spend earned gold through campaign
  actions; the captured geometry isolates the three surviving bowmen.
- Full invocation: `npm run test -- --maxWorkers=2 --silent --reporter=default
  --reporter=json --outputFile=docs/audit-data/v31-convergence-tests.json`.
- The harness error reproducer is evaluating a dynamic import through a Node
  inspector call frame in Vitest's VM context. Do not use that diagnostic method
  again. Do not change game code or suppress unhandled errors to mask it.
- A clean, zero-unhandled-error full exit remains to be verified in a future
  authorized complete pass without debugger intervention. There are no failed
  campaign stages to reproduce from this pass.
- Every branch variant received the existing deployment smoke checks, not a full
  completed battle for every possible route. Browser scale samples cover the
  first 11 seconds only; iOS hardware, sustained mobile performance and every
  possible reward/build combination are not certified by this acceptance.
