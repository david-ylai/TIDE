import { createBattleKernel } from "../../battle-core/kernel";
import { expeditionBalance, troops } from "../data/balance";
import { aiRules } from "../data/ai-rules";
import { chargeRules } from "../data/combat-rules";
import { terrains } from "../data/terrains";
import { battlefields } from "../data/battlefields";
import { highlands, highlandNavigationRules } from "../data/highlands";
import { regimentRules } from "../data/regiments";
import { formations } from "../data/formations";
import { unitStateTransitions } from "../data/unit-state-rules";
import { presentationRules, effectPriority } from "../data/presentation";
import { rewardRules } from "../data/run-upgrades";
import { heroSkills } from "../data/hero-skills";
import { planHeroSkill, skillStatus } from "./hero-skills";

export const expeditionKernel = createBattleKernel({
  balance: expeditionBalance,
  unitProfiles: troops,
  ai: aiRules,
  charge: chargeRules,
  terrains,
  maps: battlefields,
  highlands,
  highlandNav: highlandNavigationRules,
  regiment: regimentRules,
  formations,
  unitTransitions: unitStateTransitions,
  presentation: presentationRules,
  effectPriority,
  modifiers: rewardRules,
}, {
  plan: planHeroSkill,
  status: skillStatus,
  skills: heroSkills,
  rangedSpell: (kind) => kind === "mage"
    ? { radius: expeditionBalance.mageSplashRadius, delay: expeditionBalance.mageCastDelay }
    : undefined,
});
