import type { Soldier } from "../domain";
import { angleDelta } from "../movement-policy";

// A near reversal can jump across the +/- pi boundary as units move.
// Finish turning on the same side while the same formation order holds.
// On the first such tick prefer the side facing the assigned enemy squad.
export function rollingTurn(state: NonNullable<Soldier["mountedTurn"]>, heading: number,
  goal: number, step: number, limit: number, braking = false) {
  const delta = angleDelta(goal, heading);
  state.active = true;
  if (Math.abs(delta) <= limit) return { heading: goal, step };

  let side = Math.sign(delta);
  // Prefer the formation bearing only within one tick of a U-turn.
  // Keep that choice in the wider rear cone until the waypoint clears it.
  const rear = state.previous ? Math.PI * .75 : Math.PI - limit;
  if (Math.abs(delta) > rear)
    side = state.previous || Math.sign(angleDelta(state.bearing, heading)) || side;
  state.side = side;

  // Project onto the reachable heading, then brake again for lateral travel.
  // The caller already caps step by speed and remaining waypoint distance.
  const course = heading + side * limit;
  const gain = Math.cos(angleDelta(goal, course));
  const stride = step * gain * Math.max(0, gain);
  // Keep the requested facing ahead of the actual heading while pivoting.
  // settleMotion applies the same angular limit to both moving and still riders.
  // While braking, a small rearward arc can take the rider back across
  // the same waypoint. Turn in place until the step is useful again.
  const threshold = state.rearWing ? Math.SQRT1_2 : .5;
  const backward = braking && Math.cos(course - state.bearing) < 0 && gain < threshold;
  if (stride < .5 || backward) return { heading: heading + side * Math.PI / 2, step: 0 };
  return { heading: course, step: stride };
}
