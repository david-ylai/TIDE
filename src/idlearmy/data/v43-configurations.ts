import { mountedRoutingTrial, bowAscentTrial } from "../battle/runtime";
import { configureUnitCatalog } from "../battle/unit-archetypes";
import { playtestUnitCatalog } from "./unit-archetypes";
import { formationBridgeConfigurations } from "./formation-bridges";

export const v43UnitTrial = configureUnitCatalog(mountedRoutingTrial,playtestUnitCatalog,"playtest-v43-units-1-140");
export const v43BowTrial = configureUnitCatalog(bowAscentTrial,playtestUnitCatalog,"playtest-v43-bows-1-140");
export const v43BridgeConfigurations = formationBridgeConfigurations.map((base,i)=>
  configureUnitCatalog(base,playtestUnitCatalog,`playtest-v43-units-bridge-${i+1}-140`));
