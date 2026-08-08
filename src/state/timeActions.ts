import {
  consumeElapsedTime,
  type TimeAccumulator,
} from '../sim/time';
import type { GameState } from '../types';
import { applyUiAction, gameStore } from './gameStore';
import { advanceTicks } from './simulationActions';

function isGameSpeed(value: number): value is GameState['speed'] {
  return value === 0 || value === 1 || value === 3;
}

export function setSpeed(speed: GameState['speed']): void {
  if (!isGameSpeed(speed)) {
    return;
  }
  applyUiAction((state) =>
    state.speed === speed
      ? (state as GameState)
      : ({ ...state, speed } as GameState),
  );
}

export function advanceTimeFrame(
  accumulator: TimeAccumulator,
  elapsedMs: number,
): number {
  const tickCount = consumeElapsedTime(
    accumulator,
    elapsedMs,
    gameStore.getState().speed,
  );
  if (tickCount > 0) {
    advanceTicks(tickCount);
  }
  return tickCount;
}
