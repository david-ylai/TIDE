# Phase D verification

Delivery: 2612132035; build completed 2026-12-13 20:35:50 Asia/Taipei.

Baseline: 2612131717 / 929fd490d94054225e41158d2aade22c2217871e.
User decision, 2026-12-13: current soldier combat quality initially accepted;
stop Phase C micro-tuning and authorize D.1-D.4 only. This is not formal node approval.
174 nodes, R042 pending, and R045-R049 re-review status remain unchanged.

## D.1 rhythm

Retain 140% attack frequency, current speed, collision, HP, damage, 20 Hz and 120-second cap.
Measure the current mixed battle, a bridge with stationary guards, and the complete special entrance encounter.
Sampling and geometry checks are outside the measured step. One-second activity samples count live soldiers
attacking or hitting in the last second, moving, casualties, power and independent range/terrain idle candidates.
These candidates are not proven AI defects (turning and body clearance can invalidate the opportunity).
No numerical experiment is justified without a measured problem and player feedback.

Raw evidence: phase-d-rhythm.txt. Outcomes and limitations will be consolidated after D.4.

## D.2 event feedback

Independent bounded (192 cues / 0.45 simulation seconds) renderer consumer uses the existing cross-tick
event cursor. Attack starts, actual positive damage, projectile launch, death, first-charge damage and
chargeBlocked produce distinct temporary marks; charge rings are stronger than normal hits. Existing
projectile flight rendering remains authoritative. No ordinary attack displacement is added.
Repeated frames do not consume facts again, pauses do not replay, redeployment clears the session,
and settlement clears outstanding cues. The logic event log is unaffected by cosmetic capacity.

Shield arcs indicate an actual shield soldier receiving damage, NOT a confirmed directional block:
the protocol has no independent shield-block fact. No invented immunity or fake block is shown.
This is a disclosed visual limitation, not grounds for modifying damage formulas.
Raw local consumer test: phase-d-feedback.txt. Phase D baseline comparison disables these extra cues
on the exact same scenario/rules; it is a presentation comparison, not a claim of improved battle AI.

## D.3 tactical scenes

Current shared mounted-routing rules are reused without retuning. Eight public scenes are allowlisted;
historical presets remain in the development registry. Deployment comparison offers front assault,
shield/pike screening, concentration and outer cavalry using identical unit roster, seed, opponent and rules.
Baseline and Phase D have identical combat input; the version switch enables/disables added feedback.
The stronger 25-vs-75 fixture uses the pre-existing documented showcase profile, not new balance values.

| Scenario | First positive damage tick | Natural result seconds | Surviving power blue/red |
| --- | ---: | ---: | --- |
| 25 strong vs 75 weak, officers additional | 32 | 17.10 | 0 / 5.25 |
| 78 vs 22 advantage army | 54 | 6.60 | 65.50 / 0 |
| Outer cavalry / flank observation | 33 | 22.15 | 5.02 / 0 |
| Same roster: shield/pike screen, cavalry central | 33 | 18.70 | 0 / 12.32 |
| Same roster: front assault, bows forward | 15 | 13.40 | 0 / 17.41 |
| Same roster: concentrated flank | 36 | 22.40 | 1.06 / 0 |
| Same roster: outer cavalry | 33 | 22.15 | 5.02 / 0 |

Four selected tests passed; seven natural battles logged in phase-d-tactics.txt. Zero terrain violations.
These are observable deployment effects, NOT a fixed counter matrix or proof of enjoyment.
The outnumbered elite lose this fixture; preserve the outcome rather than scripting victory.
Flank scenario is an opportunity to observe reversal, not a guarantee of an actual comeback.

## D.4 scale, density and replay

Windows x64 / Node v24.18.0 / Intel i7-10700 @ 2.90 GHz (16 logical CPUs).
Single-worker observational timings, not a warmed three-repeat performance certification.
Simulation step timing excludes sampling, wall checks and SHA-256 serialization; separate trace runs hash
every unit's HP, position, heading, target, cooldown, attack state, movement intent and every logical event.
Only session-specific identifiers are normalized. Full command replay matches at every tick in this environment.

| Encounter | Bodies incl. officers | Positive-damage participants | Duration | Mean / P95 / max ms per tick |
| --- | ---: | --- | ---: | --- |
| One-lane cavalry | 52 | 26 / 26 | 7.75 s | 1.68 / 5.62 / 13.25 |
| Medium mixed | 132 | 66 / 61 | 20.40 s | 1.75 / 6.49 / 25.26 |
| Large mixed | 312 | 155 / 151 | 31.30 s | 6.68 / 40.62 / 93.84 |
| Shield/pike bridge defense | 89 | 44 / 42 | 17.85 s | 2.46 / 5.70 / 7.65 |

All four settle naturally, all replay hashes match, and terrain violations are zero.
A separated defensive control reaches exactly 2400 ticks / 120 seconds with a timeLimit result.
The first detailed large-case test exceeded Vitest's default 5-second test budget; the explicit 20-second
test allowance covers measurement plus two full trace replays, without reducing any expected behavior.

Post-contact longest global gaps between actual damage: 3 / 19 / 14 / 28 ticks respectively.
Independent legal-range/terrain idle candidates do not persist at two consecutive one-second samples in these
four cases; this is NOT proof of zero invalid idle between samples, nor a full path-clearance certification.
Maximum sampled physical-radius overlap ratios: 0.421 / 0.408 / 0.418 / 0.258.
The mounted friendly-footprint rule intentionally allows more visual-radius overlap after charge; no unit
radius or collision coefficient was modified. No exact continuous per-pair overlap-duration claim is made.

Repeated observational large-case timings ranged around 6.7-8.3 mean and 40.6-52.0 P95 ms/tick, with
94-103 ms spikes. JIT/GC, diagnostics allocation and machine load are not isolated. Do not infer a speedup,
4x budget compliance, phone certification, or scalability beyond these tested counts. No optimization was added.

## Integration and public delivery checks

- D.1: f0edd76; D.2: 71ce6cb; D.3: ed67ae2. D.4 is the integration/mobile delivery commit containing this report.
- 64 tests passed across seven selected files in phase-d-integration.txt (including V3.1 highland and bridge regression).
- Final detailed scale recheck: 5/5 in phase-d-scales.txt; Typecheck and Lint raw outputs are separate.
- The archived C.3.10 mobile script remains at scripts/audit-idlearmy-c310.mjs; the current smoke tests eight
  allowlisted scenes, four deployments, equal-input feedback comparison, 1x/2x/4x, pause/reset, history links,
  overflow, resource errors and source/release identity in 390x844.
- Final local smoke (2612132035) passes all controls. Visual inspection caught a hidden deployment control
  being overridden by label CSS; the explicit hidden rule and visibility assertion now restrict it to DT only.
- Rendering costs are Canvas submission CPU time, not GPU latency. Mobile-size Edge timing is desktop data,
  not Android/iOS hardware. Raw before/after output: phase-d-mobile.txt.

| Mobile-size desktop sample | Mean / P95 render submission ms | Displayed-simulation / real-time ratio |
| --- | --- | ---: |
| 150 bodies, baseline | 1.99 / 2.50 | 0.912 |
| 150 bodies, extra feedback | 1.17 / 1.50 | 0.917 |
| 312 bodies, baseline | 2.01 / 2.20 | 0.974 |
| 312 bodies, extra feedback | 2.03 / 2.50 | 0.997 |

120 display frames sampled after three simulation seconds; diagnostics closed. The ratio uses the existing
0.1-second display and is quantized, not an exact achieved-speed benchmark. Render order, JIT/cache and
battle evolution vary; do not interpret the lower second small-scene cost as an optimization or causal gain.
Public deployment repeats the same source/release and operation checks after Git synchronization.

## Acceptance boundaries

VERIFIED: no numerical/rule changes; selected bridge/V3.1 regressions and same-environment replay.
IMPLEMENTED: temporary bounded true-event feedback, eight scenes, deployment controls and render telemetry.
DEFERRED: independent shield-block cue (protocol lacks that fact), formal art/sound, physical-device performance.
OBSERVATION REQUIRED: enjoyment, instant comeback, density/readability, sustained engagement and large-case spikes.
The 25-strong fixture loses naturally; DR does not exhibit a clear sampled remaining-power reversal.
The existing 150-body mixed scene does show two >1-power lead changes, but that is not a player-certified
instant reversal or a scripted outcome. No human acceptance, R042 formula, formal node or V4.2 seal is claimed.
No discovered new blocking engine regression remains; stop after this delivery and wait, without starting V4.3.

