import { expect, it, vi } from "vitest";
import { firstEngagementConfiguration as configuration } from "../src/idlearmy/battle/runtime";
import { makeBattle, tickTrace, xy } from "./fixtures/idlearmy-movement";

const north = { x: 480, y: 375 }, south = { x: 480, y: 770 };
const walls = [{ x: 0, y: 500, width: 474, height: 56 }, { x: 486, y: 500, width: 474, height: 56 }];
const note = (caseName: string, data: unknown) => console.info(`V42A_passage ${JSON.stringify({ caseName, data })}`);

function fixture(hostile = false) {
  const b = makeBattle([{ x: 480, y: 637 }, { x: 480, y: 760 }],
    hostile ? [{ x: 480, y: 395 }] : [], {
      configuration, stationaryRed: hostile, ...(hostile ? { profile: s => ({ ...s, damage: 0 }) } : {}),
    });
  if (hostile) Object.assign(b.armies[1].formations[0].officer, { x: 480, y: 525 });
  expect(b.changeTestBlockers(walls)).toBe(true);
  const goals = [{ ...north }, { ...north }];
  vi.spyOn(b.regimentalFormation, "update").mockImplementation(() => {
    for (const s of b.squads.filter(s => s.team === 0)) Object.assign(b.regimentalFormation.commands.get(s.regimentId!)!, {
      destination: goals[s.id], targetSquad: undefined, waiting: false,
    });
  });
  const roles = b.armies[0].formations.map(f => [f.officer, ...f.soldiers]);
  const active = (i: number) => roles[i].some(u => b.terrain.passages?.goals.get(u.id)?.phase === "file");
  const inside = (i: number) => roles[i].filter(u => u.y >= 500 && u.y <= 556);
  return { b, goals, roles, active, inside };
}

it("releases the unentered permit when a live command returns to the approach side", () => {
  const { b, goals, roles, active, inside } = fixture();
  b.step();
  expect(active(0)).toBe(true);
  expect(inside(0)).toHaveLength(0);
  goals[0] = south;
  b.step();
  expect(active(0)).toBe(false);
  expect(active(1)).toBe(true);
  const old = roles.flat().map(xy);
  tickTrace(b, 600, () => {
    for (const u of roles.flat()) {
      expect(b.terrain.canMove(old[u.id], u, u.stats.radius)).toBe(true);
      old[u.id] = xy(u);
    }
  });
  expect(roles[1].every(u => u.y < 496)).toBe(true);
  note("redirect before entry", { switchTick: 2, queuedPassed: roles[1].length });
});

it.each([false, true])("drains physical occupants before handing off / reopens closed lane (close=%s)", close => {
  const { b, goals, roles, active, inside } = fixture();
  for (let t = 0; t < 90 && !inside(0).some(u => u.y < 546); t++) b.step();
  const occupant = inside(0).find(u => u.y < 546)!;
  expect(occupant).toBeDefined();
  const old = roles.flat().map(xy);
  const at = b.tick;
  if (close) expect(b.changeTestBlockers([...walls, { x: 474, y: 503, width: 12, height: 8 }])).toBe(true);
  else goals[0] = south;
  b.step();
  expect(b.terrain.passages?.goals.get(occupant.id)?.phase).toBe("evacuate");
  expect(active(1)).toBe(false);
  const verify = () => {
    for (const u of roles.flat()) {
      expect(b.terrain.canMove(old[u.id], u, u.stats.radius)).toBe(true);
      old[u.id] = xy(u);
    }
  };
  let clearedBy = 0;
  tickTrace(b, 105, () => {
    verify();
    if ((close ? occupant.y >= 556 + occupant.stats.radius : occupant.y <= 500 - occupant.stats.radius) && !clearedBy)
      clearedBy = b.tick;
  });
  expect(clearedBy).toBeGreaterThan(at);
  if (close) {
    expect(roles.flat().every(u => u.y > 511 + u.stats.radius)).toBe(true);
    expect(b.changeTestBlockers(walls)).toBe(true);
  }
  tickTrace(b, 850, verify);
  expect(roles[1].every(u => u.y < 496)).toBe(true);
  if (close) expect(roles[0].every(u => u.y < 496)).toBe(true);
  note(close ? "close during transit, reopen" : "redirect after entry",
    { at, occupant: occupant.id, clearedBy, after: roles.map(group => group.filter(u => u.y < 496).length) });
});

it("does not age a queued army, then yields a granted but unoccupied lane after persistent no-progress", () => {
  const { b, goals, active, inside, roles } = fixture();
  const sample = b.terrain.sample.bind(b.terrain);
  const frozen = vi.spyOn(b.terrain, "sample").mockImplementation((x, y) => ({
    ...sample(x, y), speed: y < 700 && y > 600 ? 0 : 1,
  }));
  b.step();
  expect(active(0)).toBe(true);
  expect(active(1)).toBe(false);
  for (let i = 0; i < 75 && !active(1); i++) b.step();
  expect(inside(0)).toHaveLength(0);
  expect(active(1)).toBe(true);
  expect(active(0)).toBe(false);
  const handoff = b.tick;
  // The director changes the stalled order; no physical location is rewritten.
  goals[0] = south;
  frozen.mockRestore();
  tickTrace(b, 740, () => null);
  expect(roles[1].every(u => u.y < 496)).toBe(true);
  note("stalled lease", { handoff, passed: roles[1].length });
});

it("normal close combat holds the lane while the other formation queues", () => {
  const { b, active, roles } = fixture(true);
  const blocker = b.armies[1].formations[0].officer;
  let starts = 0;
  const firstAttack: number[] = [];
  b.events.subscribe(e => {
    if (e.type === "attackStarted" && e.targetId === blocker.id) {
      starts++;
      firstAttack.push(e.tick);
    }
  });
  tickTrace(b, 165, () => {
    expect(active(1)).toBe(false);
    expect(roles[0].every(u => u.y > blocker.y)).toBe(true);
  });
  expect(starts).toBeGreaterThan(3);
  expect(blocker.hp).toBe(blocker.stats.hp);
  expect(firstAttack.at(-1)! - firstAttack[0]).toBeGreaterThan(50);
  b.store.hurt(blocker, blocker.hp, b.time);
  tickTrace(b, 850, () => null);
  expect(roles[1].every(u => u.y < 496)).toBe(true);
  note("real contact, not stalled", { starts, first: firstAttack[0], last: firstAttack.at(-1), crossed: roles[1].length });
});
