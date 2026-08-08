import type {
  Colonist,
  ColonistId,
  DeepReadonly,
  TileId,
  Vector2,
} from '../types';

export type PathIndex = Record<TileId, ColonistId[]>;

export function createPathIndex(): PathIndex {
  return {};
}

function positionToTileId(position: DeepReadonly<Vector2>): TileId {
  return `${position.x},${position.y}`;
}

export function addColonistPathToIndex(
  index: PathIndex,
  colonistId: ColonistId,
  path: readonly DeepReadonly<Vector2>[] | null,
): void {
  path?.forEach((position) => {
    const tileId = positionToTileId(position);
    const colonistIds = index[tileId] ?? [];
    if (!colonistIds.includes(colonistId)) {
      index[tileId] = [...colonistIds, colonistId];
    }
  });
}

export function removeColonistPathFromIndex(
  index: PathIndex,
  colonistId: ColonistId,
  path: readonly DeepReadonly<Vector2>[] | null,
): void {
  path?.forEach((position) => {
    const tileId = positionToTileId(position);
    const remaining = (index[tileId] ?? []).filter(
      (candidateId) => candidateId !== colonistId,
    );
    if (remaining.length === 0) {
      delete index[tileId];
    } else {
      index[tileId] = remaining;
    }
  });
}

export function rebuildPathIndex(
  index: PathIndex,
  colonists: DeepReadonly<Record<ColonistId, Colonist>>,
): void {
  Object.keys(index).forEach((tileId) => {
    delete index[tileId];
  });
  Object.values(colonists).forEach((colonist) => {
    addColonistPathToIndex(index, colonist.id, colonist.path);
  });
}
