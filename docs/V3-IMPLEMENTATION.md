# Tidefront V3: four implementation gates

V2 and its save namespace remain available. V3 is a separate expedition mode; no V2 save is overwritten or silently converted to different rules. Formal art is deferred.

| Gate | Deliverable                                                                  | Status                                                                               |
| ---- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1    | Individual soldiers, four unit roles, local combat, cohesion and collision   | Complete: 7 focused battle tests; depleted-squad pursuit regression covered |
| 2    | Recruitment, expedition rewards, half-health return, wipe and save lifecycle | Complete: 7 lifecycle tests and browser settlement/reload/meta-upgrade flow |
| 3    | Spatial terrain, permanent growth, all-stage smoke and thousand-unit audit   | Complete: all 15 stages with all 3 heroes; 1000 vs 1000 procedural simulation |
| 4    | Responsive playable UI, hero command, replaceable visuals and acceptance     | Complete: 8 viewport click audits, all 5 LOD counts, V2 boot, 140 tests, typecheck, lint and build |

Acceptance requires individual HP/damage and one rendered soldier per logical soldier. Squad steering never resolves aggregate damage. LOD may simplify a soldier but must not remove one. Tests must cover causal counter mechanics, not just larger damage constants.

Final version: 3.0.0-alpha.1. Browser results are recorded in `artifacts/v3/browser-audit.json`. Scope and limitations are in `ARCHITECTURE_V3.md` and `V3-DELIVERY.md`. Formal art and native iOS release are deferred, not marked complete.
