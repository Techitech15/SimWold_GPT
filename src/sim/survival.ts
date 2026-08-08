import type {
  Building,
  Colonist,
  ColonistId,
  DeepReadonly,
  GameState,
  Item,
  Reservation,
  Tile,
} from '../types';
import {
  assignColonistDestination,
  clearColonistDestination,
  type MovementRuntime,
} from './manualMovement';
import { findPath } from './pathfinding';
import { releaseJobForNeeds } from './jobs';
import {
  FARM_GROWTH_TICKS_PER_STAGE,
  FOOD_HUNGER_RECOVERY,
  HUNGER_BEHAVIOR_THRESHOLD,
  HUNGER_INCREASE_PER_TICK,
  SLEEP_BEHAVIOR_THRESHOLD,
  SLEEP_INCREASE_PER_TICK,
  SLEEP_RECOVERY_PER_TICK,
} from './survivalConstants';

function cloneColonist(
  colonist: DeepReadonly<Colonist>,
  needs: Colonist['needs'],
): Colonist {
  return {
    ...colonist,
    position: { ...colonist.position },
    path: colonist.path?.map((position) => ({ ...position })) ?? null,
    needs,
  };
}

function growFarmPlot(building: DeepReadonly<Building>): Building {
  if (
    building.type !== 'farmPlot' ||
    building.farmGrowthStage === null ||
    building.farmGrowthStage === 2
  ) {
    return building as Building;
  }

  const growthTicks = building.farmGrowthTicks + 1;
  if (growthTicks < FARM_GROWTH_TICKS_PER_STAGE) {
    return {
      ...building,
      requiredResources: building.requiredResources.map((resource) => ({
        ...resource,
      })),
      farmGrowthTicks: growthTicks,
    };
  }

  return {
    ...building,
    requiredResources: building.requiredResources.map((resource) => ({
      ...resource,
    })),
    farmGrowthStage: (building.farmGrowthStage + 1) as 1 | 2,
    farmGrowthTicks: 0,
  };
}

export function advanceNeedsAndFarmGrowth(
  state: DeepReadonly<GameState>,
): GameState {
  const colonists = Object.fromEntries(
    Object.entries(state.colonists).map(([colonistId, colonist]) => [
      colonistId,
      cloneColonist(colonist, {
        hunger: Math.min(
          100,
          colonist.needs.hunger + HUNGER_INCREASE_PER_TICK,
        ),
        sleep: Math.min(
          100,
          colonist.needs.sleep + SLEEP_INCREASE_PER_TICK,
        ),
      }),
    ]),
  ) as GameState['colonists'];
  const buildings = Object.fromEntries(
    Object.entries(state.buildings).map(([buildingId, building]) => [
      buildingId,
      growFarmPlot(building),
    ]),
  ) as GameState['buildings'];

  return {
    ...state,
    colonists,
    buildings,
  } as GameState;
}

function behaviorReservation(
  entityId: string,
  colonistId: ColonistId,
  behavior: 'eat' | 'sleep',
): Reservation {
  return {
    entityId,
    jobId: null,
    colonistId,
    behavior,
  };
}

function startBehavior(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  colonistId: ColonistId,
  behavior: 'eat' | 'sleep',
  targetId: string,
  targetPosition: { x: number; y: number },
): GameState {
  if (state.reservations[targetId] !== undefined) {
    return state as GameState;
  }
  const routedState = assignColonistDestination(
    state,
    runtime,
    colonistId,
    targetPosition,
  );
  const colonist = routedState.colonists[colonistId];
  if (
    colonist === undefined ||
    (colonist.path === null &&
      (colonist.position.x !== targetPosition.x ||
        colonist.position.y !== targetPosition.y))
  ) {
    return state as GameState;
  }

  return {
    ...routedState,
    colonists: {
      ...routedState.colonists,
      [colonistId]: {
        ...colonist,
        behavior,
        behaviorTargetId: targetId,
      },
    },
    reservations: {
      ...routedState.reservations,
      [targetId]: behaviorReservation(targetId, colonistId, behavior),
    },
  } as GameState;
}

function bestFood(
  state: DeepReadonly<GameState>,
  colonist: DeepReadonly<Colonist>,
): DeepReadonly<Item> | null {
  const candidates = Object.values(state.items)
    .filter(
      (item) =>
        item.type === 'food' &&
        item.quantity > 0 &&
        state.reservations[item.id] === undefined,
    )
    .map((item) => ({
      item,
      distance:
        findPath(state.tiles, colonist.position, item.position)?.length ??
        Number.POSITIVE_INFINITY,
    }))
    .filter(({ distance }) => Number.isFinite(distance))
    .sort(
      (left, right) =>
        left.distance - right.distance ||
        left.item.id.localeCompare(right.item.id),
    );
  return candidates[0]?.item ?? null;
}

function bestBed(
  state: DeepReadonly<GameState>,
  colonist: DeepReadonly<Colonist>,
): DeepReadonly<Building> | null {
  const candidates = Object.values(state.buildings)
    .filter(
      (building) =>
        building.type === 'bed' &&
        !building.isBlueprint &&
        state.reservations[building.id] === undefined,
    )
    .map((building) => {
      const tile = state.tiles[building.tileId];
      return {
        building,
        distance:
          tile === undefined
            ? Number.POSITIVE_INFINITY
            : (findPath(state.tiles, colonist.position, tile)?.length ??
              Number.POSITIVE_INFINITY),
      };
    })
    .filter(({ distance }) => Number.isFinite(distance))
    .sort(
      (left, right) =>
        left.distance - right.distance ||
        left.building.id.localeCompare(right.building.id),
    );
  return candidates[0]?.building ?? null;
}

export function beginNeededBehaviors(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
): GameState {
  let nextState = state as GameState;

  Object.keys(state.colonists)
    .sort()
    .forEach((colonistId) => {
      let colonist = nextState.colonists[colonistId];
      if (colonist === undefined || colonist.behavior != null) {
        return;
      }
      const needsFood =
        colonist.needs.hunger >= HUNGER_BEHAVIOR_THRESHOLD;
      const needsSleep =
        colonist.needs.sleep >= SLEEP_BEHAVIOR_THRESHOLD;
      if (!needsFood && !needsSleep) {
        return;
      }

      const ownedJob = Object.values(nextState.jobs).find(
        (job) =>
          job.reservedBy === colonistId &&
          (job.state === 'reserved' || job.state === 'active'),
      );
      if (ownedJob !== undefined) {
        nextState = releaseJobForNeeds(nextState, runtime, ownedJob.id);
        colonist = nextState.colonists[colonistId];
      }

      if (needsFood) {
        const food = bestFood(nextState, colonist);
        if (food !== null) {
          nextState = startBehavior(
            nextState,
            runtime,
            colonistId,
            'eat',
            food.id,
            food.position,
          );
          return;
        }
      }
      if (needsSleep) {
        const bed = bestBed(nextState, colonist);
        const bedTile =
          bed === null ? undefined : nextState.tiles[bed.tileId];
        if (bed !== null && bedTile !== undefined) {
          nextState = startBehavior(
            nextState,
            runtime,
            colonistId,
            'sleep',
            bed.id,
            bedTile,
          );
        }
      }
    });

  return nextState;
}

function finishBehavior(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  colonistId: ColonistId,
): GameState {
  const colonist = state.colonists[colonistId];
  if (colonist === undefined) {
    return state as GameState;
  }
  const targetId = colonist.behaviorTargetId;
  const clearedState = clearColonistDestination(state, runtime, colonistId);
  const reservations = { ...clearedState.reservations };
  if (
    targetId !== null &&
    reservations[targetId]?.jobId === null &&
    reservations[targetId]?.colonistId === colonistId
  ) {
    delete reservations[targetId];
  }
  const clearedColonist = clearedState.colonists[colonistId];

  return {
    ...clearedState,
    colonists: {
      ...clearedState.colonists,
      [colonistId]: {
        ...clearedColonist,
        behavior: null,
        behaviorTargetId: null,
      },
    },
    reservations,
  } as GameState;
}

function consumeFood(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  colonistId: ColonistId,
  item: DeepReadonly<Item>,
): GameState {
  const tileId = `${item.position.x},${item.position.y}`;
  const tile = state.tiles[tileId];
  const nextQuantity = item.quantity - 1;
  const items = { ...state.items } as Record<string, Item>;
  const tiles = { ...state.tiles } as Record<string, Tile>;
  if (nextQuantity <= 0) {
    delete items[item.id];
    if (tile !== undefined) {
      tiles[tileId] = {
        ...tile,
        itemIds: tile.itemIds.filter((itemId) => itemId !== item.id),
      };
    }
  } else {
    items[item.id] = {
      ...item,
      position: { ...item.position },
      quantity: nextQuantity,
      reservedByJobId: null,
    };
  }

  const consumedState = {
    ...state,
    items,
    tiles,
    colonists: {
      ...state.colonists,
      [colonistId]: {
        ...state.colonists[colonistId],
        needs: {
          ...state.colonists[colonistId].needs,
          hunger: Math.max(
            0,
            state.colonists[colonistId].needs.hunger -
              FOOD_HUNGER_RECOVERY,
          ),
        },
      },
    },
  } as GameState;
  return finishBehavior(consumedState, runtime, colonistId);
}

export function processNeedBehaviorsAfterMovement(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
): GameState {
  let nextState = state as GameState;

  Object.keys(state.colonists)
    .sort()
    .forEach((colonistId) => {
      const colonist = nextState.colonists[colonistId];
      if (
        colonist === undefined ||
        colonist.behavior === null ||
        colonist.behaviorTargetId === null
      ) {
        return;
      }

      if (colonist.behavior === 'eat') {
        const item = nextState.items[colonist.behaviorTargetId];
        if (
          item === undefined ||
          nextState.reservations[item.id]?.colonistId !== colonistId
        ) {
          nextState = finishBehavior(nextState, runtime, colonistId);
          return;
        }
        const atFood =
          colonist.position.x === item.position.x &&
          colonist.position.y === item.position.y;
        if (atFood) {
          nextState = consumeFood(nextState, runtime, colonistId, item);
        } else if (colonist.path === null) {
          nextState = finishBehavior(nextState, runtime, colonistId);
        }
        return;
      }

      const bed = nextState.buildings[colonist.behaviorTargetId];
      const bedTile =
        bed === undefined ? undefined : nextState.tiles[bed.tileId];
      if (
        bed?.type !== 'bed' ||
        bedTile === undefined ||
        nextState.reservations[bed.id]?.colonistId !== colonistId
      ) {
        nextState = finishBehavior(nextState, runtime, colonistId);
        return;
      }
      const atBed =
        colonist.position.x === bedTile.x &&
        colonist.position.y === bedTile.y;
      if (!atBed) {
        if (colonist.path === null) {
          nextState = finishBehavior(nextState, runtime, colonistId);
        }
        return;
      }

      const sleep = Math.max(
        0,
        colonist.needs.sleep - SLEEP_RECOVERY_PER_TICK,
      );
      nextState = {
        ...nextState,
        colonists: {
          ...nextState.colonists,
          [colonistId]: {
            ...colonist,
            needs: {
              ...colonist.needs,
              sleep,
            },
          },
        },
      } as GameState;
      if (sleep === 0) {
        nextState = finishBehavior(nextState, runtime, colonistId);
      }
    });

  return nextState;
}
