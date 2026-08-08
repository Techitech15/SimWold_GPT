import {
  BLUEPRINT_RESOURCE_REQUIREMENTS,
} from '../sim/jobConstants';
import {
  isManaBuildingType,
  MANA_BUILDING_CONSUMPTION,
  MANA_BUILDING_OUTPUT,
  MANA_BUILDING_RESOURCE_REQUIREMENTS,
} from '../sim/manaConstants';
import type {
  Building,
  BuildingId,
  BuildingType,
  DeepReadonly,
  GameState,
  TileId,
} from '../types';

export type BlueprintBuildingType = Extract<
  BuildingType,
  | 'wall'
  | 'floor'
  | 'door'
  | 'manaFurnace'
  | 'manaConduit'
  | 'manaLamp'
  | 'manaMiner'
>;

function isBlueprintBuildingType(
  type: BuildingType,
): type is BlueprintBuildingType {
  return (
    type === 'wall' ||
    type === 'floor' ||
    type === 'door' ||
    isManaBuildingType(type)
  );
}

export function placeBuildingBlueprint(
  state: DeepReadonly<GameState>,
  type: BlueprintBuildingType,
  tileId: TileId,
): GameState {
  const tile = state.tiles[tileId];
  if (
    !isBlueprintBuildingType(type) ||
    tile === undefined ||
    !tile.walkable ||
    tile.buildingId !== null
  ) {
    return state as GameState;
  }

  const id: BuildingId = `building:blueprint:${type}:${tileId}`;
  if (state.buildings[id] !== undefined) {
    return state as GameState;
  }
  const building: Building = {
    id,
    type,
    tileId,
    isBlueprint: true,
    hpCurrent: 1,
    hpMax: 100,
    requiredResources: (isManaBuildingType(type)
      ? MANA_BUILDING_RESOURCE_REQUIREMENTS[type]
      : BLUEPRINT_RESOURCE_REQUIREMENTS[type]
    ).map(
      (resource) => ({ ...resource }),
    ),
    farmGrowthStage: null,
    farmGrowthTicks: 0,
    manaConsumption: isManaBuildingType(type)
      ? MANA_BUILDING_CONSUMPTION[type]
      : 0,
    manaOutput: isManaBuildingType(type) ? MANA_BUILDING_OUTPUT[type] : 0,
    isManaPowered: !isManaBuildingType(type),
  };

  return {
    ...state,
    buildings: { ...state.buildings, [id]: building },
    tiles: {
      ...state.tiles,
      [tileId]: { ...tile, itemIds: [...tile.itemIds], buildingId: id },
    },
  } as GameState;
}
