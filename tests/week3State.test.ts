import { describe, expect, it } from 'vitest';

import { createSaveFile } from '../src/save';
import { createInitialGameState } from '../src/state/createInitialGameState';

describe('Week 3 initial and saved state', () => {
  it('places exactly three colonists on distinct walkable tiles', () => {
    const state = createInitialGameState(20260728);
    const colonists = Object.values(state.colonists);
    const occupiedTileIds = new Set(
      colonists.map(({ position }) => `${position.x},${position.y}`),
    );

    expect(colonists).toHaveLength(3);
    expect(occupiedTileIds.size).toBe(3);
    colonists.forEach(({ position }) => {
      expect(state.tiles[`${position.x},${position.y}`].walkable).toBe(true);
    });
  });

  it('keeps jobs and reservations empty in Week 3', () => {
    const state = createInitialGameState();

    expect(state.jobs).toEqual({});
    expect(state.reservations).toEqual({});
  });

  it('keeps PathIndex outside GameState and save JSON', () => {
    const state = createInitialGameState();
    const saveJson = JSON.stringify(
      createSaveFile(state, new Date('2026-07-28T00:00:00.000Z')),
    );

    expect('pathIndex' in state).toBe(false);
    expect(saveJson.toLowerCase()).not.toContain('pathindex');
  });
});
