import type {
  Colonist,
  ColonistId,
  DeepReadonly,
  GameState,
  TileId,
  Vector2,
} from '../types';
import * as pathfinding from './pathfinding';
import type { PathFinder } from './pathfinding';
import {
  addColonistPathToIndex,
  createPathIndex,
  rebuildPathIndex,
  removeColonistPathFromIndex,
  type PathIndex,
} from './pathIndex';
import { createManaRuntime, type ManaRuntime } from './manaNetwork';

export interface MovementRuntime {
  pathIndex: PathIndex;
  pendingRepaths: ColonistId[];
  initialized: boolean;
  mana: ManaRuntime;
}

export function createMovementRuntime(): MovementRuntime {
  return {
    pathIndex: createPathIndex(),
    pendingRepaths: [],
    initialized: false,
    mana: createManaRuntime(),
  };
}

function replaceColonist(
  state: DeepReadonly<GameState>,
  colonist: Colonist,
): GameState {
  return {
    ...state,
    colonists: {
      ...state.colonists,
      [colonist.id]: colonist,
    },
  } as GameState;
}

function calculatePath(
  state: DeepReadonly<GameState>,
  colonist: DeepReadonly<Colonist>,
  target: DeepReadonly<Vector2>,
  pathFinder: PathFinder,
): Vector2[] | null {
  return pathFinder(state.tiles, colonist.position, target);
}

export function assignColonistDestination(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  colonistId: ColonistId,
  target: DeepReadonly<Vector2>,
  pathFinder: PathFinder = pathfinding.findPath,
): GameState {
  const colonist = state.colonists[colonistId];
  const targetTileId: TileId = `${target.x},${target.y}`;

  if (
    colonist === undefined ||
    state.tiles[targetTileId] === undefined ||
    colonist.pathTargetTileId === targetTileId
  ) {
    return state as GameState;
  }

  removeColonistPathFromIndex(
    runtime.pathIndex,
    colonist.id,
    colonist.path,
  );
  runtime.pendingRepaths = runtime.pendingRepaths.filter(
    (candidateId) => candidateId !== colonist.id,
  );

  const path = calculatePath(state, colonist, target, pathFinder);
  addColonistPathToIndex(runtime.pathIndex, colonist.id, path);

  return replaceColonist(state, {
    ...colonist,
    position: { ...colonist.position },
    path,
    pathTargetTileId: targetTileId,
    needs: { ...colonist.needs },
  });
}

export function changeTileWalkability(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  tileId: TileId,
  walkable: boolean,
): GameState {
  const tile = state.tiles[tileId];
  if (tile === undefined || tile.walkable === walkable) {
    return state as GameState;
  }

  const affectedIds = [...(runtime.pathIndex[tileId] ?? [])];
  const colonists = { ...state.colonists } as Record<ColonistId, Colonist>;

  affectedIds.forEach((colonistId) => {
    const colonist = state.colonists[colonistId];
    if (colonist === undefined) {
      return;
    }
    removeColonistPathFromIndex(
      runtime.pathIndex,
      colonistId,
      colonist.path,
    );
    colonists[colonistId] = {
      ...colonist,
      position: { ...colonist.position },
      path: null,
      needs: { ...colonist.needs },
    };
    if (!runtime.pendingRepaths.includes(colonistId)) {
      runtime.pendingRepaths.push(colonistId);
    }
  });

  return {
    ...state,
    tiles: {
      ...state.tiles,
      [tileId]: {
        ...tile,
        itemIds: [...tile.itemIds],
        walkable,
      },
    },
    colonists,
  } as GameState;
}

export function clearColonistDestination(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  colonistId: ColonistId,
): GameState {
  const colonist = state.colonists[colonistId];
  if (colonist === undefined) {
    return state as GameState;
  }

  removeColonistPathFromIndex(runtime.pathIndex, colonistId, colonist.path);
  runtime.pendingRepaths = runtime.pendingRepaths.filter(
    (candidateId) => candidateId !== colonistId,
  );

  return replaceColonist(state, {
    ...colonist,
    position: { ...colonist.position },
    path: null,
    pathTargetTileId: null,
    needs: { ...colonist.needs },
  });
}

function recalculateInvalidatedPaths(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  pathFinder: PathFinder,
): GameState {
  let nextState = state as GameState;
  const pendingRepaths = [...runtime.pendingRepaths];
  runtime.pendingRepaths = [];

  pendingRepaths.forEach((colonistId) => {
    const colonist = nextState.colonists[colonistId];
    if (
      colonist === undefined ||
      colonist.path !== null ||
      colonist.pathTargetTileId === null
    ) {
      return;
    }

    const target = nextState.tiles[colonist.pathTargetTileId];
    if (target === undefined) {
      return;
    }
    const path = calculatePath(nextState, colonist, target, pathFinder);
    addColonistPathToIndex(runtime.pathIndex, colonistId, path);
    nextState = replaceColonist(nextState, {
      ...colonist,
      position: { ...colonist.position },
      path,
      needs: { ...colonist.needs },
    });
  });

  return nextState;
}

export function processMovementTick(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  pathFinder: PathFinder = pathfinding.findPath,
): GameState {
  if (!runtime.initialized) {
    rebuildPathIndex(runtime.pathIndex, state.colonists);
    runtime.initialized = true;
  }

  const repathedState = recalculateInvalidatedPaths(
    state,
    runtime,
    pathFinder,
  );
  const colonists = { ...repathedState.colonists } as Record<
    ColonistId,
    Colonist
  >;

  Object.values(repathedState.colonists).forEach((colonist) => {
    const nextPosition = colonist.path?.[0];
    if (nextPosition === undefined) {
      return;
    }

    removeColonistPathFromIndex(runtime.pathIndex, colonist.id, [
      nextPosition,
    ]);
    colonists[colonist.id] = {
      ...colonist,
      position: { ...nextPosition },
      path: colonist.path?.slice(1).map((position) => ({ ...position })) ?? null,
      needs: { ...colonist.needs },
    };
  });

  return {
    ...repathedState,
    tick: repathedState.tick + 1,
    colonists,
  } as GameState;
}
