import type { TerrainType, Tile, TileId } from '../types';
import { MANA_VEIN_SPAWN_RATE } from '../sim/manaConstants';

export const MAP_WIDTH = 60;
export const MAP_HEIGHT = 60;
export const TILE_SIZE = 32;
export const DEFAULT_MAP_SEED = 0x53494d;

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function terrainFromRandom(value: number): TerrainType {
  if (value < 0.68 - MANA_VEIN_SPAWN_RATE) {
    return 'grass';
  }
  if (value < 0.9 - MANA_VEIN_SPAWN_RATE) {
    return 'forest';
  }
  if (value < 1 - MANA_VEIN_SPAWN_RATE) {
    return 'stone';
  }
  return 'manaVein';
}

export function generateTileMap(seed: number): Record<TileId, Tile> {
  const random = createSeededRandom(seed);
  const tiles: Record<TileId, Tile> = {};

  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      const id: TileId = `${x},${y}`;
      const terrain = terrainFromRandom(random());
      tiles[id] = {
        id,
        x,
        y,
        terrain,
        walkable: terrain !== 'stone' && terrain !== 'manaVein',
        buildingId: null,
        itemIds: [],
      };
    }
  }

  return tiles;
}
