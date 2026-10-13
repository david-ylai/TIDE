import type { SoldierState } from "../model";

// Recovery covers attack cooldown or bounded impact stagger; death is terminal.
export const unitStateTransitions: Readonly<
  Record<SoldierState, readonly SoldierState[]>
> = {
  marching: [
    "engaging",
    "holding",
    "repositioning",
    "windingUp",
    "recovering",
    "dead",
  ],
  engaging: [
    "marching",
    "holding",
    "repositioning",
    "windingUp",
    "recovering",
    "dead",
  ],
  holding: [
    "marching",
    "engaging",
    "repositioning",
    "windingUp",
    "recovering",
    "dead",
  ],
  repositioning: [
    "marching",
    "engaging",
    "holding",
    "windingUp",
    "recovering",
    "dead",
  ],
  windingUp: [
    "recovering",
    "marching",
    "engaging",
    "holding",
    "repositioning",
    "dead",
  ],
  recovering: [
    "marching",
    "engaging",
    "holding",
    "repositioning",
    "windingUp",
    "dead",
  ],
  dead: [],
};
