import {
  INITIAL_BED_COUNT,
  INITIAL_BUILD_STONE_QUANTITY,
  INITIAL_BUILD_WOOD_QUANTITY,
  INITIAL_FARM_PLOT_COUNT,
  INITIAL_FOOD_ITEM_COUNT,
  INITIAL_FOOD_QUANTITY,
  INITIAL_STORAGE_TILE_COUNT,
  INITIAL_STORAGE_ZONE_COUNT,
} from '../sim/survivalConstants';
import type {
  Building,
  BuildingId,
  GameState,
  Item,
  ItemId,
  Tile,
  TileId,
  Zone,
  ZoneId,
} from '../types';
import { MAP_HEIGHT, MAP_WIDTH } from './generateTileMap';

const centerX = Math.floor(MAP_WIDTH / 2);
const centerY = Math.floor(MAP_HEIGHT / 2);

function horizontalTileIds(
  startX: number,
  y: number,
  count: number,
): TileId[] {
  return Array.from({ length: count }, (_, index) => `${startX + index},${y}`);
}

function prepareScenarioTile(tile: Tile): Tile {
  return {
    ...tile,
    terrain: 'grass',
    walkable: true,
    buildingId: null,
    itemIds: [],
  };
}

function createBuilding(
  id: BuildingId,
  type: Building['type'],
  tileId: TileId,
): Building {
  return {
    id,
    type,
    tileId,
    isBlueprint: false,
    hpCurrent: 100,
    hpMax: 100,
    requiredResources: [],
    farmGrowthStage: type === 'farmPlot' ? 0 : null,
    farmGrowthTicks: 0,
    manaConsumption: 0,
    manaOutput: 0,
    isManaPowered: true,
  };
}

export function addInitialSurvivalScenario(
  state: GameState,
): GameState {
  const bedTileIds = horizontalTileIds(
    centerX - 2,
    centerY - 3,
    INITIAL_BED_COUNT,
  );
  const storageTileIds = horizontalTileIds(
    centerX - 3,
    centerY - 1,
    INITIAL_STORAGE_TILE_COUNT,
  );
  const farmTileIds = horizontalTileIds(
    centerX - 3,
    centerY + 2,
    INITIAL_FARM_PLOT_COUNT,
  );
  const scenarioTileIds = [
    ...bedTileIds,
    ...storageTileIds,
    ...farmTileIds,
  ];
  const tiles = { ...state.tiles };

  scenarioTileIds.forEach((tileId) => {
    const tile = tiles[tileId];
    if (tile === undefined) {
      throw new Error(`Initial survival tile ${tileId} is outside the map.`);
    }
    tiles[tileId] = prepareScenarioTile(tile);
  });

  const buildings: Record<BuildingId, Building> = {};
  bedTileIds.forEach((tileId, index) => {
    const id = `building:bed:${index + 1}`;
    buildings[id] = createBuilding(id, 'bed', tileId);
    tiles[tileId] = { ...tiles[tileId], buildingId: id };
  });
  farmTileIds.forEach((tileId, index) => {
    const id = `building:farm:${index + 1}`;
    buildings[id] = createBuilding(id, 'farmPlot', tileId);
    tiles[tileId] = { ...tiles[tileId], buildingId: id };
  });

  const storageMarkerId = 'building:storage-marker:1';
  buildings[storageMarkerId] = createBuilding(
    storageMarkerId,
    'storageZoneMarker',
    storageTileIds[0],
  );
  tiles[storageTileIds[0]] = {
    ...tiles[storageTileIds[0]],
    buildingId: storageMarkerId,
  };

  const zones: Record<ZoneId, Zone> = {};
  for (let index = 0; index < INITIAL_STORAGE_ZONE_COUNT; index += 1) {
    const id = `zone:storage:${index + 1}`;
    zones[id] = {
      id,
      type: 'storage',
      tileIds: [...storageTileIds],
    };
  }

  const items: Record<ItemId, Item> = {};
  for (let index = 0; index < INITIAL_FOOD_ITEM_COUNT; index += 1) {
    const id = `item:initial-food:${index + 1}`;
    const tileId = storageTileIds[index % storageTileIds.length];
    const tile = tiles[tileId];
    items[id] = {
      id,
      type: 'food',
      quantity: INITIAL_FOOD_QUANTITY,
      position: { x: tile.x, y: tile.y },
      reservedByJobId: null,
    };
    tiles[tileId] = {
      ...tile,
      itemIds: [...tile.itemIds, id],
    };
  }

  const initialBuildResources = [
    { id: 'item:initial-wood:1', type: 'wood' as const, quantity: INITIAL_BUILD_WOOD_QUANTITY },
    { id: 'item:initial-stone:1', type: 'stone' as const, quantity: INITIAL_BUILD_STONE_QUANTITY },
  ];
  initialBuildResources.forEach((resource, index) => {
    const tileId = storageTileIds[(index + INITIAL_FOOD_ITEM_COUNT) % storageTileIds.length];
    const tile = tiles[tileId];
    items[resource.id] = {
      ...resource,
      position: { x: tile.x, y: tile.y },
      reservedByJobId: null,
    };
    tiles[tileId] = {
      ...tile,
      itemIds: [...tile.itemIds, resource.id],
    };
  });

  return {
    ...state,
    tiles,
    buildings,
    items,
    zones,
  };
}
