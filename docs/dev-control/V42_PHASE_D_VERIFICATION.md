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

