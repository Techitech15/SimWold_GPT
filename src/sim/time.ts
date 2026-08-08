import type { GameState } from '../types';

export const TICK_MS = 200;
export const TICKS_PER_DAY = 3_000;
export const MAX_TICKS_PER_FRAME = 15;

const FRAME_TIME_TOLERANCE_MS = 0.5;

export interface TimeAccumulator {
  accumulatedMs: number;
  speed: GameState['speed'];
}

export function createTimeAccumulator(
  speed: GameState['speed'] = 0,
): TimeAccumulator {
  return { accumulatedMs: 0, speed };
}

export function resetTimeAccumulator(
  accumulator: TimeAccumulator,
  speed: GameState['speed'],
): void {
  accumulator.accumulatedMs = 0;
  accumulator.speed = speed;
}

export function consumeElapsedTime(
  accumulator: TimeAccumulator,
  elapsedMs: number,
  speed: GameState['speed'],
): number {
  if (speed !== accumulator.speed) {
    resetTimeAccumulator(accumulator, speed);
  }

  if (speed === 0) {
    accumulator.accumulatedMs = 0;
    return 0;
  }

  accumulator.accumulatedMs += Number.isFinite(elapsedMs)
    ? Math.max(0, elapsedMs)
    : 0;
  const elapsedBaseTicks = Math.floor(
    (accumulator.accumulatedMs + FRAME_TIME_TOLERANCE_MS) / TICK_MS,
  );
  if (elapsedBaseTicks === 0) {
    return 0;
  }

  accumulator.accumulatedMs = Math.max(
    0,
    accumulator.accumulatedMs - elapsedBaseTicks * TICK_MS,
  );
  return Math.min(elapsedBaseTicks * speed, MAX_TICKS_PER_FRAME);
}
