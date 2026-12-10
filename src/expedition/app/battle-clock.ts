import { FixedStepClock } from "../../battle-core/clock";
import { expeditionBalance } from "../data/balance";

export { battleSpeeds } from "../../battle-core/clock";

export class BattleClock extends FixedStepClock {
  constructor() {
    super(expeditionBalance.hz);
  }
}
