import { describe, expect, it } from 'vitest';

import { processGameTick } from '../src/sim/gameTick';
import {
  MAX_LOG_ENTRIES,
  MAX_RETAINED_TERMINAL_JOBS,
} from '../src/sim/jobConstants';
import { createMovementRuntime } from '../src/sim/manualMovement';
import {
  INITIAL_FARM_PLOT_COUNT,
  INITIAL_STORAGE_TILE_COUNT,
  STORAGE_TILE_CAPACITY,
} from '../src/sim/survivalConstants';
import { createInitialGameState } from '../src/state/createInitialGameState';
import type { GameState } from '../src/types';

const PLAYTHROUGH_TICKS = 27_000;
const SAMPLE_INTERVAL_TICKS = 3_000;

// Each positive-quantity stack in storage consumes at least one capacity unit,
// while merged farm output leaves at most one additional stack on each plot.
const MAX_EXPECTED_ITEM_ENTITIES =
  INITIAL_STORAGE_TILE_COUNT * STORAGE_TILE_CAPACITY +
  INITIAL_FARM_PLOT_COUNT;
const MAX_EXPECTED_NONTERMINAL_JOBS =
  MAX_EXPECTED_ITEM_ENTITIES + INITIAL_FARM_PLOT_COUNT;
const MAX_EXPECTED_TOTAL_JOBS =
  MAX_RETAINED_TERMINAL_JOBS + MAX_EXPECTED_NONTERMINAL_JOBS;

function orphanReservations(state: GameState): string[] {
  return Object.values(state.reservations)
    .filter((reservation) => {
      const colonist = state.colonists[reservation.colonistId];
      if (colonist === undefined) {
        return true;
      }
      if (reservation.jobId === null) {
        return (
          colonist.behavior !== reservation.behavior ||
          colonist.behaviorTargetId !== reservation.entityId
        );
      }
      const job = state.jobs[reservation.jobId];
      return (
        job === undefined ||
        job.reservedBy !== colonist.id ||
        (job.state !== 'reserved' && job.state !== 'active')
      );
    })
    .map((reservation) => reservation.entityId);
}

describe('Week 7 unattended playthrough', () => {
  it('keeps three colonists and the production chain stable for 27,000 ticks', () => {
    const runtime = createMovementRuntime();
    let state = createInitialGameState(20260731);
    const colonistIds = Object.keys(state.colonists).sort();
    const maximums = Object.fromEntries(
      colonistIds.map((colonistId) => [
        colonistId,
        { hunger: 0, sleep: 0 },
      ]),
    ) as Record<string, { hunger: number; sleep: number }>;
    const eatCounts = Object.fromEntries(
      colonistIds.map((colonistId) => [colonistId, 0]),
    ) as Record<string, number>;
    const sleepCounts = Object.fromEntries(
      colonistIds.map((colonistId) => [colonistId, 0]),
    ) as Record<string, number>;
    const completedFarmJobs = new Set<string>();
    const completedHaulJobs = new Set<string>();
    const failedCountsByDay: number[] = [];
    let maximumItemCount = 0;
    let maximumJobCount = 0;
    let maximumLogCount = 0;

    expect(colonistIds).toHaveLength(3);

    for (let elapsedTicks = 0; elapsedTicks < PLAYTHROUGH_TICKS; elapsedTicks += 1) {
      const previous = state;
      state = processGameTick(state, runtime);
      const colonists = Object.values(state.colonists);

      expect(colonists).toHaveLength(3);
      colonists.forEach((colonist) => {
        maximums[colonist.id].hunger = Math.max(
          maximums[colonist.id].hunger,
          colonist.needs.hunger,
        );
        maximums[colonist.id].sleep = Math.max(
          maximums[colonist.id].sleep,
          colonist.needs.sleep,
        );
        expect(colonist.needs.hunger).toBeLessThan(100);
        expect(colonist.needs.sleep).toBeLessThan(100);

        if (
          colonist.needs.hunger <
          previous.colonists[colonist.id].needs.hunger
        ) {
          eatCounts[colonist.id] += 1;
        }
        if (
          previous.colonists[colonist.id].behavior !== 'sleep' &&
          colonist.behavior === 'sleep'
        ) {
          sleepCounts[colonist.id] += 1;
        }
      });

      const jobs = Object.values(state.jobs);
      jobs.forEach((job) => {
        if (job.state === 'completed' && job.type === 'farm') {
          completedFarmJobs.add(job.id);
        }
        if (job.state === 'completed' && job.type === 'haul') {
          completedHaulJobs.add(job.id);
        }
      });
      const terminalJobCount = jobs.filter(
        (job) =>
          job.state === 'completed' ||
          job.state === 'failed' ||
          job.state === 'cancelled',
      ).length;
      const itemCount = Object.keys(state.items).length;
      const jobCount = jobs.length;
      const logCount = state.logs.length;
      maximumItemCount = Math.max(maximumItemCount, itemCount);
      maximumJobCount = Math.max(maximumJobCount, jobCount);
      maximumLogCount = Math.max(maximumLogCount, logCount);

      expect(itemCount).toBeLessThanOrEqual(MAX_EXPECTED_ITEM_ENTITIES);
      expect(terminalJobCount).toBeLessThanOrEqual(
        MAX_RETAINED_TERMINAL_JOBS,
      );
      expect(jobCount).toBeLessThanOrEqual(MAX_EXPECTED_TOTAL_JOBS);
      expect(logCount).toBeLessThanOrEqual(MAX_LOG_ENTRIES);

      if ((elapsedTicks + 1) % SAMPLE_INTERVAL_TICKS === 0) {
        failedCountsByDay.push(
          jobs.filter((job) => job.state === 'failed').length,
        );
      }
    }

    const orphans = orphanReservations(state);
    const finalJobs = Object.values(state.jobs);
    const finalFailedJobCount = finalJobs.filter(
      (job) => job.state === 'failed',
    ).length;
    const finalTerminalJobCount = finalJobs.filter(
      (job) =>
        job.state === 'completed' ||
        job.state === 'failed' ||
        job.state === 'cancelled',
    ).length;
    const finalItemCount = Object.keys(state.items).length;
    const finalJobCount = finalJobs.length;
    const finalLogCount = state.logs.length;
    const jsonSizeBytes = new TextEncoder().encode(JSON.stringify(state)).byteLength;
    const metrics = {
      maximums,
      eatCounts,
      sleepCounts,
      completedFarmJobs: completedFarmJobs.size,
      completedHaulJobs: completedHaulJobs.size,
      failedCountsByDay,
      maximumItemCount,
      maximumJobCount,
      maximumLogCount,
      finalItems: finalItemCount,
      finalJobs: finalJobCount,
      finalLogs: finalLogCount,
      finalFailedJobs: finalFailedJobCount,
      orphanReservations: orphans.length,
      jsonSizeBytes,
    };
    console.info(`Week 7 playthrough metrics: ${JSON.stringify(metrics)}`);

    expect(state.tick).toBe(PLAYTHROUGH_TICKS);
    expect(Object.values(eatCounts).every((count) => count > 0)).toBe(true);
    expect(Object.values(sleepCounts).every((count) => count > 0)).toBe(true);
    expect(completedFarmJobs.size).toBeGreaterThan(0);
    expect(completedHaulJobs.size).toBeGreaterThan(0);
    expect(failedCountsByDay).toHaveLength(
      PLAYTHROUGH_TICKS / SAMPLE_INTERVAL_TICKS,
    );
    // Zero failures is stronger than merely proving the count eventually plateaus.
    expect(failedCountsByDay.every((count) => count === 0)).toBe(true);
    expect(finalFailedJobCount).toBe(0);
    expect(orphans).toEqual([]);
    expect(finalItemCount).toBeLessThanOrEqual(MAX_EXPECTED_ITEM_ENTITIES);
    expect(finalTerminalJobCount).toBeLessThanOrEqual(
      MAX_RETAINED_TERMINAL_JOBS,
    );
    expect(finalJobCount).toBeLessThanOrEqual(MAX_EXPECTED_TOTAL_JOBS);
    expect(finalLogCount).toBeLessThanOrEqual(MAX_LOG_ENTRIES);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  }, 30_000);
});
