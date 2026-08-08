import type {
  DeepReadonly,
  TerrainType,
  Tile,
  TileId,
  Vector2,
} from '../types';

type ReadonlyTiles = DeepReadonly<Record<TileId, Tile>>;

export type PathFinder = (
  tiles: ReadonlyTiles,
  start: DeepReadonly<Vector2>,
  target: DeepReadonly<Vector2>,
) => Vector2[] | null;

export function manhattanDistance(
  from: DeepReadonly<Vector2>,
  to: DeepReadonly<Vector2>,
): number {
  return Math.abs(from.x - to.x) + Math.abs(from.y - to.y);
}

export function terrainMovementCost(_terrain: TerrainType): number {
  return 1;
}

function tileId(position: DeepReadonly<Vector2>): TileId {
  return `${position.x},${position.y}`;
}

function reconstructPath(
  cameFrom: Record<TileId, TileId>,
  tiles: ReadonlyTiles,
  startId: TileId,
  targetId: TileId,
): Vector2[] {
  const path: Vector2[] = [];
  let currentId = targetId;

  while (currentId !== startId) {
    const tile = tiles[currentId];
    if (tile === undefined) {
      return [];
    }
    path.push({ x: tile.x, y: tile.y });
    currentId = cameFrom[currentId];
  }

  return path.reverse();
}

export const findPath: PathFinder = (tiles, start, target) => {
  const startId = tileId(start);
  const targetId = tileId(target);
  const startTile = tiles[startId];
  const targetTile = tiles[targetId];

  if (
    startTile === undefined ||
    targetTile === undefined ||
    !targetTile.walkable
  ) {
    return null;
  }
  if (startId === targetId) {
    return [];
  }

  const open: TileId[] = [startId];
  const openSet = new Set<TileId>(open);
  const cameFrom: Record<TileId, TileId> = {};
  const gScore: Record<TileId, number> = { [startId]: 0 };
  const fScore: Record<TileId, number> = {
    [startId]: manhattanDistance(start, target),
  };

  while (open.length > 0) {
    let bestIndex = 0;
    for (let index = 1; index < open.length; index += 1) {
      if (
        (fScore[open[index]] ?? Number.POSITIVE_INFINITY) <
        (fScore[open[bestIndex]] ?? Number.POSITIVE_INFINITY)
      ) {
        bestIndex = index;
      }
    }

    const [currentId] = open.splice(bestIndex, 1);
    openSet.delete(currentId);
    if (currentId === targetId) {
      return reconstructPath(cameFrom, tiles, startId, targetId);
    }

    const current = tiles[currentId];
    if (current === undefined) {
      continue;
    }

    const neighborIds: TileId[] = [
      `${current.x},${current.y - 1}`,
      `${current.x - 1},${current.y}`,
      `${current.x + 1},${current.y}`,
      `${current.x},${current.y + 1}`,
    ];

    neighborIds.forEach((neighborId) => {
      const neighbor = tiles[neighborId];
      if (neighbor === undefined || !neighbor.walkable) {
        return;
      }

      const tentativeScore =
        (gScore[currentId] ?? Number.POSITIVE_INFINITY) +
        terrainMovementCost(neighbor.terrain);
      if (
        tentativeScore >=
        (gScore[neighborId] ?? Number.POSITIVE_INFINITY)
      ) {
        return;
      }

      cameFrom[neighborId] = currentId;
      gScore[neighborId] = tentativeScore;
      fScore[neighborId] =
        tentativeScore + manhattanDistance(neighbor, target);
      if (!openSet.has(neighborId)) {
        open.push(neighborId);
        openSet.add(neighborId);
      }
    });
  }

  return null;
};
