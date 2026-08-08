import type {
  Building,
  BuildingId,
  DeepReadonly,
  GameState,
  Item,
  ItemId,
  ResourceType,
  Tile,
} from '../types';
import { changeTileWalkability, type MovementRuntime } from './manualMovement';
import {
  isManaBuildingType,
  MANA_CRYSTAL_PER_VEIN,
  MANA_FURNACE_CRYSTAL_CONSUMPTION_PER_TICK,
  MANA_MINER_INTERVAL_TICKS,
  MANA_MINER_STONE_OUTPUT,
} from './manaConstants';
import * as manaNetwork from './manaNetwork';

const CARDINAL_OFFSETS = [
  { x: 0, y: -1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
] as const;

function syncNetworks(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
): void {
  const topologyKey = manaNetwork.manaTopologyKey(state.buildings);
  if (runtime.mana.topologyKey === topologyKey) {
    return;
  }
  runtime.mana.networks = manaNetwork.buildManaNetworks(state.buildings);
  runtime.mana.topologyKey = topologyKey;
  runtime.mana.rebuildCount += 1;
}

function cloneTile(tile: DeepReadonly<Tile>): Tile {
  return { ...tile, itemIds: [...tile.itemIds] };
}

function consumeManaCrystal(
  state: DeepReadonly<GameState>,
  quantity: number,
): { state: GameState; consumed: boolean } {
  const source = Object.values(state.items)
    .filter(
      (item) =>
        item.type === 'manaCrystal' &&
        item.quantity >= quantity &&
        item.reservedByJobId === null &&
        state.reservations[item.id] === undefined &&
        state.jobTargetIndex[item.id] === undefined,
    )
    .sort((left, right) => left.id.localeCompare(right.id))[0];
  if (source === undefined) {
    return { state: state as GameState, consumed: false };
  }

  const items = { ...state.items } as Record<ItemId, Item>;
  const remaining = source.quantity - quantity;
  if (remaining > 0) {
    items[source.id] = {
      ...source,
      position: { ...source.position },
      quantity: remaining,
    };
    return { state: { ...state, items } as GameState, consumed: true };
  }

  delete items[source.id];
  const tileId = `${source.position.x},${source.position.y}`;
  const tile = state.tiles[tileId];
  return {
    state: {
      ...state,
      items,
      tiles:
        tile === undefined
          ? state.tiles as GameState['tiles']
          : {
              ...state.tiles,
              [tileId]: {
                ...tile,
                itemIds: tile.itemIds.filter((itemId) => itemId !== source.id),
              },
            },
    } as GameState,
    consumed: true,
  };
}

function fuelFurnaces(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
): { state: GameState; outputByBuildingId: Record<BuildingId, number> } {
  let nextState = state as GameState;
  const outputByBuildingId: Record<BuildingId, number> = {};
  const furnaceIds = runtime.mana.networks
    .flatMap((network) => network.buildingIds)
    .filter((buildingId) => state.buildings[buildingId]?.type === 'manaFurnace')
    .sort();

  furnaceIds.forEach((buildingId) => {
    const furnace = nextState.buildings[buildingId];
    if (furnace === undefined || furnace.manaOutput <= 0) {
      return;
    }
    const result = consumeManaCrystal(
      nextState,
      MANA_FURNACE_CRYSTAL_CONSUMPTION_PER_TICK,
    );
    nextState = result.state;
    outputByBuildingId[buildingId] = result.consumed ? furnace.manaOutput : 0;
  });

  return { state: nextState, outputByBuildingId };
}

function balanceNetworks(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  outputByBuildingId: Readonly<Record<BuildingId, number>>,
): GameState {
  const disabledIds = new Set<BuildingId>();
  runtime.mana.grids = runtime.mana.networks.map((network) => {
    const supply = network.buildingIds.reduce(
      (total, buildingId) => total + (outputByBuildingId[buildingId] ?? 0),
      0,
    );
    const consumers = network.buildingIds
      .map((buildingId) => state.buildings[buildingId])
      .filter(
        (building): building is DeepReadonly<Building> =>
          building !== undefined && building.manaConsumption > 0,
      )
      .sort(
        (left, right) =>
          right.manaConsumption - left.manaConsumption ||
          left.id.localeCompare(right.id),
      );
    let demand = consumers.reduce(
      (total, building) => total + building.manaConsumption,
      0,
    );
    for (const building of consumers) {
      if (demand <= supply) {
        break;
      }
      disabledIds.add(building.id);
      demand -= building.manaConsumption;
    }
    return {
      networkId: network.id,
      supply,
      demand,
      disabledBuildingIds: consumers
        .filter((building) => disabledIds.has(building.id))
        .map((building) => building.id),
    };
  });

  let changed = false;
  const buildings = { ...state.buildings } as Record<BuildingId, Building>;
  Object.values(state.buildings).forEach((building) => {
    if (building.isBlueprint || !isManaBuildingType(building.type)) {
      return;
    }
    const isManaPowered =
      building.type === 'manaFurnace'
        ? (outputByBuildingId[building.id] ?? 0) > 0
        : building.manaConsumption === 0 || !disabledIds.has(building.id);
    if (building.isManaPowered !== isManaPowered) {
      buildings[building.id] = {
        ...building,
        requiredResources: building.requiredResources.map((resource) => ({
          ...resource,
        })),
        isManaPowered,
      };
      changed = true;
    }
  });
  return changed ? ({ ...state, buildings } as GameState) : (state as GameState);
}

function mineAdjacentTile(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  miner: DeepReadonly<Building>,
): GameState {
  const minerTile = state.tiles[miner.tileId];
  if (minerTile === undefined) {
    return state as GameState;
  }
  const target = CARDINAL_OFFSETS.map(
    ({ x, y }) => state.tiles[`${minerTile.x + x},${minerTile.y + y}`],
  ).find((tile) => tile?.terrain === 'stone' || tile?.terrain === 'manaVein');
  if (target === undefined) {
    return state as GameState;
  }

  const walkableState = changeTileWalkability(state, runtime, target.id, true);
  const changedTile = cloneTile(walkableState.tiles[target.id]);
  const resourceType: ResourceType =
    target.terrain === 'manaVein' ? 'manaCrystal' : 'stone';
  const quantity =
    target.terrain === 'manaVein'
      ? MANA_CRYSTAL_PER_VEIN
      : MANA_MINER_STONE_OUTPUT;
  const item: Item = {
    id: `item:${resourceType}:mana-miner:${miner.id}:${target.id}:${state.tick}`,
    type: resourceType,
    quantity,
    position: { x: target.x, y: target.y },
    reservedByJobId: null,
  };
  changedTile.terrain = 'grass';
  changedTile.itemIds.push(item.id);
  runtime.mana.minerMinedCount += 1;

  return {
    ...walkableState,
    tiles: { ...walkableState.tiles, [target.id]: changedTile },
    items: { ...walkableState.items, [item.id]: item },
  } as GameState;
}

function processManaMiners(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
): GameState {
  if (state.tick % MANA_MINER_INTERVAL_TICKS !== 0) {
    return state as GameState;
  }
  let nextState = state as GameState;
  Object.values(state.buildings)
    .filter(
      (building) =>
        building.type === 'manaMiner' &&
        !building.isBlueprint &&
        building.isManaPowered,
    )
    .sort((left, right) => left.id.localeCompare(right.id))
    .forEach((miner) => {
      nextState = mineAdjacentTile(nextState, runtime, miner);
    });
  return nextState;
}

export function processManaInfrastructureTick(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
): GameState {
  syncNetworks(state, runtime);
  const fueled = fuelFurnaces(state, runtime);
  const balanced = balanceNetworks(
    fueled.state,
    runtime,
    fueled.outputByBuildingId,
  );
  return processManaMiners(balanced, runtime);
}
