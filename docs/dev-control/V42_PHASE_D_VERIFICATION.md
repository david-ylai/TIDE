# Phase D verification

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

