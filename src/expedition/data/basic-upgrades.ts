import type { RunUpgradeDefinition } from "../run-upgrade-model";
import { runUpgrades } from "./run-upgrades";
export const basicUpgrades: RunUpgradeDefinition[] = [
  {
    id: "basic-health",
    name: "生命強化",
    description: "全軍生命 +5%",
    stat: "hp",
    add: 0.05,
    icon: "heart",
  },
  {
    id: "basic-damage",
    name: "攻擊強化",
    description: "全軍傷害 +5%",
    stat: "damage",
    add: 0.05,
    icon: "swords",
  },
  {
    id: "basic-armor",
    name: "防禦強化",
    description: "全軍護甲 +1 百分點",
    stat: "armor",
    add: 0.01,
    icon: "shield",
  },
].map((d) => ({
  id: d.id,
  name: d.name,
  description: d.description,
  tags: ["army"],
  rarity: "common",
  maxStacks: 14,
  prerequisites: [],
  exclusions: [],
  effects: [
    {
      type: "statModifier",
      target: "army",
      stat: d.stat as "hp" | "damage" | "armor",
      add: d.add,
      cap: d.add * 14,
    },
  ],
  presentationKey: d.icon,
  trigger: "下一場戰鬥起",
  target: "本趟遠征全軍",
  duration: "本趟遠征",
  cooldown: "無",
  stacking: d.description,
  cap: "14 層",
}));
export const allRunUpgrades = [...runUpgrades, ...basicUpgrades];
