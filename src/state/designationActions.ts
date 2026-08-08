import type {
  DeepReadonly,
  DesignationType,
  GameState,
  TileId,
} from '../types';

function designate(
  state: DeepReadonly<GameState>,
  tileId: TileId,
  type: DesignationType,
): GameState {
  const tile = state.tiles[tileId];
  const terrainMatches =
    (type === 'chop' && tile?.terrain === 'forest') ||
    (type === 'mine' &&
      (tile?.terrain === 'stone' || tile?.terrain === 'manaVein'));
  if (!terrainMatches) {
    return state as GameState;
  }

  return {
    ...state,
    designations: {
      ...state.designations,
      [tileId]: type,
    },
  } as GameState;
}

function cancelDesignation(
  state: DeepReadonly<GameState>,
  tileId: TileId,
  type: DesignationType,
): GameState {
  if (state.designations[tileId] !== type) {
    return state as GameState;
  }

  const designations = { ...state.designations };
  delete designations[tileId];
  return {
    ...state,
    designations,
  } as GameState;
}

export function designateChop(
  state: DeepReadonly<GameState>,
  tileId: TileId,
): GameState {
  return designate(state, tileId, 'chop');
}

export function designateMine(
  state: DeepReadonly<GameState>,
  tileId: TileId,
): GameState {
  return designate(state, tileId, 'mine');
}

export function cancelChopDesignation(
  state: DeepReadonly<GameState>,
  tileId: TileId,
): GameState {
  return cancelDesignation(state, tileId, 'chop');
}

export function cancelMineDesignation(
  state: DeepReadonly<GameState>,
  tileId: TileId,
): GameState {
  return cancelDesignation(state, tileId, 'mine');
}
