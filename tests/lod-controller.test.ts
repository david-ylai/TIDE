import { describe, expect, it } from "vitest";
import { selectLod } from "../src/rendering/lod-controller";

describe("LOD", () => {
  it("selects higher simplification without changing count responsibility", () => {
    expect(selectLod(80)).toBe(0);
    expect(selectLod(800)).toBe(2);
    expect(selectLod(1600)).toBe(3);
    expect(selectLod(5000)).toBe(4);
  });
});
