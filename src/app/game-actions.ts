export type GameAction =
  | { type: "NEW_GAME" }
  | { type: "CONTINUE_GAME" }
  | { type: "SELECT_HERO"; heroId: string }
  | { type: "START_BATTLE" }
  | { type: "SET_FORMATION"; formationId: string }
  | { type: "SET_SPEED"; speed: 1 | 2 | 4 }
  | { type: "TOGGLE_PAUSE" }
  | { type: "USE_HERO_SKILL" }
  | { type: "RECRUIT"; troopId: "swordsman" | "phalanx" | "archer"; amount: 1 | 10 | 50 | 100 | "max" }
  | { type: "ENTER_RECRUITMENT" }
  | { type: "COMPLETE_RECRUITMENT" }
  | { type: "RETRY_BATTLE" }
  | { type: "RETURN_TO_MENU" };
