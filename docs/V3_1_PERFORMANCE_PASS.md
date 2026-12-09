# V3.1 short large-army performance pass

## Method

Baseline: the converged regiment command/march architecture. Existing entry
point: `scripts/audit-v31-performance.mjs --profile before|after`.

- Windows 10 / i7-10700 / headless Edge 158.0.4370.45 / 1366x768 / DPR 1.
- No concurrent validation jobs; not a physical phone or iOS benchmark.
- Two large scenes: exactly 300 fixed 20 Hz steps / 15 simulated seconds, plains,
  seeds 3101000 and 3107540. Existing recruitment, troop mix, expedition capacity
  and weak-enemy settings are retained; synthetic recruitment gold never touches
  real player storage. No skills or changed unit stats.
- First actual non-hero melee damage: 3.60 / 3.65 seconds. Headline statistics use
  those contact windows through 15 seconds: 229 / 228 frames. First 20 ticks are
  warmup; JSON also includes whole-window statistics.
- Spatial timing includes all index rebuilds, including collision-owned rebuilds.
  Query costs remain in movement, collision or combat callers. Collision below
  excludes nested rebuild time. Motion and result bookkeeping are separate.
  Percentiles are not additive.
- Actual Canvas rendering at automatic LOD, one render per measured step.
  Forced LOD ID audits are outside timing. No population sampling or culling.
- One matched short before/after sample per scene, not a significance study.
  Small percentile differences are noise, not demonstrated improvements.

## Results

Milliseconds per fixed step / rendered frame: **mean / P95**.

### 1,000 vs 1,000 ordinary soldiers

| Phase | Before mean / P95 | After mean / P95 |
| --- | ---: | ---: |
| Movement and command | 6.96 / 9.20 | 6.81 / 9.50 |
| Index rebuilds | 1.88 / 2.60 | 1.82 / 2.60 |
| Collision, excluding rebuilds | 7.25 / 9.40 | 6.27 / 8.50 |
| Resolved motion | 0.83 / 1.10 | 0.81 / 1.10 |
| Attack resolution | 0.67 / 1.20 | 0.63 / 1.00 |
| Result bookkeeping | 0.01 / 0.10 | 0.00 / 0.00 |
| **Total simulation** | **17.60 / 23.30** | **16.35 / 23.40** |
| Rendering | 10.38 / 15.50 | 10.49 / 15.80 |

The 50 ms P95 goal is met. The standalone baseline already met it; the previous
concurrently loaded audit is not an improvement baseline. Collision mean drops
13.5%, simulation mean 7.1%; total P95 is effectively unchanged, not improved.

### 2,500 vs 5,040 ordinary soldiers

| Phase | Before mean / P95 | After mean / P95 |
| --- | ---: | ---: |
| Movement and command | 35.60 / 45.40 | 36.35 / 45.60 |
| Index rebuilds | 11.19 / 14.50 | 11.01 / 14.00 |
| Collision, excluding rebuilds | 36.17 / 52.20 | 32.62 / 49.30 |
| Resolved motion | 3.36 / 4.40 | 3.36 / 4.40 |
| Attack resolution | 1.93 / 2.70 | 2.06 / 3.40 |
| Result bookkeeping | 0.00 / 0.00 | 0.01 / 0.10 |
| **Total simulation** | **88.26 / 108.90** | **85.42 / 107.90** |
| Rendering | 42.20 / 52.00 | 42.34 / 54.40 |

Collision was the largest baseline simulation phase by both mean and P95.
Rendering is substantial too, but deliberately untouched. Collision mean drops
9.8%, simulation mean 3.2%; total P95 only drops 0.9%. The upper scene is not a
50 ms / realtime-20-Hz success.

## Optimization boundary

Only `battle/collision.ts` changes between the measured battle-source hashes:

1. A per-store WeakMap reuses pair and neighbor buffers by cursor instead of
   repeatedly growing/clearing large arrays. High-water capacity is retained
   only for that battle and released with its store.
2. Cache required pair distance at collection; teams/radii do not change inside
   the three synchronous passes. Refresh on every collection/rebuild.
3. On obstacle-free terrain, skip projection only if `terrain.isFree` proves it
   is an exact no-op. All obstacle/highland segment constraints still execute.

Traversal order, correction arithmetic, collision radii, soft/hard distances,
coincident-body fallback, three passes and rebuild thresholds are unchanged.
No bodies or candidate pairs are sampled. The optional timing observer was
present in both runs and adds no battle decisions or normal-play clock reads.

## Behavior and rendering

| Scene | Initial ordinary / leaders / hero | Initial non-hero drawn | Final non-hero live / drawn | Deaths friendly / enemy |
| --- | --- | ---: | ---: | ---: |
| 1,000 vs 1,000 | 2,000 / 40 / 1 | 2,040 | 1,351 / 1,351 | 50 / 639 |
| 2,500 vs 5,040 | 7,540 / 154 / 1 | 7,694 | 6,742 / 6,742 | 22 / 930 |

Death columns include commanders and exclude the global hero. All values match
the baseline. Created entities: 2,041 / 7,695, all unique IDs. Every forced LOD
0-4 submits the exact live-ID set once, initially and finally, including the
hero and leaders. Corpse draws are additional. Rendering cannot mutate state.

Exact SHA-256 snapshots at ticks 100, 200, 300 cover units, squads, commands,
projectiles, statistics and current result. Complete gameplay-event streams
also match. Only runtime session/event identity strings are excluded; HP,
coordinates, targeting and event timing are not rounded.

Large battles have not ended at 15 seconds; full victory/defeat settlement is not
claimed. A separate fixed-seed 40-vs-6 control naturally wins and settles at
4.50 seconds: result, gold, roster, leader merit and progress fingerprint match.
Existing short tests cover 85% recovery, stable IDs, wounds, duplicate settlement
and commander revival.

## Files and checks

- `battle/collision.ts`: only production optimization.
- `battle/engine.ts`, `battle/observation.ts`: opt-in phase observer.
- `scripts/audit-v31-performance.mjs`, `scripts/profile-v31-performance.mjs`:
  existing modes retained; isolated stage timing and exact before/after replay.
- `tests/fixtures/reference-collision.ts`: frozen pre-optimization test oracle,
  not an alternate production battle engine.
- `tests/expedition-collision-equivalence.test.ts`: actual-engine tick-by-tick
  comparisons; crowding, coincidence, boundaries, deaths, radius changes,
  large-push rebuilds, bridge and highland segment constraints.
- `tests/expedition-step-profile.test.ts`: observer cannot change the outcome.
- **28 related short tests pass**: 16 collision/profile/rendering + 12 existing
  recovery cases. No debugger/inspector or VM errors in this pass.
- Typecheck and lint pass. No build, full campaign, full suite, screenshots,
  recordings or ZIP. Release checks deliberately deferred.
- Existing dirty work, V2, `legacy_v1/`, UI, data, resources and saves preserved.

Raw reports: [before](audit-data/v31-performance-before.json),
[after](audit-data/v31-performance-after.json). Preserve the recorded baseline:
rerunning `--profile before` captures current code, not a historical restoration.
The reports contain measured source hashes and per-phase mean/P95 summaries.

With `TIDEFRONT_URL` set to the local Vite server, replay:

```sh
node scripts/audit-v31-performance.mjs --profile after
```

Late crowding beyond 15 seconds, every terrain/build/route and sustained iOS
hardware performance remain unverified here. Movement and rendering still cost
substantially at the upper population; neither was changed to inflate results.
