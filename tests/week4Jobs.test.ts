import { describe, expect, it } from 'vitest';

import {
  CHOP_WORK_TICKS,
  COOLDOWN_TICKS,
  MINE_WORK_TICKS,
  STONE_PER_MINE,
  WOOD_PER_CHOP,
} from '../src/sim/jobConstants';
import { processGameTick } from '../src/sim/gameTick';
import {
  activateReservedJobs,
  generateDesignatedJobs,
  getJobCandidates,
  processActiveJobsAfterMovement,
  releaseFailedJob,
  reserveJob,
} from '../src/sim/jobs';
import { createMovementRuntime } from '../src/sim/manualMovement';
import { rebuildPathIndex } from '../src/sim/pathIndex';
import { createEmptyGameState } from '../src/state/createEmptyGameState';
import {
  cancelChopDesignation,
  cancelMineDesignation,
  designateChop,
  designateMine,
} from '../src/state/designationActions';
import type {
  Colonist,
  ColonistId,
  GameState,
  Job,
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
  width = 8,
  height = 6,
  positions: Vector2[] = [{ x: 0, y: 0 }],
): GameState {
  const colonists = Object.fromEntries(
    positions.map((position, index) => {
      const id = `colonist-${index + 1}`;
      return [id, createColonist(id, position)];
    }),
  );
  return {
    ...createEmptyGameState(),
    tiles: createGrid(width, height),
    colonists,
  };
}

function setTerrain(
  state: GameState,
  tileId: TileId,
  terrain: 'forest' | 'stone',
): void {
  state.tiles[tileId].terrain = terrain;
  state.tiles[tileId].walkable = terrain === 'forest';
}

function designateTiles(
  initialState: GameState,
  type: 'chop' | 'mine',
  tileIds: TileId[],
): GameState {
  return tileIds.reduce(
    (state, tileId) =>
      type === 'chop'
        ? designateChop(state, tileId)
        : designateMine(state, tileId),
    initialState,
  );
}

function generatedJob(state: GameState, targetTileId: TileId): Job {
  const jobId = state.jobTargetIndex[targetTileId];
  const job = state.jobs[jobId];
  if (job === undefined) {
    throw new Error(`No job was generated for ${targetTileId}`);
  }
  return job;
}

function duplicateReservedOrActiveTargets(state: GameState): number {
  const counts: Record<string, number> = {};
  Object.values(state.jobs).forEach((job) => {
    if (
      (job.state === 'reserved' || job.state === 'active') &&
      job.targetEntityId !== null &&
      job.reservedBy !== null
    ) {
      counts[job.targetEntityId] = (counts[job.targetEntityId] ?? 0) + 1;
    }
  });
  return Object.values(counts).filter((count) => count >= 2).length;
}

function runHeadless(
  initialState: GameState,
  expectedCompleted: number,
): { state: GameState; completionTick: number; duplicateDetections: number } {
  const runtime = createMovementRuntime();
  let state = initialState;
  let duplicateDetections = 0;
  let completionTick = -1;

  for (let iteration = 0; iteration < 1_000; iteration += 1) {
    state = processGameTick(state, runtime);
    duplicateDetections += duplicateReservedOrActiveTargets(state);
    if (
      completionTick === -1 &&
      Object.values(state.jobs).filter((job) => job.state === 'completed')
        .length === expectedCompleted
    ) {
      completionTick = state.tick;
    }
  }

  return { state, completionTick, duplicateDetections };
}

describe('Week 4 job system core', () => {
  it('adds and cancels only terrain-compatible chop and mine designations', () => {
    let state = createState();
    setTerrain(state, '1,1', 'forest');
    setTerrain(state, '2,1', 'stone');

    state = designateChop(state, '1,1');
    state = designateMine(state, '2,1');
    state = designateMine(state, '1,1');
    state = designateChop(state, '2,1');
    expect(state.designations).toEqual({ '1,1': 'chop', '2,1': 'mine' });

    state = cancelChopDesignation(state, '1,1');
    state = cancelMineDesignation(state, '2,1');
    expect(state.designations).toEqual({});
  });

  it('releases a reserved job through the lifecycle after its designation is cancelled', () => {
    const runtime = createMovementRuntime();
    let state = createState(4, 2);
    setTerrain(state, '2,0', 'forest');
    state = designateChop(state, '2,0');
    state = processGameTick(state, runtime);
    const jobId = state.jobTargetIndex['2,0'];
    expect(state.jobs[jobId].state).toBe('reserved');

    state = cancelChopDesignation(state, '2,0');
    state = processGameTick(state, runtime);

    expect(state.jobs[jobId].state).toBe('cancelled');
    expect(state.reservations).toEqual({});
    expect(state.colonists['colonist-1'].currentJobId).toBeNull();
    expect(state.colonists['colonist-1'].pathTargetTileId).toBeNull();
  });

  it('moves a job pending → reserved → active → completed and releases its reservation', () => {
    const runtime = createMovementRuntime();
    let state = createState(4, 2);
    setTerrain(state, '2,0', 'forest');
    state = designateChop(state, '2,0');
    state = generateDesignatedJobs(state);
    const jobId = state.jobTargetIndex['2,0'];
    expect(state.jobs[jobId].state).toBe('pending');

    const candidate = getJobCandidates(state, 'colonist-1')[0];
    state = reserveJob(state, runtime, 'colonist-1', candidate);
    expect(state.jobs[jobId].state).toBe('reserved');
    expect(state.reservations['2,0']).toEqual({
      entityId: '2,0',
      jobId,
      colonistId: 'colonist-1',
      behavior: null,
    });

    state = activateReservedJobs(state);
    expect(state.jobs[jobId].state).toBe('active');
    expect(state.colonists['colonist-1'].currentJobId).toBe(jobId);

    for (let tick = 0; tick < CHOP_WORK_TICKS + 3; tick += 1) {
      state = processGameTick(state, runtime);
    }
    expect(state.jobs[jobId].state).toBe('completed');
    expect(state.reservations).toEqual({});
    expect(state.colonists['colonist-1'].currentJobId).toBeNull();
  });

  it('prevents two colonists from reserving the same target entity', () => {
    const runtime = createMovementRuntime();
    let state = createState(4, 2, [
      { x: 0, y: 0 },
      { x: 0, y: 1 },
    ]);
    setTerrain(state, '2,0', 'forest');
    state = generateDesignatedJobs(designateChop(state, '2,0'));
    const firstCandidate = getJobCandidates(state, 'colonist-1')[0];
    const staleSecondCandidate = getJobCandidates(state, 'colonist-2')[0];

    state = reserveJob(state, runtime, 'colonist-1', firstCandidate);
    state = reserveJob(
      state,
      runtime,
      'colonist-2',
      staleSecondCandidate,
    );

    expect(Object.keys(state.reservations)).toEqual(['2,0']);
    expect(state.reservations['2,0'].colonistId).toBe('colonist-1');
    expect(generatedJob(state, '2,0').reservedBy).toBe('colonist-1');
  });

  it('uses the target reverse index to prevent duplicate job generation', () => {
    let state = createState();
    setTerrain(state, '1,1', 'forest');
    state = designateChop(state, '1,1');
    state = generateDesignatedJobs(state);
    state = generateDesignatedJobs(state);

    expect(state.jobTargetIndex).toEqual({ '1,1': 'job:chop:1,1' });
    expect(Object.values(state.jobs)).toHaveLength(1);
  });

  it('retries with a 50 tick cooldown, then fails and leaves candidates after the fourth failure', () => {
    const runtime = createMovementRuntime();
    let state = createState(3, 2);
    setTerrain(state, '1,0', 'forest');
    state = generateDesignatedJobs(designateChop(state, '1,0'));
    const jobId = state.jobTargetIndex['1,0'];
    state = reserveJob(
      state,
      runtime,
      'colonist-1',
      getJobCandidates(state, 'colonist-1')[0],
    );
    state = activateReservedJobs({ ...state, tick: 7 });
    state = releaseFailedJob(state, runtime, jobId);

    expect(state.jobs[jobId]).toMatchObject({
      state: 'pending',
      retryCount: 1,
      cooldownUntilTick: 7 + COOLDOWN_TICKS,
      reservedBy: null,
    });
    expect(getJobCandidates({ ...state, tick: 56 }, 'colonist-1')).toEqual([]);
    expect(getJobCandidates({ ...state, tick: 57 }, 'colonist-1')).toHaveLength(
      1,
    );

    for (const failureTick of [100, 200, 300]) {
      const job = state.jobs[jobId];
      state = {
        ...state,
        tick: failureTick,
        jobs: {
          ...state.jobs,
          [jobId]: { ...job, state: 'active', reservedBy: 'colonist-1' },
        },
        colonists: {
          ...state.colonists,
          'colonist-1': {
            ...state.colonists['colonist-1'],
            currentJobId: jobId,
          },
        },
        reservations: {
          '1,0': {
            entityId: '1,0',
            jobId,
            colonistId: 'colonist-1',
          },
        },
      };
      state = releaseFailedJob(state, runtime, jobId);
    }

    expect(state.jobs[jobId]).toMatchObject({
      state: 'failed',
      retryCount: 4,
      cooldownUntilTick: 300 + COOLDOWN_TICKS,
    });
    expect(state.logs.at(-1)).toMatchObject({
      tick: 300,
      type: 'job-failed',
      jobId,
    });
    expect(getJobCandidates({ ...state, tick: 1_000 }, 'colonist-1')).toEqual(
      [],
    );
  });

  it('sorts candidates by the colonist job priority and then ascending distance', () => {
    let state = createState(7, 2);
    ['1,0', '4,0'].forEach((tileId) => setTerrain(state, tileId, 'forest'));
    setTerrain(state, '6,0', 'stone');
    state = generateDesignatedJobs(
      designateMine(designateTiles(state, 'chop', ['1,0', '4,0']), '6,0'),
    );
    state = {
      ...state,
      colonists: {
        ...state.colonists,
        'colonist-1': {
          ...state.colonists['colonist-1'],
          jobPriorities: { chop: 2, mine: 1, farm: 2, build: 2, haul: 2 },
        },
      },
    };

    expect(
      getJobCandidates(state, 'colonist-1').map(({ jobId }) => jobId),
    ).toEqual(['job:mine:6,0', 'job:chop:1,0', 'job:chop:4,0']);
  });

  it('excludes pending jobs until cooldownUntilTick has been reached', () => {
    let state = createState(3, 2);
    setTerrain(state, '1,0', 'forest');
    state = generateDesignatedJobs(designateChop(state, '1,0'));
    const jobId = state.jobTargetIndex['1,0'];
    state = {
      ...state,
      tick: 20,
      jobs: {
        ...state.jobs,
        [jobId]: { ...state.jobs[jobId], cooldownUntilTick: 21 },
      },
    };

    expect(getJobCandidates(state, 'colonist-1')).toEqual([]);
    expect(
      getJobCandidates({ ...state, tick: 21 }, 'colonist-1').map(
        ({ jobId: candidateJobId }) => candidateJobId,
      ),
    ).toEqual([jobId]);
  });

  it('chops 50 designated trees with three colonists and no duplicate target ownership', () => {
    let state = createState(12, 6, [
      { x: 0, y: 0 },
      { x: 0, y: 2 },
      { x: 0, y: 4 },
    ]);
    const targets = Object.keys(state.tiles)
      .filter((tileId) => !['0,0', '0,2', '0,4'].includes(tileId))
      .slice(0, 50);
    targets.forEach((tileId) => setTerrain(state, tileId, 'forest'));
    state = designateTiles(state, 'chop', targets);

    const result = runHeadless(state, 50);
    console.info(
      `Week 4 headless chop: completedTick=${result.completionTick}, duplicateReservations=${result.duplicateDetections}`,
    );

    expect(result.completionTick).toBeGreaterThan(0);
    expect(result.completionTick).toBeLessThanOrEqual(1_000);
    expect(result.state.tick).toBe(1_000);
    expect(result.duplicateDetections).toBe(0);
    expect(
      Object.values(result.state.jobs).filter(
        (job) => job.state === 'completed' && job.type === 'chop',
      ),
    ).toHaveLength(50);
    expect(targets.every((tileId) => result.state.tiles[tileId].terrain === 'grass'))
      .toBe(true);
  });

  it('mines 30 designated stone tiles from adjacent work tiles with no duplicate target ownership', () => {
    let state = createState(16, 8, [
      { x: 0, y: 0 },
      { x: 0, y: 4 },
      { x: 0, y: 7 },
    ]);
    const targets: TileId[] = [];
    for (let y = 1; y < 8 && targets.length < 30; y += 2) {
      for (let x = 1; x < 16 && targets.length < 30; x += 2) {
        targets.push(`${x},${y}`);
      }
    }
    targets.forEach((tileId) => setTerrain(state, tileId, 'stone'));
    state = designateTiles(state, 'mine', targets);
    const generated = generateDesignatedJobs(state);
    const firstCandidate = getJobCandidates(generated, 'colonist-1')[0];
    const target = generated.tiles[
      generated.jobs[firstCandidate.jobId].targetTileId as TileId
    ];
    const workTile = generated.tiles[firstCandidate.workTileId];
    expect(firstCandidate.workTileId).not.toBe(target.id);
    expect(Math.abs(target.x - workTile.x) + Math.abs(target.y - workTile.y)).toBe(
      1,
    );
    expect(workTile.walkable).toBe(true);

    const result = runHeadless(state, 30);
    console.info(
      `Week 4 headless mine: completedTick=${result.completionTick}, duplicateReservations=${result.duplicateDetections}`,
    );

    expect(result.completionTick).toBeGreaterThan(0);
    expect(result.completionTick).toBeLessThanOrEqual(1_000);
    expect(result.state.tick).toBe(1_000);
    expect(result.duplicateDetections).toBe(0);
    expect(
      Object.values(result.state.jobs).filter(
        (job) => job.state === 'completed' && job.type === 'mine',
      ),
    ).toHaveLength(30);
    expect(
      targets.every(
        (tileId) =>
          result.state.tiles[tileId].terrain === 'grass' &&
          result.state.tiles[tileId].walkable,
      ),
    ).toBe(true);
  });

  it('filters out a mine target with no reachable walkable adjacent tile', () => {
    let state = createState(3, 3);
    ['1,1', '1,0', '0,1', '2,1', '1,2'].forEach((tileId) =>
      setTerrain(state, tileId, 'stone'),
    );
    state = generateDesignatedJobs(designateMine(state, '1,1'));

    expect(getJobCandidates(state, 'colonist-1')).toEqual([]);
  });

  it('invalidates only cached paths containing a newly walkable mined tile', () => {
    const runtime = createMovementRuntime();
    let state = createState(5, 3, [
      { x: 0, y: 1 },
      { x: 0, y: 0 },
      { x: 0, y: 2 },
    ]);
    setTerrain(state, '1,1', 'stone');
    state = generateDesignatedJobs(designateMine(state, '1,1'));
    const jobId = state.jobTargetIndex['1,1'];
    state = {
      ...state,
      jobs: {
        ...state.jobs,
        [jobId]: {
          ...state.jobs[jobId],
          state: 'active',
          reservedBy: 'colonist-1',
          workTileId: '0,1',
          workTicksCompleted: MINE_WORK_TICKS - 1,
        },
      },
      reservations: {
        '1,1': { entityId: '1,1', jobId, colonistId: 'colonist-1' },
      },
      colonists: {
        ...state.colonists,
        'colonist-1': {
          ...state.colonists['colonist-1'],
          currentJobId: jobId,
        },
        'colonist-2': {
          ...state.colonists['colonist-2'],
          path: [
            { x: 1, y: 1 },
            { x: 2, y: 1 },
          ],
          pathTargetTileId: '2,1',
        },
        'colonist-3': {
          ...state.colonists['colonist-3'],
          path: [
            { x: 1, y: 2 },
            { x: 2, y: 2 },
          ],
          pathTargetTileId: '2,2',
        },
      },
    };
    rebuildPathIndex(runtime.pathIndex, state.colonists);
    runtime.initialized = true;

    state = processActiveJobsAfterMovement(state, runtime);

    expect(state.tiles['1,1']).toMatchObject({
      terrain: 'grass',
      walkable: true,
    });
    expect(state.colonists['colonist-2'].path).toBeNull();
    expect(state.colonists['colonist-3'].path).toEqual([
      { x: 1, y: 2 },
      { x: 2, y: 2 },
    ]);
  });

  it('turns a chopped forest tile to grass and creates the configured wood item', () => {
    const runtime = createMovementRuntime();
    let state = createState(3, 2);
    setTerrain(state, '1,0', 'forest');
    state = designateChop(state, '1,0');
    for (let tick = 0; tick < CHOP_WORK_TICKS + 3; tick += 1) {
      state = processGameTick(state, runtime);
    }

    expect(state.tiles['1,0'].terrain).toBe('grass');
    const item = Object.values(state.items)[0];
    expect(item).toMatchObject({
      type: 'wood',
      quantity: WOOD_PER_CHOP,
      position: { x: 1, y: 0 },
    });
    expect(state.tiles['1,0'].itemIds).toContain(item.id);
  });

  it('creates the configured stone item after mining', () => {
    const runtime = createMovementRuntime();
    let state = createState(3, 2);
    setTerrain(state, '1,0', 'stone');
    state = designateMine(state, '1,0');
    for (let tick = 0; tick < MINE_WORK_TICKS + 3; tick += 1) {
      state = processGameTick(state, runtime);
    }

    expect(Object.values(state.items)[0]).toMatchObject({
      type: 'stone',
      quantity: STONE_PER_MINE,
      position: { x: 1, y: 0 },
    });
  });

  it('keeps the designation generator scoped to chop/mine and never creates build jobs', () => {
    const runtime = createMovementRuntime();
    let state = createState();
    setTerrain(state, '1,1', 'forest');
    setTerrain(state, '2,1', 'stone');
    state = generateDesignatedJobs(
      designateMine(designateChop(state, '1,1'), '2,1'),
    );

    expect(
      Object.values(state.jobs).filter((job) =>
        ['farm', 'build', 'haul'].includes(job.type),
      ),
    ).toEqual([]);

    const chopJob = generatedJob(state, '1,1');
    state = {
      ...state,
      jobs: {
        ...state.jobs,
        future: {
          ...chopJob,
          id: 'future',
          type: 'farm',
          state: 'active',
          targetTileId: null,
          targetEntityId: null,
          reservedBy: 'colonist-1',
        },
      },
      colonists: {
        ...state.colonists,
        'colonist-1': {
          ...state.colonists['colonist-1'],
          currentJobId: 'future',
        },
      },
    };
    state = processGameTick(state, runtime);

    expect(state.jobs.future.state).toBe('active');
    expect(state.colonists['colonist-1'].currentJobId).toBe('future');
  });

  it('round-trips real jobs, reservations, designations, and items through JSON', () => {
    const runtime = createMovementRuntime();
    let state = createState(6, 2, [
      { x: 0, y: 0 },
      { x: 0, y: 1 },
    ]);
    ['1,0', '2,0', '5,0'].forEach((tileId) =>
      setTerrain(state, tileId, 'forest'),
    );
    state = designateTiles(state, 'chop', ['1,0', '2,0', '5,0']);

    for (let tick = 0; tick < 100; tick += 1) {
      state = processGameTick(state, runtime);
      if (
        Object.keys(state.items).length > 0 &&
        Object.keys(state.reservations).length > 0
      ) {
        break;
      }
    }

    expect(Object.keys(state.jobs).length).toBeGreaterThan(0);
    expect(Object.keys(state.reservations).length).toBeGreaterThan(0);
    expect(Object.keys(state.items).length).toBeGreaterThan(0);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });
});
