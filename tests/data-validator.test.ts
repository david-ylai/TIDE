import { describe, expect, it } from "vitest";
import { validateData } from "../src/infrastructure/data-validator";

describe("Data validator", () => {
  it("accepts shipped V2 data", () => {
    expect(validateData()).toEqual([]);
  });
});
