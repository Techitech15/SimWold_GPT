import { describe, expect, it } from 'vitest';

import { COOLDOWN_TICKS } from '../src/sim/jobConstants';
import { releaseFailedJob } from '../src/sim/jobs';
import { createMovementRuntime } from '../src/sim/manualMovement';
import {
  MAX_TICKS_PER_FRAME,
  TICKS_PER_DAY,
  TICK_MS,
  consumeElapsedTime,
  createTimeAccumulator,
} from '../src/sim/time';
import { createEmptyGameState } from '../src/state/createEmptyGameState';
import { createInitialGameState } from '../src/state/createInitialGameState';
import { applyUiAction, gameStore } from '../src/state/gameStore';
import { resetMovementRuntime } from '../src/state/movementRuntime';
import {
  placeBuildingBlueprint,
  setJobPriority,
} from '../src/state/simulationActions';
import { advanceTimeFrame, setSpeed } from '../src/state/timeActions';
import type { DeepReadonly, GameState, Job } from '../src/types';

function replaceStoreState(state: DeepReadonly<GameState>): void {
  applyUiAction(() => state as GameState);
  resetMovementRuntime();
}

function sumConsumedFrames(frameTimes: readonly number[]): number {
  const accumulator = createTimeAccumulator(1);
  return frameTimes.reduce(
    (total, elapsedMs) =>
      total + consumeElapsedTime(accumulator, elapsedMs, 1),
    0,
  );
}

function createFailedJobState(speed: GameState['speed']): GameState {
  const job: Job = {
    id: 'job:cooldown-test',
    type: 'chop',
    priority: 2,
    targetTileId: null,
    targetEntityId: null,
    state: 'active',
    reservedBy: null,
    createdAtTick: 0,
    retryCount: 0,
    cooldownUntilTick: null,
    workTileId: null,
    workTicksCompleted: 0,
    destinationTileId: null,
    destinationBuildingId: null,
    haulQuantity: 0,
  };
  return {
    ...createEmptyGameState(),
    tick: 42,
    speed,
    jobs: { [job.id]: job },
  };
}

describe('Week 7 time model', () => {
  it('defines the fixed tick and day lengths plus a named per-frame cap', () => {
    expect(TICK_MS).toBe(200);
    expect(TICKS_PER_DAY).toBe(3_000);
    expect(MAX_TICKS_PER_FRAME).toBeGreaterThan(0);
  });

  it('does not write GameState or advance tick while paused', () => {
    const originalState = gameStore.getState();
    try {
      replaceStoreState({ ...createInitialGameState(20260731), speed: 0 });
      const accumulator = createTimeAccumulator(0);
      const pausedState = gameStore.getState();

      [16.7, 33.3, TICK_MS, 60_000].forEach((elapsedMs) => {
        expect(advanceTimeFrame(accumulator, elapsedMs)).toBe(0);
      });

      expect(gameStore.getState()).toBe(pausedState);
      expect(gameStore.getState().tick).toBe(pausedState.tick);
    } finally {
      replaceStoreState(originalState);
    }
  });

  it('processes one fixed tick per 200 ms at 1x and three at 3x', () => {
    const originalState = gameStore.getState();
    try {
      const frameCount = 4;
      replaceStoreState({ ...createInitialGameState(20260731), speed: 1 });
      const accumulator = createTimeAccumulator(1);
      const startingTick = gameStore.getState().tick;

      for (let frame = 0; frame < frameCount; frame += 1) {
        expect(advanceTimeFrame(accumulator, TICK_MS)).toBe(1);
      }
      expect(gameStore.getState().tick).toBe(startingTick + frameCount);

      setSpeed(3);
      const threeTimesStartingTick = gameStore.getState().tick;
      for (let frame = 0; frame < frameCount; frame += 1) {
        expect(advanceTimeFrame(accumulator, TICK_MS)).toBe(3);
      }
      expect(gameStore.getState().tick).toBe(
        threeTimesStartingTick + frameCount * 3,
      );
    } finally {
      replaceStoreState(originalState);
    }
  });

  it('derives the same tick count from equal elapsed time at different frame rates', () => {
    const sixtyFpsTicks = sumConsumedFrames(Array.from({ length: 12 }, () => 16.7));
    const thirtyFpsTicks = sumConsumedFrames(Array.from({ length: 6 }, () => 33.3));

    expect(sixtyFpsTicks).toBe(1);
    expect(thirtyFpsTicks).toBe(sixtyFpsTicks);
  });

  it('caps catch-up work after a long inactive frame', () => {
    const accumulator = createTimeAccumulator(3);

    expect(consumeElapsedTime(accumulator, TICK_MS * 10_000, 3)).toBe(
      MAX_TICKS_PER_FRAME,
    );
  });

  it('calculates cooldownUntilTick only from simulation ticks, not speed', () => {
    const atOneTimes = releaseFailedJob(
      createFailedJobState(1),
      createMovementRuntime(),
      'job:cooldown-test',
    );
    const atThreeTimes = releaseFailedJob(
      createFailedJobState(3),
      createMovementRuntime(),
      'job:cooldown-test',
    );

    expect(atOneTimes.jobs['job:cooldown-test'].cooldownUntilTick).toBe(
      42 + COOLDOWN_TICKS,
    );
    expect(atThreeTimes.jobs['job:cooldown-test'].cooldownUntilTick).toBe(
      atOneTimes.jobs['job:cooldown-test'].cooldownUntilTick,
    );
  });

  it('accepts priority and blueprint UI actions while paused and generates work on the first resumed tick', () => {
    const originalState = gameStore.getState();
    try {
      replaceStoreState({ ...createInitialGameState(20260731), speed: 0 });
      const accumulator = createTimeAccumulator(0);
      const colonistId = Object.keys(gameStore.getState().colonists)[0];
      const buildTile = Object.values(gameStore.getState().tiles).find(
        (tile) =>
          tile.walkable &&
          tile.buildingId === null &&
          tile.itemIds.length === 0 &&
          !Object.values(gameStore.getState().colonists).some(
            (colonist) =>
              colonist.position.x === tile.x && colonist.position.y === tile.y,
          ),
      );
      expect(buildTile).toBeDefined();
      if (buildTile === undefined) {
        throw new Error('No buildable tile exists in the Week 7 test scenario.');
      }

      setJobPriority(colonistId, 'build', 1);
      placeBuildingBlueprint('floor', buildTile.id);
      const blueprintId = gameStore.getState().tiles[buildTile.id].buildingId;
      expect(blueprintId).not.toBeNull();
      const pausedStateAfterActions = gameStore.getState();

      expect(advanceTimeFrame(accumulator, TICK_MS * 20)).toBe(0);
      expect(gameStore.getState()).toBe(pausedStateAfterActions);
      expect(gameStore.getState().colonists[colonistId].jobPriorities.build).toBe(
        1,
      );
      expect(gameStore.getState().buildings[blueprintId as string]).toMatchObject({
        id: blueprintId,
        type: 'floor',
        isBlueprint: true,
      });
      expect(Object.values(gameStore.getState().jobs)).toHaveLength(0);

      setSpeed(1);
      const tickBeforeResume = gameStore.getState().tick;
      expect(advanceTimeFrame(accumulator, TICK_MS)).toBe(1);

      expect(gameStore.getState().tick).toBe(tickBeforeResume + 1);
      expect(
        Object.values(gameStore.getState().jobs).some(
          (job) =>
            job.targetEntityId === blueprintId ||
            job.destinationBuildingId === blueprintId,
        ),
      ).toBe(true);
    } finally {
      replaceStoreState(originalState);
    }
  });
});
