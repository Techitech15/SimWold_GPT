import type { Colonist, ColonistId, Tile, TileId } from '../types';
import { MAP_HEIGHT, MAP_WIDTH } from './generateTileMap';
import {
  DEFAULT_BUILD_PRIORITY,
  DEFAULT_CHOP_PRIORITY,
  DEFAULT_FARM_PRIORITY,
  DEFAULT_HAUL_PRIORITY,
  DEFAULT_MINE_PRIORITY,
} from '../sim/jobConstants';

const COLONIST_NAMES = ['Ari', 'Bryn', 'Cora'] as const;

export function createInitialColonists(
  tiles: Record<TileId, Tile>,
): Record<ColonistId, Colonist> {
  const center = {
    x: Math.floor(MAP_WIDTH / 2),
    y: Math.floor(MAP_HEIGHT / 2),
  };
  const spawnTiles = Object.values(tiles)
    .filter((tile) => tile.walkable)
    .sort((left, right) => {
      const leftDistance =
        Math.abs(left.x - center.x) + Math.abs(left.y - center.y);
      const rightDistance =
        Math.abs(right.x - center.x) + Math.abs(right.y - center.y);
      return (
        leftDistance - rightDistance ||
        left.y - right.y ||
        left.x - right.x
      );
    })
    .slice(0, COLONIST_NAMES.length);

  if (spawnTiles.length !== COLONIST_NAMES.length) {
    throw new Error('The generated map has fewer than three walkable tiles.');
  }

  return Object.fromEntries(
    spawnTiles.map((tile, index) => {
      const id: ColonistId = `colonist-${index + 1}`;
      return [
        id,
        {
          id,
          name: COLONIST_NAMES[index],
          position: { x: tile.x, y: tile.y },
          path: null,
          pathTargetTileId: null,
          needs: { hunger: 0, sleep: 0 },
          currentJobId: null,
          behavior: null,
          behaviorTargetId: null,
          jobPriorities: {
            chop: DEFAULT_CHOP_PRIORITY,
            mine: DEFAULT_MINE_PRIORITY,
            farm: DEFAULT_FARM_PRIORITY,
            build: DEFAULT_BUILD_PRIORITY,
            haul: DEFAULT_HAUL_PRIORITY,
          },
        },
      ];
    }),
  );
}
