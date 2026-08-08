import type { BuildingType, ResourceType } from '../types';

export const MANA_VEIN_SPAWN_RATE = 0.03;
export const MANA_CRYSTAL_PER_VEIN = 50;
export const MANA_MINER_STONE_OUTPUT = 4;
export const MANA_MINER_INTERVAL_TICKS = 50;
export const MANA_FURNACE_CRYSTAL_CONSUMPTION_PER_TICK = 1;

export const MANA_BUILDING_RESOURCE_REQUIREMENTS = {
  manaFurnace: [
    { type: 'stone', quantity: 12 },
    { type: 'wood', quantity: 6 },
  ],
  manaConduit: [{ type: 'stone', quantity: 1 }],
  manaLamp: [
    { type: 'stone', quantity: 2 },
    { type: 'wood', quantity: 2 },
  ],
  manaMiner: [
    { type: 'stone', quantity: 10 },
    { type: 'wood', quantity: 6 },
  ],
} as const satisfies Record<
  ManaBuildingType,
  readonly { type: ResourceType; quantity: number }[]
>;

export const MANA_BUILDING_CONSUMPTION = {
  manaFurnace: 0,
  manaConduit: 0,
  manaLamp: 2,
  manaMiner: 4,
} as const satisfies Record<ManaBuildingType, number>;

export const MANA_BUILDING_OUTPUT = {
  manaFurnace: 10,
  manaConduit: 0,
  manaLamp: 0,
  manaMiner: 0,
} as const satisfies Record<ManaBuildingType, number>;

export type ManaBuildingType = Extract<
  BuildingType,
  'manaFurnace' | 'manaConduit' | 'manaLamp' | 'manaMiner'
>;

export function isManaBuildingType(
  type: BuildingType,
): type is ManaBuildingType {
  return (
    type === 'manaFurnace' ||
    type === 'manaConduit' ||
    type === 'manaLamp' ||
    type === 'manaMiner'
  );
}
