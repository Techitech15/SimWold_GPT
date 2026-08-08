import type { GameState } from '../types';

export function createEmptyGameState(): GameState {
  return {
    tick: 0,
    speed: 0,
    tiles: {},
    colonists: {},
    buildings: {},
    items: {},
    jobs: {},
    jobTargetIndex: {},
    zones: {},
    reservations: {},
    designations: {},
    logs: [],
  };
}
