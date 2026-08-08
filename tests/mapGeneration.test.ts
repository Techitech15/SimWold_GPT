import { describe, expect, it } from 'vitest';

import {
  DEFAULT_MAP_SEED,
  MAP_HEIGHT,
  MAP_WIDTH,
  generateTileMap,
} from '../src/state/generateTileMap';
import type { TerrainType } from '../src/types';

describe('tile map generation', () => {
  it('deterministically generates 60 x 60 tiles with coordinate ids', () => {
    const tiles = generateTileMap(DEFAULT_MAP_SEED);

    expect(Object.keys(tiles)).toHaveLength(MAP_WIDTH * MAP_HEIGHT);
    expect(generateTileMap(DEFAULT_MAP_SEED)).toEqual(tiles);

    Object.values(tiles).forEach((tile) => {
      expect(tile.id).toBe(`${tile.x},${tile.y}`);
      expect(tiles[tile.id]).toBe(tile);
    });
  });

  it('uses all four terrain types including mana veins', () => {
    const terrainTypes = new Set(
      Object.values(generateTileMap(DEFAULT_MAP_SEED)).map(
        (tile) => tile.terrain,
      ),
    );
    const expectedTerrainTypes = new Set<TerrainType>([
      'grass',
      'forest',
      'stone',
      'manaVein',
    ]);

    expect(terrainTypes).toEqual(expectedTerrainTypes);
  });

  it('makes stone and mana-vein tiles unwalkable', () => {
    Object.values(generateTileMap(DEFAULT_MAP_SEED)).forEach((tile) => {
      expect(tile.walkable).toBe(
        tile.terrain !== 'stone' && tile.terrain !== 'manaVein',
      );
    });
  });
});
