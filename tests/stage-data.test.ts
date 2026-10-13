import { describe, expect, it } from "vitest";
import { stages } from "../src/data/stages";

describe("Stage data", () => {
  it("contains 15 stages and boss stages", () => {
    expect(stages).toHaveLength(15);
    expect(stages.filter(stage => stage.boss)).toHaveLength(3);
  });
});
