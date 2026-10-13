import { terrains } from "../data/terrains";

export function terrainName(id: string): string {
  return terrains.find(terrain => terrain.id === id)?.name ?? id;
}
