# Task 01 Browser Audit

Date: 2026-07-16
Server: `http://127.0.0.1:4173/`

## Verified flows

- Warrior, Archer and Mage each completed 1-1 from hero selection through battle, Q skill, victory, recruitment and 1-2 preparation.
- Pause held visible army/enemy values stable while the paused label was active.
- Warrior result showed 24 opening, 23 surviving, 1 wounded, 0 permanent deaths and 30 gold.
- Recruiting +10 swordsmen changed roster 24 -> 34; reload/Continue preserved stage 1-2 and roster 34.
- No-recruit Warrior path won 1-1 through 1-3, lost 1-4, received 0 defeat gold and retried stage 1-4.
- Performance Lab displayed 800 player and 800 enemy soldiers.
- Browser console error entries: 0.

## Responsive checks

| Viewport | Body overflow | Main action |
|---|---|---|
| 1366x768 | hidden, no page scrolling | visible and clickable |
| 1440x900 | hidden, no page scrolling | visible and clickable |
| 1920x1080 | hidden, no page scrolling | visible and clickable |
| 390x844 | hidden; command panel scrolls internally | visible and clickable after internal scroll |

The browser run was automated against the real rendered application. It is not a claim about sustained FPS or manual player enjoyment.
