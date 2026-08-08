import { describe, expect, it } from 'vitest';

import { processGameTick } from '../src/sim/gameTick';
import {
  generateDesignatedJobs,
  getJobCandidates,
  processActiveJobsAfterMovement,
} from '../src/sim/jobs';
import {
  assignColonistDestination,
  createMovementRuntime,
} from '../src/sim/manualMovement';
import { placeBuildingBlueprint } from '../src/state/buildingActions';
import { createEmptyGameState } from '../src/state/createEmptyGameState';
import { createInitialGameState } from '../src/state/createInitialGameState';
import { designateChop, designateMine } from '../src/state/designationActions';
import { applyUiAction, gameStore } from '../src/state/gameStore';
import { setJobPriority } from '../src/state/jobPriorityActions';
import { setJobPriority as setStoredJobPriority } from '../src/state/simulationActions';
import { BUILD_WORK_TICKS } from '../src/sim/jobConstants';
import type {
  BuildingType,
  Colonist,
  ColonistId,
  GameState,
  Item,
  Job,
  JobType,
  ResourceType,
  Tile,
  TileId,
  Vector2,
} from '../src/types';

const DEFAULT_PRIORITIES: Record<JobType, 0 | 1 | 2 | 3> = {
  chop: 2,
  mine: 2,
  farm: 2,
  build: 2,
  haul: 2,
};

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
    jobPriorities: { ...DEFAULT_PRIORITIES },
  };
}

function createState(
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
    tiles: createGrid(12, 5),
    colonists,
  };
}

function addItem(state: GameState, item: Item): GameState {
  const tileId = `${item.position.x},${item.position.y}`;
  return {
    ...state,
    items: {
      ...state.items,
      [item.id]: { ...item, position: { ...item.position } },
    },
    tiles: {
      ...state.tiles,
      [tileId]: {
        ...state.tiles[tileId],
        itemIds: [...state.tiles[tileId].itemIds, item.id],
      },
    },
  };
}

function addResourcesForBlueprint(
  state: GameState,
  requirements: readonly { type: ResourceType; quantity: number }[],
): GameState {
  return requirements.reduce(
    (nextState, requirement, index) =>
      addItem(nextState, {
        id: `resource-${requirement.type}-${index}`,
        type: requirement.type,
        quantity: requirement.quantity,
        position: { x: 1 + index, y: 2 },
        reservedByJobId: null,
      }),
    state,
  );
}

function ownedReservations(state: GameState, jobId: string): string[] {
  return Object.values(state.reservations)
    .filter((reservation) => reservation.jobId === jobId)
    .map((reservation) => reservation.entityId)
    .sort();
}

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

function duplicateReservedTargets(state: GameState): number {
  const targetIds = Object.values(state.jobs)
    .filter(
      (job) =>
        (job.state === 'reserved' || job.state === 'active') &&
        job.targetEntityId !== null,
    )
    .map((job) => job.targetEntityId as string);
  const destinationBuildingIds = Object.values(state.jobs)
    .filter(
      (job) =>
        job.type === 'haul' &&
        (job.state === 'reserved' || job.state === 'active') &&
        job.destinationBuildingId !== null,
    )
    .map((job) => job.destinationBuildingId as string);
  return (
    targetIds.length - new Set(targetIds).size +
    destinationBuildingIds.length - new Set(destinationBuildingIds).size
  );
}

describe('Week 6 building jobs', () => {
  it.each([
    ['wall', false],
    ['floor', true],
    ['door', true],
  ] as const)(
    'completes a %s blueprint only after its resources are hauled',
    (type: BuildingType, expectedWalkable: boolean) => {
      const runtime = createMovementRuntime();
      let state = placeBuildingBlueprint(createState(), type, '8,2');
      const blueprint = Object.values(state.buildings)[0];
      state = addResourcesForBlueprint(state, blueprint.requiredResources);

      expect(blueprint).toMatchObject({
        type,
        tileId: '8,2',
        isBlueprint: true,
      });
      expect(blueprint.requiredResources.length).toBeGreaterThan(0);
      expect(state.tiles['8,2'].buildingId).toBe(blueprint.id);

      let sawDualHaulReservation = false;
      let sawBuildCandidateAfterDelivery = false;
      let sawCompletedBuild = false;
      for (let tick = 0; tick < 600; tick += 1) {
        state = processGameTick(state, runtime);
        const haulJobs = Object.values(state.jobs).filter(
          (job) =>
            job.type === 'haul' && job.destinationBuildingId === blueprint.id &&
            (job.state === 'reserved' || job.state === 'active'),
        );
        haulJobs.forEach((haulJob) => {
          const reservations = ownedReservations(state, haulJob.id);
          expect(reservations).toHaveLength(2);
          expect(reservations).toContain(blueprint.id);
          sawDualHaulReservation = true;
        });

        const buildJob = Object.values(state.jobs).find(
          (job) => job.type === 'build' && job.targetEntityId === blueprint.id,
        );
        if (buildJob !== undefined && buildJob.state !== 'completed') {
          sawBuildCandidateAfterDelivery = true;
        }
        sawCompletedBuild ||= buildJob?.state === 'completed';
        if (sawCompletedBuild) {
          break;
        }
      }

      const completed = state.buildings[blueprint.id];
      expect(sawDualHaulReservation).toBe(true);
      expect(sawBuildCandidateAfterDelivery).toBe(true);
      expect(sawCompletedBuild).toBe(true);
      expect(completed).toMatchObject({ isBlueprint: false });
      expect(state.tiles[completed.tileId].walkable).toBe(expectedWalkable);
      expect(orphanReservations(state)).toEqual([]);
      expect(JSON.parse(JSON.stringify(state))).toEqual(state);
    },
  );

  it('does not offer build before the blueprint has every required resource', () => {
    let state = placeBuildingBlueprint(createState(), 'wall', '8,2');
    const blueprint = Object.values(state.buildings)[0];
    const firstRequirement = blueprint.requiredResources[0];
    state = addItem(state, {
      id: 'insufficient-resource',
      type: firstRequirement.type,
      quantity: Math.max(0, firstRequirement.quantity - 1),
      position: { x: 1, y: 2 },
      reservedByJobId: null,
    });

    state = processGameTick(state, createMovementRuntime());
    expect(
      Object.values(state.jobs).filter(
        (job) => job.type === 'build' && job.targetEntityId === blueprint.id,
      ),
    ).toEqual([]);
    expect(getJobCandidates(state, 'colonist-1')).not.toContainEqual(
      expect.objectContaining({ jobId: expect.stringContaining('build') }),
    );
  });

  it('uses per-colonist priorities, including zero as an opt-out', () => {
    let state = createState([
      { x: 0, y: 0 },
      { x: 11, y: 0 },
    ]);
    state = placeBuildingBlueprint(state, 'wall', '2,2');
    state = placeBuildingBlueprint(state, 'floor', '9,2');
    const blueprints = Object.values(state.buildings).sort((left, right) =>
      left.tileId.localeCompare(right.tileId),
    );
    state = addResourcesForBlueprint(
      state,
      blueprints.flatMap((building) => building.requiredResources),
    );

    state = setJobPriority(state, 'colonist-1', 'build', 1);
    state = setJobPriority(state, 'colonist-2', 'build', 3);
    expect(state.colonists['colonist-1'].jobPriorities.build).toBe(1);
    expect(state.colonists['colonist-2'].jobPriorities.build).toBe(3);

    [0, 1, 2, 3].forEach((priority) => {
      const updated = setJobPriority(state, 'colonist-1', 'haul', priority);
      expect(updated.colonists['colonist-1'].jobPriorities.haul).toBe(priority);
    });
    expect(setJobPriority(state, 'colonist-1', 'haul', -1)).toBe(state);
    expect(setJobPriority(state, 'colonist-1', 'haul', 4)).toBe(state);

    state = setJobPriority(state, 'colonist-1', 'haul', 0);
    state = processGameTick(state, createMovementRuntime());
    expect(
      getJobCandidates(state, 'colonist-1').some(
        (candidate) => state.jobs[candidate.jobId].type === 'haul',
      ),
    ).toBe(false);
  });

  it('sorts the same pending jobs differently for each colonist', () => {
    let state = createState([
      { x: 0, y: 0 },
      { x: 11, y: 0 },
    ]);
    state.tiles['2,0'].terrain = 'forest';
    state.tiles['9,0'].terrain = 'stone';
    state.tiles['9,0'].walkable = false;
    state = generateDesignatedJobs(
      designateMine(designateChop(state, '2,0'), '9,0'),
    );
    state = setJobPriority(state, 'colonist-1', 'chop', 1);
    state = setJobPriority(state, 'colonist-1', 'mine', 3);
    state = setJobPriority(state, 'colonist-2', 'chop', 3);
    state = setJobPriority(state, 'colonist-2', 'mine', 1);

    const firstChoice = getJobCandidates(state, 'colonist-1')[0];
    const secondChoice = getJobCandidates(state, 'colonist-2')[0];
    expect(state.jobs[firstChoice.jobId].type).toBe('chop');
    expect(state.jobs[secondChoice.jobId].type).toBe('mine');
  });

  it('gives every initial colonist all five job-priority keys', () => {
    const expectedKeys: JobType[] = ['chop', 'mine', 'farm', 'build', 'haul'];
    Object.values(createInitialGameState(20260731).colonists).forEach(
      (colonist) => {
        expect(Object.keys(colonist.jobPriorities).sort()).toEqual(
          [...expectedKeys].sort(),
        );
        Object.values(colonist.jobPriorities).forEach((priority) => {
          expect(priority).toBeGreaterThanOrEqual(0);
          expect(priority).toBeLessThanOrEqual(3);
        });
      },
    );
  });

  it('updates the real store only through the public priority action', () => {
    const initialState = gameStore.getState();
    const colonistId = Object.keys(initialState.colonists)[0];
    const previousPriority = initialState.colonists[colonistId].jobPriorities.build;
    try {
      setStoredJobPriority(colonistId, 'build', 1);
      expect(gameStore.getState().colonists[colonistId].jobPriorities.build).toBe(
        1,
      );
    } finally {
      applyUiAction((state) =>
        setJobPriority(state, colonistId, 'build', previousPriority),
      );
    }
  });

  it('invalidates only paths that contain the completed wall tile', () => {
    const runtime = createMovementRuntime();
    let state = placeBuildingBlueprint(createState([
      { x: 0, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: 2 },
    ]), 'wall', '5,0');
    const blueprint = Object.values(state.buildings)[0];
    const buildJob: Job = {
      id: 'job:build:wall-path-index',
      type: 'build',
      priority: 2,
      targetTileId: blueprint.tileId,
      targetEntityId: blueprint.id,
      state: 'active',
      reservedBy: 'colonist-1',
      createdAtTick: 0,
      retryCount: 0,
      cooldownUntilTick: null,
      workTileId: blueprint.tileId,
      workTicksCompleted: BUILD_WORK_TICKS - 1,
      destinationTileId: null,
      destinationBuildingId: null,
      haulQuantity: 0,
    };
    state = {
      ...state,
      buildings: {
        ...state.buildings,
        [blueprint.id]: { ...blueprint, requiredResources: [] },
      },
      jobs: { [buildJob.id]: buildJob },
      jobTargetIndex: { [blueprint.id]: buildJob.id },
      reservations: {
        [blueprint.id]: {
          entityId: blueprint.id,
          jobId: buildJob.id,
          colonistId: 'colonist-1',
          behavior: null,
        },
      },
      colonists: {
        ...state.colonists,
        'colonist-1': {
          ...state.colonists['colonist-1'],
          position: { x: 5, y: 0 },
          currentJobId: buildJob.id,
        },
      },
    };
    state = assignColonistDestination(
      state,
      runtime,
      'colonist-2',
      state.tiles['8,0'],
    );
    state = assignColonistDestination(
      state,
      runtime,
      'colonist-3',
      state.tiles['8,2'],
    );
    const retainedPath = state.colonists['colonist-3'].path;
    expect(state.colonists['colonist-2'].path).toContainEqual({ x: 5, y: 0 });
    expect(retainedPath).not.toContainEqual({ x: 5, y: 0 });

    state = processActiveJobsAfterMovement(state, runtime);

    expect(state.buildings[blueprint.id].isBlueprint).toBe(false);
    expect(state.tiles['5,0'].walkable).toBe(false);
    expect(state.colonists['colonist-2'].path).toBeNull();
    expect(state.colonists['colonist-3'].path).toEqual(retainedPath);
    expect(runtime.pendingRepaths).toEqual(['colonist-2']);
  });

  it('finishes many walls in 3,000 ticks without duplicate or orphan reservations', () => {
    const runtime = createMovementRuntime();
    let state = createState([
      { x: 0, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: 2 },
    ]);
    const wallTiles = ['5,0', '6,0', '7,0', '8,0', '9,0', '10,0'];
    wallTiles.forEach((tileId) => {
      state = placeBuildingBlueprint(state, 'wall', tileId);
    });
    const requirements = Object.values(state.buildings).flatMap(
      (building) => building.requiredResources,
    );
    state = addResourcesForBlueprint(state, requirements);

    let duplicateReservations = 0;
    let completionTick = -1;
    for (let tick = 0; tick < 3_000; tick += 1) {
      state = processGameTick(state, runtime);
      duplicateReservations += duplicateReservedTargets(state);
      if (
        completionTick === -1 &&
        Object.values(state.buildings).filter(
          (building) => building.type === 'wall' && !building.isBlueprint,
        ).length === wallTiles.length
      ) {
        completionTick = state.tick;
      }
    }
    const metrics = {
      completedWalls: Object.values(state.buildings).filter(
        (building) => building.type === 'wall' && !building.isBlueprint,
      ).length,
      orphanReservations: orphanReservations(state).length,
      duplicateReservations,
      completionTick,
    };
    console.info(`Week 6 building metrics: ${JSON.stringify(metrics)}`);

    expect(metrics.completedWalls).toBe(wallTiles.length);
    expect(metrics.orphanReservations).toBe(0);
    expect(metrics.duplicateReservations).toBe(0);
    expect(metrics.completionTick).toBeGreaterThan(0);
    expect(metrics.completionTick).toBeLessThanOrEqual(3_000);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  }, 30_000);
});
