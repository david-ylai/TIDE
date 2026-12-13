# C.3.10 formation-width bridge verification

Playtest: 2612131717. Baseline: e514367d1f0c408782332de3ba68b6ee99112f6d (2612131625).
Rules: v4-engagement-formation-bridges-1, inheriting mounted-routing-1 without AI or collision changes.
Formal node count and approval status unchanged. Human acceptance pending.

## Diagnosis and changes

The historical K6 narrows the 170-unit legacy bridge to 54 units, smaller than a normal mounted formation.
Its advancing defender can also reach the south bank, so a hit alone does not establish active crossing.
This extreme fallback does not represent the newly confirmed formal bridge scale.

Deployment now calls the same pure geometry calculation used to size bridges: 26 members, six columns,
physical radius 6.2, pitch 14.4, outer width 84.4. Add at least 7 units per side and round once to 100.
All prototype unit profiles and normal/advanced capacities fit this common lane. Deck, approaches and exit
have no narrower additional blockers. Four immutable configurations provide 100/200/300/400 clear units.
This is a prototype conversion, not final map balance. Original K6 geometry and rules remain unchanged.

No necessary movement defect was reproduced on these fixed widths. Existing shared navigation and marching
already move full formations through them. No new pathfinder, queue bypass, smaller body or changed cavalry
handoff was needed. Renderer overlay paints the actual deck instead of leaving the legacy-width backdrop.
Old and new maps differ in geometry/deployment: results must not be presented as same-input AI improvements.

## Actual results

20 Hz; seed 0; unchanged profiles, 140% attack frequency; 420-tick observation cap.
All defenders hold the north bank and never enter the bridge. Crossed means the complete physical body
entered the deck then cleared the far bank. Hits count distinct attackers causing positive damage.

| Bridge | Blue bodies | Entered / crossed | Actual attackers | Simultaneous formations on deck |
| --- | ---: | ---: | ---: | ---: |
| 1 lane: cavalry | 26 | 26 / 26 | 26 (100%) | 1 |
| 2 lanes: shield, pike, cavalry | 78 | 78 / 78 | 77 (98.7%) | 2 |
| 4 lanes: four infantry formations | 104 | 104 / 104 | 104 (100%) | 4 |

First entry / first far-bank exit, ticks: cavalry 21/55; two-lane shield 37/97,
pike 73/135, cavalry 19/48; all four infantry formations 39/99.
The longest pre-exit stationary sample streak was 7 ticks (0.35 s), not classified automatically as invalid idle.
No passage queue/file/egress orders and zero illegal terrain movement segments.
At the last member's exit, physical width/depth was 94/68 for single-lane cavalry;
66/55 shield, 87/52 pike, 97/84 cavalry on two lanes; 65/54 for each four-lane infantry formation.
These show real multi-column formations rather than single/double file. They do not prove human visual quality.

## Evidence and limits

- Raw local tests: [c310-local-tests.txt](c310-local-tests.txt): 41/41, including historical K6 reopen and stationary guards.
- Mounted preservation: [c310-mounted-regression.txt](c310-mounted-regression.txt): 7/7 selected tests
  passed (25 unrelated tests skipped), including K1/K3/M1/one-versus-three/pike and historical bow isolation.
- Lint/build raw output: [c310-lint.txt](c310-lint.txt), [c310-build.txt](c310-build.txt).
- [Typecheck raw output](c310-typecheck.txt) passed. Targeted mobile smoke runs at 390x844 with actual 1x movement, pause/reset/speed,
  historical comparisons, resource errors and release identity checks.
- Local mobile output: [c310-mobile.txt](c310-mobile.txt). First rider cleared the north bank at tick 57
  in Edge at 1x with zero file orders (57/58 browser ticks in repeated smoke runs); five current/adjacent
  scenarios and retained infantry/melee controls passed.
  Browser and Node ticks are recorded separately, not claimed bit-identical.
- Visual review found the inherited C.3.9 title despite correct bridge rules; the title now identifies C.3.10,
  with a smoke assertion. Final build completed at 17:17:45 +08:00; no earlier candidate was publicly delivered.
- K6 stays available locally at `?version=4&sandbox=dev&preset=c39:K6R:latest`.
  Three-lane geometry/configuration is also registered at `bridge:B3`; primary menu exposes 1/2/4 only.
- Existing mixed-battle circling candidates were not changed. No large-army or full-game testing performed.
- Formal map acceptance, mobile physical-device feel, contested multi-army bridge throughput and encounter
  balance remain human/future integration work. No Phase D/V4.3 work or new formal approval.

