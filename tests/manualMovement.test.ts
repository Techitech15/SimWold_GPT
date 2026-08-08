import { describe, expect, it, vi } from 'vitest';

import {
  assignColonistDestination,
  changeTileWalkability,
  createMovementRuntime,
  processMovementTick,
} from '../src/sim/manualMovement';
import { rebuildPathIndex } from '../src/sim/pathIndex';
import * as pathfinding from '../src/sim/pathfinding';
import { createEmptyGameState } from '../src/state/createEmptyGameState';
import type {
  Colonist,
  ColonistId,
  GameState,
  Tile,
  TileId,
  Vector2,
} from '../src/types';

function createGrid(width: number, height: number): Record<TileId, Tile> {
  const tiles: Record<TileId, Tile> = {};
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const id = `${x},${y}`;
      tiles[id] = {
        id,
        x,
        y,
        terrain: 'grass',
        walkable: true,
        buildingId: null,
        itemIds: [],
      };
    }
  }
  return tiles;
}

function createColonist(
  id: ColonistId,
  position: Vector2,
  path: Vector2[] | null = null,
  pathTargetTileId: TileId | null = null,
): Colonist {
  return {
    id,
    name: id,
    position,
    path,
    pathTargetTileId,
    needs: { hunger: 0, sleep: 0 },
    currentJobId: null,
    behavior: null,
    behaviorTargetId: null,
    jobPriorities: { chop: 2, mine: 2, farm: 2, build: 2, haul: 2 },
  };
}

function createState(
  colonists: Record<ColonistId, Colonist>,
  width = 5,
  height = 3,
): GameState {
  return {
    ...createEmptyGameState(),
    tiles: createGrid(width, height),
    colonists,
  };
}

describe('manual movement and path caching', () => {
  it('runs A* once when the destination changes and not on later ticks', () => {
    const runtime = createMovementRuntime();
    const findPathSpy = vi.spyOn(pathfinding, 'findPath');
    let state = createState({
      first: createColonist('first', { x: 0, y: 0 }),
    });

    state = assignColonistDestination(
      state,
      runtime,
      'first',
      { x: 4, y: 0 },
    );
    state = processMovementTick(state, runtime);
    state = processMovementTick(state, runtime);
    state = processMovementTick(state, runtime);

    expect(findPathSpy).toHaveBeenCalledTimes(1);
    expect(state.colonists.first.position).toEqual({ x: 3, y: 0 });
    findPathSpy.mockRestore();
  });

  it('does not retry an unreachable unchanged destination every tick', () => {
    const runtime = createMovementRuntime();
    const findPathSpy = vi.spyOn(pathfinding, 'findPath');
    let state = createState({
      first: createColonist('first', { x: 0, y: 0 }),
    });
    state.tiles['4,0'].walkable = false;
    state.tiles['4,0'].terrain = 'stone';

    state = assignColonistDestination(
      state,
      runtime,
      'first',
      { x: 4, y: 0 },
    );
    state = processMovementTick(state, runtime);
    state = processMovementTick(state, runtime);

    expect(state.colonists.first.path).toBeNull();
    expect(findPathSpy).toHaveBeenCalledTimes(1);
    findPathSpy.mockRestore();
  });

  it('invalidates only colonists whose path contains the changed tile', () => {
    const runtime = createMovementRuntime();
    const state = createState({
      affected: createColonist(
        'affected',
        { x: 0, y: 0 },
        [
          { x: 1, y: 0 },
          { x: 2, y: 0 },
        ],
        '2,0',
      ),
      retained: createColonist(
        'retained',
        { x: 0, y: 2 },
        [
          { x: 1, y: 2 },
          { x: 2, y: 2 },
        ],
        '2,2',
      ),
    });
    rebuildPathIndex(runtime.pathIndex, state.colonists);
    runtime.initialized = true;

    const changed = changeTileWalkability(state, runtime, '1,0', false);

    expect(changed.colonists.affected.path).toBeNull();
    expect(changed.colonists.retained.path).toEqual([
      { x: 1, y: 2 },
      { x: 2, y: 2 },
    ]);
    expect(runtime.pendingRepaths).toEqual(['affected']);
  });

  it('runs A* again only for a path invalidated by terrain change', () => {
    const runtime = createMovementRuntime();
    const findPathSpy = vi.spyOn(pathfinding, 'findPath');
    let state = createState(
      { first: createColonist('first', { x: 0, y: 0 }) },
      4,
      2,
    );

    state = assignColonistDestination(
      state,
      runtime,
      'first',
      { x: 3, y: 0 },
    );
    state = changeTileWalkability(state, runtime, '1,0', false);
    expect(state.colonists.first.path).toBeNull();

    state = processMovementTick(state, runtime);
    state = processMovementTick(state, runtime);

    expect(state.colonists.first.path).not.toBeNull();
    expect(findPathSpy).toHaveBeenCalledTimes(2);
    findPathSpy.mockRestore();
  });

  it('rebuilds PathIndex from loaded paths on the first tick', () => {
    const runtime = createMovementRuntime();
    const loadedState = createState({
      first: createColonist(
        'first',
        { x: 0, y: 0 },
        [
          { x: 1, y: 0 },
          { x: 2, y: 0 },
        ],
        '2,0',
      ),
      second: createColonist(
        'second',
        { x: 0, y: 2 },
        [
          { x: 1, y: 2 },
          { x: 2, y: 2 },
        ],
        '2,2',
      ),
    });

    const afterFirstTick = processMovementTick(loadedState, runtime);

    expect(runtime.initialized).toBe(true);
    expect(runtime.pathIndex).toEqual({
      '2,0': ['first'],
      '2,2': ['second'],
    });
    expect(afterFirstTick.colonists.first.path).toEqual([{ x: 2, y: 0 }]);
    expect(afterFirstTick.colonists.second.path).toEqual([{ x: 2, y: 2 }]);
  });
});
