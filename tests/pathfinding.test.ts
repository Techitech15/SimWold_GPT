import { describe, expect, it } from 'vitest';

import {
  findPath,
  manhattanDistance,
  terrainMovementCost,
} from '../src/sim/pathfinding';
import type { TerrainType, Tile, TileId } from '../src/types';

function createGrid(
  width: number,
  height: number,
  terrain: TerrainType = 'grass',
): Record<TileId, Tile> {
  const tiles: Record<TileId, Tile> = {};
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const id = `${x},${y}`;
      tiles[id] = {
        id,
        x,
        y,
        terrain,
        walkable: true,
        buildingId: null,
        itemIds: [],
      };
    }
  }
  return tiles;
}

describe('grid A*', () => {
  it('uses Manhattan distance as its heuristic', () => {
    expect(manhattanDistance({ x: 1, y: 7 }, { x: 6, y: 2 })).toBe(10);
    expect(manhattanDistance({ x: 6, y: 2 }, { x: 1, y: 7 })).toBe(10);
  });

  it('generates only four-directional steps and never diagonals', () => {
    const start = { x: 0, y: 0 };
    const path = findPath(createGrid(5, 5), start, { x: 4, y: 4 });

    expect(path).not.toBeNull();
    let previous = start;
    path?.forEach((step) => {
      expect(manhattanDistance(previous, step)).toBe(1);
      previous = step;
    });
    expect(path).toHaveLength(8);
  });

  it('assigns grass, forest, and stone the same movement cost', () => {
    expect(terrainMovementCost('grass')).toBe(1);
    expect(terrainMovementCost('forest')).toBe(1);
    expect(terrainMovementCost('stone')).toBe(1);
  });

  it('passes through walkable forest exactly like grass', () => {
    const tiles = createGrid(5, 2);
    tiles['1,0'].terrain = 'forest';
    tiles['2,0'].terrain = 'forest';
    tiles['3,0'].terrain = 'forest';

    expect(findPath(tiles, { x: 0, y: 0 }, { x: 4, y: 0 })).toEqual([
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
      { x: 4, y: 0 },
    ]);
  });

  it('returns null for a destination completely enclosed by obstacles', () => {
    const tiles = createGrid(5, 5);
    ['2,1', '1,2', '3,2', '2,3'].forEach((id) => {
      tiles[id].terrain = 'stone';
      tiles[id].walkable = false;
    });

    expect(findPath(tiles, { x: 0, y: 0 }, { x: 2, y: 2 })).toBeNull();
  });

  it('is unreachable only because stone tiles are unwalkable', () => {
    const blocked = createGrid(5, 5);
    const ring = ['2,1', '1,2', '3,2', '2,3'];
    ring.forEach((id) => {
      blocked[id].terrain = 'stone';
      blocked[id].walkable = false;
    });
    expect(findPath(blocked, { x: 0, y: 0 }, { x: 2, y: 2 })).toBeNull();

    const forest = createGrid(5, 5);
    ring.forEach((id) => {
      forest[id].terrain = 'forest';
    });
    expect(findPath(forest, { x: 0, y: 0 }, { x: 2, y: 2 })).not.toBeNull();
  });
});
