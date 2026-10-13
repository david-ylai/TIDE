import { describe, expect, it } from "vitest";
import { PhaseMachine } from "../src/app/phase-machine";
import { Logger } from "../src/infrastructure/logger";

describe("PhaseMachine", () => {
  it("allows legal transitions", () => {
    const machine = new PhaseMachine(new Logger());
    expect(machine.transition("MAIN_MENU")).toBe(true);
    expect(machine.transition("HERO_SELECT")).toBe(true);
  });

  it("blocks illegal transitions", () => {
    const machine = new PhaseMachine(new Logger());
    expect(machine.transition("RECRUITMENT")).toBe(false);
    expect(machine.current()).toBe("BOOT");
  });

  it("uses BATTLE -> PAUSED -> BATTLE as the legal pause flow", () => {
    const machine = new PhaseMachine(new Logger());
    machine.forceForBoot("PREPARATION");
    expect(machine.transition("BATTLE")).toBe(true);
    expect(machine.transition("PAUSED")).toBe(true);
    expect(machine.current()).toBe("PAUSED");
    expect(machine.transition("BATTLE")).toBe(true);
    expect(machine.current()).toBe("BATTLE");
  });
});
