import { describe, expect, expectTypeOf, it } from 'vitest';

import { processGameTick } from '../src/sim/gameTick';
import {
  activateReservedJobs,
  generateDesignatedJobs,
  generateSurvivalJobs,
  getJobCandidates,
  processActiveJobsAfterMovement,
  releaseFailedJob,
  releaseJobForNeeds,
  reserveJob,
} from '../src/sim/jobs';
import {
  MAX_LOG_ENTRIES,
} from '../src/sim/jobConstants';
import { createMovementRuntime } from '../src/sim/manualMovement';
import {
  advanceNeedsAndFarmGrowth,
} from '../src/sim/survival';
import {
  FARM_GROWTH_TICKS_PER_STAGE,
  FARM_WORK_TICKS,
  FOOD_HUNGER_RECOVERY,
  FOOD_PER_HARVEST,
  HUNGER_BEHAVIOR_THRESHOLD,
  HUNGER_INCREASE_PER_TICK,
  INITIAL_BED_COUNT,
  INITIAL_FARM_PLOT_COUNT,
  INITIAL_FOOD_ITEM_COUNT,
  INITIAL_FOOD_QUANTITY,
  INITIAL_STORAGE_TILE_COUNT,
  INITIAL_STORAGE_ZONE_COUNT,
  SLEEP_BEHAVIOR_THRESHOLD,
  SLEEP_INCREASE_PER_TICK,
  SLEEP_RECOVERY_PER_TICK,
  STORAGE_TILE_CAPACITY,
} from '../src/sim/survivalConstants';
import { createEmptyGameState } from '../src/state/createEmptyGameState';
import { createInitialGameState } from '../src/state/createInitialGameState';
import type {
  Building,
  Colonist,
  ColonistId,
  GameState,
  Item,
  Job,
  JobType,
  Reservation,
  Tile,
  TileId,
  Vector2,
  Zone,
} from '../src/types';

function createGrid(width: number, height: number): Record<TileId, Tile> {
  return Object.fromEntries(
    Array.from({ length: width * height }, (_, index) => {
      const x = index % width;
      const y = Math.floor(index / width);
      const id = `${x},${y}`;
      return [
        id,
        {
          id,
          x,
          y,
          terrain: 'grass',
          walkable: true,
          buildingId: null,
          itemIds: [],
        } satisfies Tile,
      ];
    }),
  );
}

function createColonist(id: ColonistId, position: Vector2): Colonist {
  return {
    id,
    name: id,
    position: { ...position },
    path: null,
    pathTargetTileId: null,
    needs: { hunger: 0, sleep: 0 },
    currentJobId: null,
    behavior: null,
    behaviorTargetId: null,
    jobPriorities: { chop: 2, mine: 2, farm: 2, build: 2, haul: 2 },
  };
}

function createState(
  width = 6,
  height = 3,
  positions: Vector2[] = [{ x: 0, y: 0 }],
): GameState {
  return {
    ...createEmptyGameState(),
    tiles: createGrid(width, height),
    colonists: Object.fromEntries(
      positions.map((position, index) => {
        const id = `colonist-${index + 1}`;
        return [id, createColonist(id, position)];
      }),
    ),
  };
}

function addBuilding(
  state: GameState,
  id: string,
  type: Building['type'],
  tileId: TileId,
  stage: 0 | 1 | 2 | null = null,
): GameState {
  const building: Building = {
    id,
    type,
    tileId,
    isBlueprint: false,
    hpCurrent: 100,
    hpMax: 100,
    requiredResources: [],
    farmGrowthStage: stage,
    farmGrowthTicks: 0,
  };
  return {
    ...state,
    buildings: { ...state.buildings, [id]: building },
    tiles: {
      ...state.tiles,
      [tileId]: { ...state.tiles[tileId], buildingId: id },
    },
  };
}

function addItem(
  state: GameState,
  item: Item,
): GameState {
  const tileId = `${item.position.x},${item.position.y}`;
  return {
    ...state,
    items: { ...state.items, [item.id]: item },
    tiles: {
      ...state.tiles,
      [tileId]: {
        ...state.tiles[tileId],
        itemIds: [...state.tiles[tileId].itemIds, item.id],
      },
    },
  };
}

function addStorage(
  state: GameState,
  tileIds: TileId[],
): GameState {
  const zone: Zone = { id: 'zone:storage:1', type: 'storage', tileIds };
  return { ...state, zones: { [zone.id]: zone } };
}

function makeChopJob(overrides: Partial<Job> = {}): Job {
  return {
    id: 'job:chop:2,0',
    type: 'chop',
    priority: 2,
    targetTileId: '2,0',
    targetEntityId: '2,0',
    state: 'active',
    reservedBy: 'colonist-1',
    createdAtTick: 0,
    retryCount: 0,
    cooldownUntilTick: null,
    workTileId: '2,0',
    workTicksCompleted: 0,
    destinationTileId: null,
    ...overrides,
  };
}

describe('Week 5 needs and survival loop', () => {
  it('creates the named initial survival scenario without scope creep', () => {
    const state = createInitialGameState(20260729);
    const buildings = Object.values(state.buildings);

    expect(buildings.filter(({ type }) => type === 'bed')).toHaveLength(
      INITIAL_BED_COUNT,
    );
    expect(buildings.filter(({ type }) => type === 'farmPlot')).toHaveLength(
      INITIAL_FARM_PLOT_COUNT,
    );
    expect(Object.values(state.zones)).toHaveLength(
      INITIAL_STORAGE_ZONE_COUNT,
    );
    expect(Object.values(state.zones)[0].tileIds).toHaveLength(
      INITIAL_STORAGE_TILE_COUNT,
    );
    const foodItems = Object.values(state.items).filter(
      (item) => item.type === 'food',
    );
    expect(foodItems).toHaveLength(INITIAL_FOOD_ITEM_COUNT);
    expect(
      foodItems.reduce(
        (total, item) => total + item.quantity,
        0,
      ),
    ).toBe(INITIAL_FOOD_QUANTITY);
    expect(Object.values(state.jobs).some(({ type }) => type === 'build')).toBe(
      false,
    );
    Object.values(state.colonists).forEach((colonist) => {
      expect(colonist).not.toHaveProperty('mood');
      expect(colonist).not.toHaveProperty('thought');
      expect(colonist).not.toHaveProperty('traits');
      expect(colonist).not.toHaveProperty('isDead');
    });
    expectTypeOf<Extract<JobType, 'eat' | 'sleep'>>().toEqualTypeOf<never>();
  });

  it('increases hunger and sleep linearly by their named constants', () => {
    let state = createState();
    for (let tick = 1; tick <= 20; tick += 1) {
      state = advanceNeedsAndFarmGrowth(state);
      expect(state.colonists['colonist-1'].needs.hunger).toBeCloseTo(
        tick * HUNGER_INCREASE_PER_TICK,
        10,
      );
      expect(state.colonists['colonist-1'].needs.sleep).toBeCloseTo(
        tick * SLEEP_INCREASE_PER_TICK,
        10,
      );
    }
  });

  it('autonomously travels to food, consumes it, and recovers hunger', () => {
    const runtime = createMovementRuntime();
    let state = createState(5, 1);
    state.colonists['colonist-1'].needs.hunger =
      HUNGER_BEHAVIOR_THRESHOLD - HUNGER_INCREASE_PER_TICK;
    state = addItem(state, {
      id: 'food-1',
      type: 'food',
      quantity: 2,
      position: { x: 2, y: 0 },
      reservedByJobId: null,
    });

    state = processGameTick(state, runtime);
    expect(state.colonists['colonist-1']).toMatchObject({
      behavior: 'eat',
      behaviorTargetId: 'food-1',
    });
    expect(state.reservations['food-1']).toMatchObject({
      jobId: null,
      behavior: 'eat',
      colonistId: 'colonist-1',
    });
    state = processGameTick(state, runtime);

    expect(state.items['food-1'].quantity).toBe(1);
    expect(state.colonists['colonist-1'].needs.hunger).toBeCloseTo(
      Math.max(
        0,
        HUNGER_BEHAVIOR_THRESHOLD +
          HUNGER_INCREASE_PER_TICK -
          FOOD_HUNGER_RECOVERY,
      ),
      10,
    );
    expect(state.colonists['colonist-1'].behavior).toBeNull();
    expect(state.reservations['food-1']).toBeUndefined();
  });

  it('reserves a bed and recovers sleep each sleeping tick', () => {
    const runtime = createMovementRuntime();
    let state = addBuilding(createState(5, 1), 'bed-1', 'bed', '2,0');
    state.colonists['colonist-1'].needs.sleep =
      SLEEP_BEHAVIOR_THRESHOLD - SLEEP_INCREASE_PER_TICK;

    state = processGameTick(state, runtime);
    expect(state.colonists['colonist-1'].behavior).toBe('sleep');
    expect(state.reservations['bed-1']).toMatchObject({
      jobId: null,
      behavior: 'sleep',
      colonistId: 'colonist-1',
    });
    const beforeSleepingTick = state.colonists['colonist-1'].needs.sleep;
    state = processGameTick(state, runtime);

    expect(state.colonists['colonist-1'].needs.sleep).toBeCloseTo(
      beforeSleepingTick +
        SLEEP_INCREASE_PER_TICK -
        SLEEP_RECOVERY_PER_TICK,
      10,
    );
  });

  it('prevents two colonists from reserving the same bed', () => {
    const runtime = createMovementRuntime();
    let state = addBuilding(
      createState(5, 2, [
        { x: 0, y: 0 },
        { x: 0, y: 1 },
      ]),
      'bed-1',
      'bed',
      '2,0',
    );
    Object.values(state.colonists).forEach((colonist) => {
      colonist.needs.sleep =
        SLEEP_BEHAVIOR_THRESHOLD - SLEEP_INCREASE_PER_TICK;
    });

    state = processGameTick(state, runtime);

    expect(
      Object.values(state.colonists).filter(
        (colonist) => colonist.behavior === 'sleep',
      ),
    ).toHaveLength(1);
    expect(
      Object.values(state.reservations).filter(
        (reservation) =>
          reservation.entityId === 'bed-1' &&
          reservation.behavior === 'sleep',
      ),
    ).toHaveLength(1);
  });

  it('interrupts active work without retry/cooldown and releases every job reservation', () => {
    const runtime = createMovementRuntime();
    let state = createState(5, 2);
    state.tiles['2,0'].terrain = 'forest';
    const job = makeChopJob({ retryCount: 2 });
    state = addItem(state, {
      id: 'food-1',
      type: 'food',
      quantity: 1,
      position: { x: 3, y: 0 },
      reservedByJobId: null,
    });
    state = {
      ...state,
      jobs: { [job.id]: job },
      jobTargetIndex: { '2,0': job.id },
      designations: { '2,0': 'chop' },
      reservations: {
        '2,0': {
          entityId: '2,0',
          jobId: job.id,
          colonistId: 'colonist-1',
          behavior: null,
        },
      },
      colonists: {
        ...state.colonists,
        'colonist-1': {
          ...state.colonists['colonist-1'],
          currentJobId: job.id,
          needs: {
            hunger:
              HUNGER_BEHAVIOR_THRESHOLD - HUNGER_INCREASE_PER_TICK,
            sleep: 0,
          },
        },
      },
    };

    state = processGameTick(state, runtime);

    expect(state.jobs[job.id]).toMatchObject({
      state: 'pending',
      reservedBy: null,
      retryCount: 2,
      cooldownUntilTick: null,
    });
    expect(state.reservations['2,0']).toBeUndefined();
    expect(
      Object.values(state.reservations).filter(
        (reservation) => reservation.jobId === job.id,
      ),
    ).toEqual([]);
    expect(state.colonists['colonist-1'].currentJobId).toBeNull();
    expect(state.colonists['colonist-1'].behavior).toBe('eat');
  });

  it('releases both haul reservations when needs interrupt carrying work', () => {
    const runtime = createMovementRuntime();
    let state = addStorage(createState(5, 1), ['4,0']);
    state = addItem(state, {
      id: 'stone-1',
      type: 'stone',
      quantity: 4,
      position: { x: 2, y: 0 },
      reservedByJobId: 'job:haul:stone-1',
    });
    const job: Job = {
      id: 'job:haul:stone-1',
      type: 'haul',
      priority: 2,
      targetTileId: '2,0',
      targetEntityId: 'stone-1',
      state: 'active',
      reservedBy: 'colonist-1',
      createdAtTick: 0,
      retryCount: 1,
      cooldownUntilTick: null,
      workTileId: '2,0',
      workTicksCompleted: 1,
      destinationTileId: '4,0',
    };
    state = {
      ...state,
      jobs: { [job.id]: job },
      colonists: {
        ...state.colonists,
        'colonist-1': {
          ...state.colonists['colonist-1'],
          currentJobId: job.id,
        },
      },
      reservations: {
        'stone-1': {
          entityId: 'stone-1',
          jobId: job.id,
          colonistId: 'colonist-1',
          behavior: null,
        },
        'storage-capacity:4,0:job:haul:stone-1': {
          entityId: 'storage-capacity:4,0:job:haul:stone-1',
          jobId: job.id,
          colonistId: 'colonist-1',
          behavior: null,
        },
      },
    };

    state = releaseJobForNeeds(state, runtime, job.id);

    expect(state.jobs[job.id]).toMatchObject({
      state: 'pending',
      retryCount: 1,
      cooldownUntilTick: null,
      destinationTileId: null,
    });
    expect(
      Object.values(state.reservations).filter(
        (reservation) => reservation.jobId === job.id,
      ),
    ).toEqual([]);
    expect(state.items['stone-1'].reservedByJobId).toBeNull();
  });

  it('grows farm stages, generates one farm job, and harvests food', () => {
    const runtime = createMovementRuntime();
    let state = addBuilding(
      createState(3, 1, [{ x: 1, y: 0 }]),
      'farm-1',
      'farmPlot',
      '1,0',
      0,
    );
    state.buildings['farm-1'].farmGrowthTicks =
      FARM_GROWTH_TICKS_PER_STAGE - 1;
    state = advanceNeedsAndFarmGrowth(state);
    expect(state.buildings['farm-1']).toMatchObject({
      farmGrowthStage: 1,
      farmGrowthTicks: 0,
    });
    for (
      let tick = 0;
      tick < FARM_GROWTH_TICKS_PER_STAGE;
      tick += 1
    ) {
      state = advanceNeedsAndFarmGrowth(state);
    }
    expect(state.buildings['farm-1'].farmGrowthStage).toBe(2);

    state = generateSurvivalJobs(state);
    state = generateSurvivalJobs(state);
    const farmJobs = Object.values(state.jobs).filter(
      ({ type }) => type === 'farm',
    );
    expect(farmJobs).toHaveLength(1);
    const candidate = getJobCandidates(state, 'colonist-1')[0];
    state = reserveJob(state, runtime, 'colonist-1', candidate);
    state = activateReservedJobs(state);
    for (let tick = 0; tick < FARM_WORK_TICKS; tick += 1) {
      state = processActiveJobsAfterMovement(state, runtime);
    }

    expect(state.jobs[farmJobs[0].id].state).toBe('completed');
    expect(state.buildings['farm-1']).toMatchObject({
      farmGrowthStage: 0,
      farmGrowthTicks: 0,
    });
    expect(Object.values(state.items)[0]).toMatchObject({
      type: 'food',
      quantity: FOOD_PER_HARVEST,
    });
    expect(state.reservations).toEqual({});
  });

  it('reserves both haul source and storage capacity, then never hauls back out', () => {
    const runtime = createMovementRuntime();
    let state = addStorage(createState(6, 1), ['5,0']);
    state = addItem(state, {
      id: 'wood-1',
      type: 'wood',
      quantity: Math.min(5, STORAGE_TILE_CAPACITY),
      position: { x: 2, y: 0 },
      reservedByJobId: null,
    });
    state = generateSurvivalJobs(state);
    const candidate = getJobCandidates(state, 'colonist-1')[0];
    const jobId = candidate.jobId;
    state = reserveJob(state, runtime, 'colonist-1', candidate);

    const ownedReservations = Object.values(state.reservations).filter(
      (reservation) => reservation.jobId === jobId,
    );
    expect(ownedReservations).toHaveLength(2);
    expect(ownedReservations.some(({ entityId }) => entityId === 'wood-1')).toBe(
      true,
    );
    expect(
      ownedReservations.some(({ entityId }) =>
        entityId.startsWith('storage-capacity:5,0:'),
      ),
    ).toBe(true);

    for (let tick = 0; tick < 2_000; tick += 1) {
      state = processGameTick(state, runtime);
    }
    expect(state.items['wood-1'].position).toEqual({ x: 5, y: 0 });
    expect(
      Object.values(state.jobs).filter(
        (job) =>
          job.type === 'haul' &&
          job.targetEntityId === 'wood-1' &&
          job.state !== 'completed',
      ),
    ).toEqual([]);
    expect(
      Object.values(state.jobs).filter(
        (job) =>
          job.type === 'haul' && job.targetEntityId === 'wood-1',
      ),
    ).toHaveLength(1);
  });

  it('counts incoming haul reservations against storage tile capacity', () => {
    const runtime = createMovementRuntime();
    let state = addStorage(
      createState(6, 2, [
        { x: 0, y: 0 },
        { x: 0, y: 1 },
      ]),
      ['5,0'],
    );
    state = addItem(state, {
      id: 'wood-1',
      type: 'wood',
      quantity: 6,
      position: { x: 2, y: 0 },
      reservedByJobId: null,
    });
    state = addItem(state, {
      id: 'stone-1',
      type: 'stone',
      quantity: 6,
      position: { x: 2, y: 1 },
      reservedByJobId: null,
    });
    state = generateSurvivalJobs(state);
    state = reserveJob(
      state,
      runtime,
      'colonist-1',
      getJobCandidates(state, 'colonist-1')[0],
    );

    expect(getJobCandidates(state, 'colonist-2')).toEqual([]);
    expect(
      Object.values(state.reservations).filter(({ entityId }) =>
        entityId.startsWith('storage-capacity:5,0:'),
      ),
    ).toHaveLength(1);
  });

  it('caps failure logs and preserves the logs reference when no entry is added', () => {
    const runtime = createMovementRuntime();
    let state = createState(3, 1);
    state.tiles['2,0'].terrain = 'forest';
    const retryJob = makeChopJob();
    state = {
      ...state,
      jobs: { [retryJob.id]: retryJob },
      reservations: {
        '2,0': {
          entityId: '2,0',
          jobId: retryJob.id,
          colonistId: 'colonist-1',
          behavior: null,
        },
      },
      colonists: {
        ...state.colonists,
        'colonist-1': {
          ...state.colonists['colonist-1'],
          currentJobId: retryJob.id,
        },
      },
    };
    const originalLogs = state.logs;
    state = releaseFailedJob(state, runtime, retryJob.id);
    expect(state.logs).toBe(originalLogs);

    for (let index = 0; index < MAX_LOG_ENTRIES + 5; index += 1) {
      const job = makeChopJob({
        id: `job:failure:${index}`,
        retryCount: 3,
      });
      state = {
        ...state,
        tick: index,
        jobs: { ...state.jobs, [job.id]: job },
        reservations: {
          ...state.reservations,
          '2,0': {
            entityId: '2,0',
            jobId: job.id,
            colonistId: 'colonist-1',
            behavior: null,
          },
        },
        colonists: {
          ...state.colonists,
          'colonist-1': {
            ...state.colonists['colonist-1'],
            currentJobId: job.id,
          },
        },
      };
      state = releaseFailedJob(state, runtime, job.id);
    }

    expect(state.logs).toHaveLength(MAX_LOG_ENTRIES);
    expect(state.logs[0].jobId).toBe('job:failure:5');
    expect(state.logs.at(-1)?.jobId).toBe(
      `job:failure:${MAX_LOG_ENTRIES + 4}`,
    );
  });

  it('survives 9,000 unattended ticks with bounded logs and no orphan reservations', () => {
    const runtime = createMovementRuntime();
    let state = createInitialGameState(20260729);
    const maximums = Object.fromEntries(
      Object.keys(state.colonists).map((colonistId) => [
        colonistId,
        { hunger: 0, sleep: 0 },
      ]),
    ) as Record<string, { hunger: number; sleep: number }>;
    const eatCounts: Record<string, number> = {};
    const sleepCounts: Record<string, number> = {};
    const completedFarmJobs = new Set<string>();
    const completedHaulJobs = new Set<string>();
    let buildJobsSeen = 0;

    for (let tick = 0; tick < 9_000; tick += 1) {
      const previous = state;
      state = processGameTick(state, runtime);
      Object.values(state.colonists).forEach((colonist) => {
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
          eatCounts[colonist.id] = (eatCounts[colonist.id] ?? 0) + 1;
        }
        if (
          previous.colonists[colonist.id].behavior !== 'sleep' &&
          colonist.behavior === 'sleep'
        ) {
          sleepCounts[colonist.id] = (sleepCounts[colonist.id] ?? 0) + 1;
        }
      });
      Object.values(state.jobs).forEach((job) => {
        if (job.state === 'completed' && job.type === 'farm') {
          completedFarmJobs.add(job.id);
        }
        if (job.state === 'completed' && job.type === 'haul') {
          completedHaulJobs.add(job.id);
        }
        if (job.type === 'build') {
          buildJobsSeen += 1;
        }
      });
    }

    const orphanReservations = Object.values(state.reservations).filter(
      (reservation: Reservation) => {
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
      },
    );
    const measurements = {
      maximums,
      eatCounts,
      sleepCounts,
      harvestCount: completedFarmJobs.size,
      haulCount: completedHaulJobs.size,
      logsLength: state.logs.length,
      orphanReservations: orphanReservations.length,
    };
    console.info(`Week 5 headless metrics: ${JSON.stringify(measurements)}`);

    expect(Object.keys(state.colonists)).toHaveLength(3);
    expect(Object.values(eatCounts).reduce((sum, count) => sum + count, 0))
      .toBeGreaterThan(0);
    expect(Object.values(sleepCounts).reduce((sum, count) => sum + count, 0))
      .toBeGreaterThan(0);
    expect(completedFarmJobs.size).toBeGreaterThan(0);
    expect(completedHaulJobs.size).toBeGreaterThan(0);
    expect(buildJobsSeen).toBe(0);
    expect(state.logs.length).toBeLessThanOrEqual(MAX_LOG_ENTRIES);
    expect(orphanReservations).toEqual([]);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  }, 30_000);
});
