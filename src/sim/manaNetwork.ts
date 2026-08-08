import type {
  Building,
  BuildingId,
  DeepReadonly,
  GameState,
  TileId,
} from '../types';
import { isManaBuildingType } from './manaConstants';

export interface ManaNetwork {
  id: string;
  buildingIds: BuildingId[];
}

export interface ManaGrid {
  networkId: string;
  supply: number;
  demand: number;
  disabledBuildingIds: BuildingId[];
}

export interface ManaRuntime {
  networks: ManaNetwork[];
  grids: ManaGrid[];
  topologyKey: string | null;
  rebuildCount: number;
  minerMinedCount: number;
}

export function createManaRuntime(): ManaRuntime {
  return {
    networks: [],
    grids: [],
    topologyKey: null,
    rebuildCount: 0,
    minerMinedCount: 0,
  };
}

export function manaTopologyKey(
  buildings: DeepReadonly<GameState>['buildings'],
): string {
  return Object.values(buildings)
    .filter((building) => isManaBuildingType(building.type))
    .sort((left, right) => left.id.localeCompare(right.id))
    .map(
      (building) =>
        `${building.id}:${building.type}:${building.tileId}:${building.isBlueprint ? 1 : 0}`,
    )
    .join('|');
}

function cardinalTileIds(building: DeepReadonly<Building>): TileId[] {
  const [x, y] = building.tileId.split(',').map(Number);
  return [`${x},${y - 1}`, `${x - 1},${y}`, `${x + 1},${y}`, `${x},${y + 1}`];
}

export function buildManaNetworks(
  buildings: DeepReadonly<GameState>['buildings'],
): ManaNetwork[] {
  const completedManaBuildings = Object.values(buildings)
    .filter(
      (building) =>
        !building.isBlueprint && isManaBuildingType(building.type),
    )
    .sort((left, right) => left.id.localeCompare(right.id));
  const buildingIdByTileId = Object.fromEntries(
    completedManaBuildings.map((building) => [building.tileId, building.id]),
  ) as Record<TileId, BuildingId>;
  const visited = new Set<BuildingId>();
  const networks: ManaNetwork[] = [];

  completedManaBuildings.forEach((root) => {
    if (visited.has(root.id)) {
      return;
    }
    const queue: BuildingId[] = [root.id];
    const buildingIds: BuildingId[] = [];
    visited.add(root.id);

    while (queue.length > 0) {
      const buildingId = queue.shift() as BuildingId;
      const building = buildings[buildingId];
      if (building === undefined) {
        continue;
      }
      buildingIds.push(buildingId);
      cardinalTileIds(building).forEach((tileId) => {
        const neighborId = buildingIdByTileId[tileId];
        if (neighborId !== undefined && !visited.has(neighborId)) {
          visited.add(neighborId);
          queue.push(neighborId);
        }
      });
    }

    buildingIds.sort();
    networks.push({
      id: `mana-network:${buildingIds[0]}`,
      buildingIds,
    });
  });

  return networks.sort((left, right) => left.id.localeCompare(right.id));
}

export function getManaNetworkSnapshots(runtime: ManaRuntime): Array<{
  id: string;
  supply: number;
  demand: number;
  buildingIds: string[];
  disabledBuildingIds: string[];
}> {
  const gridByNetworkId = Object.fromEntries(
    runtime.grids.map((grid) => [grid.networkId, grid]),
  );
  return runtime.networks.map((network) => {
    const grid = gridByNetworkId[network.id];
    return {
      id: network.id,
      supply: grid?.supply ?? 0,
      demand: grid?.demand ?? 0,
      buildingIds: [...network.buildingIds],
      disabledBuildingIds: [...(grid?.disabledBuildingIds ?? [])],
    };
  });
}
