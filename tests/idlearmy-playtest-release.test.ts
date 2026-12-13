import { expect, it } from "vitest";
import { formatPlaytestCompletion } from "../scripts/idlearmy-playtest-release.mjs";

it("names the completed build in Taipei including across UTC midnight", () => {
  expect(formatPlaytestCompletion(new Date("2026-12-13T02:40:54Z"))).toEqual({
    playtestVersion: "2612131040", completedAt: "2026-12-13T10:40:54+08:00",
  });
  expect(formatPlaytestCompletion(new Date("2026-12-13T16:01:00Z"))).toEqual({
    playtestVersion: "2612140001", completedAt: "2026-12-14T00:01:00+08:00",
  });
});
