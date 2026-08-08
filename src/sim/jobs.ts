import type {
  ColonistId,
  DeepReadonly,
  GameState,
  Item,
  Job,
  JobId,
  Reservation,
  Tile,
  TileId,
  Vector2,
} from '../types';
import {
  assignColonistDestination,
  changeTileWalkability,
  clearColonistDestination,
  type MovementRuntime,
} from './manualMovement';
import * as pathfinding from './pathfinding';
import type { PathFinder } from './pathfinding';
import {
  CHOP_WORK_TICKS,
  BUILD_WORK_TICKS,
  COOLDOWN_TICKS,
  DEFAULT_BUILD_PRIORITY,
  DEFAULT_CHOP_PRIORITY,
  DEFAULT_FARM_PRIORITY,
  DEFAULT_HAUL_PRIORITY,
  DEFAULT_MINE_PRIORITY,
  MAX_RETAINED_TERMINAL_JOBS,
  MAX_JOB_RETRIES,
  MAX_LOG_ENTRIES,
  MINE_WORK_TICKS,
  STONE_PER_MINE,
  WOOD_PER_CHOP,
} from './jobConstants';
import { MANA_CRYSTAL_PER_VEIN, isManaBuildingType } from './manaConstants';
import {
  FARM_WORK_TICKS,
  FOOD_PER_HARVEST,
  STORAGE_TILE_CAPACITY,
} from './survivalConstants';

export interface JobCandidate {
  jobId: JobId;
  workTileId: TileId;
  distance: number;
}

const CARDINAL_OFFSETS: readonly DeepReadonly<Vector2>[] = [
  { x: 0, y: -1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
];

function jobIdForTarget(
  type: 'chop' | 'mine' | 'farm' | 'build' | 'haul',
  targetId: string,
  tick?: number,
): JobId {
  return tick === undefined
    ? `job:${type}:${targetId}`
    : `job:${type}:${targetId}:${tick}`;
}

function workTicksForJob(job: DeepReadonly<Job>): number {
  if (job.type === 'chop') {
    return CHOP_WORK_TICKS;
  }
  if (job.type === 'mine') {
    return MINE_WORK_TICKS;
  }
  if (job.type === 'farm') {
    return FARM_WORK_TICKS;
  }
  return job.type === 'build' ? BUILD_WORK_TICKS : 0;
}

function isExecutableJob(job: DeepReadonly<Job>): boolean {
  return (
    job.type === 'chop' ||
    job.type === 'mine' ||
    job.type === 'farm' ||
    job.type === 'build' ||
    job.type === 'haul'
  );
}

export function isStorageTile(
  state: DeepReadonly<GameState>,
  tileId: TileId,
): boolean {
  return Object.values(state.zones).some(
    (zone) => zone.type === 'storage' && zone.tileIds.includes(tileId),
  );
}

function itemTileId(item: DeepReadonly<Item>): TileId {
  return `${item.position.x},${item.position.y}`;
}

function storageQuantityAt(
  state: DeepReadonly<GameState>,
  tileId: TileId,
): number {
  const tile = state.tiles[tileId];
  return (
    tile?.itemIds.reduce(
      (total, itemId) => total + (state.items[itemId]?.quantity ?? 0),
      0,
    ) ?? 0
  );
}

function reservedStorageQuantityAt(
  state: DeepReadonly<GameState>,
  tileId: TileId,
): number {
  return Object.values(state.reservations).reduce((total, reservation) => {
    if (reservation.jobId === null) {
      return total;
    }
    const job = state.jobs[reservation.jobId];
    if (
      job?.type !== 'haul' ||
      job.destinationTileId !== tileId ||
      !reservation.entityId.startsWith(`storage-capacity:${tileId}:`)
    ) {
      return total;
    }
    const item =
      job.targetEntityId === null
        ? undefined
        : state.items[job.targetEntityId];
    return total + (job.haulQuantity || item?.quantity || 0);
  }, 0);
}

function blueprintNeedsResource(
  building: DeepReadonly<GameState['buildings'][string]> | undefined,
  item: DeepReadonly<Item>,
): boolean {
  return Boolean(
    building?.isBlueprint &&
      building.requiredResources.some(
        (resource) => resource.type === item.type && resource.quantity > 0,
      ),
  );
}

function blueprintRemainingQuantity(
  building: DeepReadonly<GameState['buildings'][string]>,
  item: DeepReadonly<Item>,
): number {
  return (
    building.requiredResources.find(
      (resource) => resource.type === item.type && resource.quantity > 0,
    )?.quantity ?? 0
  );
}

function hasUnfinishedHaulToBlueprint(
  state: DeepReadonly<GameState>,
  buildingId: string,
): boolean {
  return Object.values(state.jobs).some(
    (job) =>
      job.type === 'haul' &&
      job.destinationBuildingId === buildingId &&
      job.state !== 'completed' &&
      job.state !== 'failed' &&
      job.state !== 'cancelled',
  );
}

function availableStorageTile(
  state: DeepReadonly<GameState>,
  item: DeepReadonly<Item>,
): Tile | null {
  const destination = Object.values(state.zones)
    .flatMap((zone) => zone.tileIds)
    .filter((tileId, index, tileIds) => tileIds.indexOf(tileId) === index)
    .map((tileId) => state.tiles[tileId])
    .filter((tile): tile is DeepReadonly<Tile> => tile?.walkable === true)
    .filter(
      (tile) =>
        storageQuantityAt(state, tile.id) +
          reservedStorageQuantityAt(state, tile.id) +
          item.quantity <=
        STORAGE_TILE_CAPACITY,
    )
    .filter(
      (tile) => pathfinding.findPath(state.tiles, item.position, tile) !== null,
    )
    .sort(
      (left, right) =>
        (pathfinding.findPath(state.tiles, item.position, left)?.length ??
          Number.POSITIVE_INFINITY) -
          (pathfinding.findPath(state.tiles, item.position, right)?.length ??
            Number.POSITIVE_INFINITY) ||
        left.id.localeCompare(right.id),
    )[0];
  return destination === undefined
    ? null
    : ({
        ...destination,
        itemIds: [...destination.itemIds],
      } as Tile);
}

function cloneTile(tile: DeepReadonly<Tile>): Tile {
  return {
    ...tile,
    itemIds: [...tile.itemIds],
  };
}

export function generateDesignatedJobs(
  state: DeepReadonly<GameState>,
): GameState {
  let changed = false;
  const jobs = { ...state.jobs } as Record<JobId, Job>;
  const jobTargetIndex = { ...state.jobTargetIndex } as Record<string, JobId>;

  Object.entries(state.designations)
    .sort(([first], [second]) => first.localeCompare(second))
    .forEach(([tileId, type]) => {
      const tile = state.tiles[tileId];
      const terrainMatches =
        (type === 'chop' && tile?.terrain === 'forest') ||
        (type === 'mine' &&
          (tile?.terrain === 'stone' || tile?.terrain === 'manaVein'));
      if (!terrainMatches) {
        return;
      }

      const indexedJobId = jobTargetIndex[tileId];
      if (indexedJobId !== undefined && jobs[indexedJobId] !== undefined) {
        return;
      }
      if (indexedJobId !== undefined) {
        delete jobTargetIndex[tileId];
      }

      const id = jobIdForTarget(type, tileId);
      jobs[id] = {
        id,
        type,
        priority:
          type === 'chop' ? DEFAULT_CHOP_PRIORITY : DEFAULT_MINE_PRIORITY,
        targetTileId: tileId,
        targetEntityId: tileId,
        state: 'pending',
        reservedBy: null,
        createdAtTick: state.tick,
        retryCount: 0,
        cooldownUntilTick: null,
        workTileId: null,
        workTicksCompleted: 0,
        destinationTileId: null,
        destinationBuildingId: null,
        haulQuantity: 0,
      };
      jobTargetIndex[tileId] = id;
      changed = true;
    });

  if (!changed) {
    return state as GameState;
  }

  return {
    ...state,
    jobs,
    jobTargetIndex,
  } as GameState;
}

export function generateSurvivalJobs(
  state: DeepReadonly<GameState>,
): GameState {
  let changed = false;
  const jobs = { ...state.jobs } as Record<JobId, Job>;
  const jobTargetIndex = { ...state.jobTargetIndex } as Record<string, JobId>;

  Object.values(state.buildings)
    .filter(
      (building) =>
        building.type === 'farmPlot' &&
        building.farmGrowthStage === 2 &&
        !building.isBlueprint,
    )
    .sort((left, right) => left.id.localeCompare(right.id))
    .forEach((building) => {
      const indexedJobId = jobTargetIndex[building.id];
      if (indexedJobId !== undefined && jobs[indexedJobId] !== undefined) {
        return;
      }
      if (indexedJobId !== undefined) {
        delete jobTargetIndex[building.id];
      }
      const id = jobIdForTarget('farm', building.id, state.tick);
      jobs[id] = {
        id,
        type: 'farm',
        priority: DEFAULT_FARM_PRIORITY,
        targetTileId: building.tileId,
        targetEntityId: building.id,
        state: 'pending',
        reservedBy: null,
        createdAtTick: state.tick,
        retryCount: 0,
        cooldownUntilTick: null,
        workTileId: null,
        workTicksCompleted: 0,
        destinationTileId: null,
        destinationBuildingId: null,
        haulQuantity: 0,
      };
      jobTargetIndex[building.id] = id;
      changed = true;
    });

  Object.values(state.items)
    .filter(
      (item) =>
        item.quantity > 0 &&
        !isStorageTile(state, itemTileId(item)) &&
        availableStorageTile(state, item) !== null,
    )
    .sort((left, right) => left.id.localeCompare(right.id))
    .forEach((item) => {
      const indexedJobId = jobTargetIndex[item.id];
      if (indexedJobId !== undefined && jobs[indexedJobId] !== undefined) {
        return;
      }
      if (indexedJobId !== undefined) {
        delete jobTargetIndex[item.id];
      }
      const id = jobIdForTarget('haul', item.id);
      jobs[id] = {
        id,
        type: 'haul',
        priority: DEFAULT_HAUL_PRIORITY,
        targetTileId: itemTileId(item),
        targetEntityId: item.id,
        state: 'pending',
        reservedBy: null,
        createdAtTick: state.tick,
        retryCount: 0,
        cooldownUntilTick: null,
        workTileId: null,
        workTicksCompleted: 0,
        destinationTileId: null,
        destinationBuildingId: null,
        haulQuantity: item.quantity,
      };
      jobTargetIndex[item.id] = id;
      changed = true;
    });

  return changed
    ? ({ ...state, jobs, jobTargetIndex } as GameState)
    : (state as GameState);
}

export function generateBuildingJobs(
  state: DeepReadonly<GameState>,
): GameState {
  let changed = false;
  const jobs = { ...state.jobs } as Record<JobId, Job>;
  const jobTargetIndex = { ...state.jobTargetIndex } as Record<string, JobId>;

  Object.values(state.buildings)
    .filter(
      (building) =>
        building.isBlueprint &&
        (building.type === 'wall' ||
          building.type === 'floor' ||
          building.type === 'door' ||
          isManaBuildingType(building.type)),
    )
    .sort((left, right) => left.id.localeCompare(right.id))
    .forEach((building) => {
      const targetTile = state.tiles[building.tileId];
      if (targetTile === undefined || !targetTile.walkable) {
        return;
      }

      if (building.requiredResources.length === 0) {
        const indexedJobId = jobTargetIndex[building.id];
        if (indexedJobId !== undefined && jobs[indexedJobId] !== undefined) {
          return;
        }
        if (indexedJobId !== undefined) {
          delete jobTargetIndex[building.id];
        }
        const id = jobIdForTarget('build', building.id);
        jobs[id] = {
          id,
          type: 'build',
          priority: DEFAULT_BUILD_PRIORITY,
          targetTileId: building.tileId,
          targetEntityId: building.id,
          state: 'pending',
          reservedBy: null,
          createdAtTick: state.tick,
          retryCount: 0,
          cooldownUntilTick: null,
          workTileId: null,
          workTicksCompleted: 0,
          destinationTileId: null,
          destinationBuildingId: null,
          haulQuantity: 0,
        };
        jobTargetIndex[building.id] = id;
        changed = true;
        return;
      }

      if (hasUnfinishedHaulToBlueprint(state, building.id)) {
        return;
      }
      const source = Object.values(state.items)
        .filter(
          (item) =>
            item.quantity > 0 &&
            jobTargetIndex[item.id] === undefined &&
            blueprintNeedsResource(building, item),
        )
        .sort((left, right) => left.id.localeCompare(right.id))[0];
      if (source === undefined) {
        return;
      }
      const id = jobIdForTarget('haul', source.id, state.tick);
      jobs[id] = {
        id,
        type: 'haul',
        priority: DEFAULT_HAUL_PRIORITY,
        targetTileId: itemTileId(source),
        targetEntityId: source.id,
        state: 'pending',
        reservedBy: null,
        createdAtTick: state.tick,
        retryCount: 0,
        cooldownUntilTick: null,
        workTileId: null,
        workTicksCompleted: 0,
        destinationTileId: null,
        destinationBuildingId: building.id,
        haulQuantity: Math.min(
          source.quantity,
          blueprintRemainingQuantity(building, source),
        ),
      };
      jobTargetIndex[source.id] = id;
      changed = true;
    });

  return changed
    ? ({ ...state, jobs, jobTargetIndex } as GameState)
    : (state as GameState);
}

function reachableWorkTiles(
  state: DeepReadonly<GameState>,
  job: DeepReadonly<Job>,
): readonly DeepReadonly<Tile>[] {
  const targetTile =
    job.targetTileId === null ? undefined : state.tiles[job.targetTileId];
  if (targetTile === undefined) {
    return [];
  }

  if (job.type === 'chop') {
    return targetTile.terrain === 'forest' && targetTile.walkable
      ? [targetTile]
      : [];
  }
  if (job.type === 'farm') {
    const building =
      job.targetEntityId === null
        ? undefined
        : state.buildings[job.targetEntityId];
    return building?.type === 'farmPlot' &&
      building.farmGrowthStage === 2 &&
      targetTile.walkable
      ? [targetTile]
      : [];
  }
  if (job.type === 'haul') {
    const item =
      job.targetEntityId === null
        ? undefined
        : state.items[job.targetEntityId];
    return item !== undefined &&
      item.quantity > 0 &&
      itemTileId(item) === targetTile.id &&
      targetTile.walkable &&
      (job.destinationBuildingId != null
        ? blueprintNeedsResource(
            state.buildings[job.destinationBuildingId],
            item,
          )
        : (!isStorageTile(state, targetTile.id) &&
          availableStorageTile(state, item) !== null))
      ? [targetTile]
      : [];
  }
  if (job.type === 'build') {
    const building =
      job.targetEntityId === null
        ? undefined
        : state.buildings[job.targetEntityId];
    return building?.isBlueprint &&
      building.requiredResources.length === 0 &&
      targetTile.walkable
      ? [targetTile]
      : [];
  }
  if (
    job.type !== 'mine' ||
    (targetTile.terrain !== 'stone' && targetTile.terrain !== 'manaVein')
  ) {
    return [];
  }

  return CARDINAL_OFFSETS.map(
    ({ x, y }) => state.tiles[`${targetTile.x + x},${targetTile.y + y}`],
  ).filter((tile): tile is DeepReadonly<Tile> => tile?.walkable === true);
}

export function getJobCandidates(
  state: DeepReadonly<GameState>,
  colonistId: ColonistId,
  pathFinder: PathFinder = pathfinding.findPath,
): JobCandidate[] {
  const colonist = state.colonists[colonistId];
  if (
    colonist === undefined ||
    colonist.currentJobId !== null ||
    colonist.behavior != null
  ) {
    return [];
  }

  const candidates: Array<JobCandidate & { priority: number; createdAt: number }> =
    [];

  Object.values(state.jobs).forEach((job) => {
    if (
      job.state !== 'pending' ||
      !isExecutableJob(job) ||
      (job.cooldownUntilTick !== null &&
        state.tick < job.cooldownUntilTick) ||
      job.targetEntityId === null ||
      state.reservations[job.targetEntityId] !== undefined
    ) {
      return;
    }
    const priority = colonist.jobPriorities[job.type];
    if (!Number.isInteger(priority) || priority < 1 || priority > 3) {
      return;
    }
    if (
      job.type === 'haul' &&
      job.destinationBuildingId != null &&
      state.reservations[job.destinationBuildingId] !== undefined
    ) {
      return;
    }

    let bestWorkTileId: TileId | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;

    reachableWorkTiles(state, job).forEach((workTile) => {
      const path = pathFinder(state.tiles, colonist.position, workTile);
      if (path === null) {
        return;
      }
      if (
        path.length < bestDistance ||
        (path.length === bestDistance &&
          (bestWorkTileId === null || workTile.id < bestWorkTileId))
      ) {
        bestWorkTileId = workTile.id;
        bestDistance = path.length;
      }
    });

    if (bestWorkTileId !== null) {
      candidates.push({
        jobId: job.id,
        workTileId: bestWorkTileId,
        distance: bestDistance,
        priority,
        createdAt: job.createdAtTick,
      });
    }
  });

  candidates.sort(
    (first, second) =>
      first.priority - second.priority ||
      first.distance - second.distance ||
      first.createdAt - second.createdAt ||
      first.jobId.localeCompare(second.jobId),
  );

  return candidates.map(({ jobId, workTileId, distance }) => ({
    jobId,
    workTileId,
    distance,
  }));
}

export function reserveJob(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  colonistId: ColonistId,
  candidate: DeepReadonly<JobCandidate>,
): GameState {
  const colonist = state.colonists[colonistId];
  const job = state.jobs[candidate.jobId];
  const targetEntityId = job?.targetEntityId;
  const workTile = state.tiles[candidate.workTileId];
  if (
    colonist === undefined ||
    colonist.currentJobId !== null ||
    job === undefined ||
    job.state !== 'pending' ||
    !isExecutableJob(job) ||
    colonist.jobPriorities[job.type] === 0 ||
    targetEntityId === null ||
    state.reservations[targetEntityId] !== undefined ||
    workTile === undefined ||
    !workTile.walkable
  ) {
    return state as GameState;
  }

  const routedState = assignColonistDestination(
    state,
    runtime,
    colonistId,
    workTile,
  );
  const routedColonist = routedState.colonists[colonistId];
  if (
    routedColonist === undefined ||
    (routedColonist.path === null &&
      (routedColonist.position.x !== workTile.x ||
        routedColonist.position.y !== workTile.y))
  ) {
    return state as GameState;
  }

  const reservation: Reservation = {
    entityId: targetEntityId,
    jobId: job.id,
    colonistId,
    behavior: null,
  };
  const haulItem =
    job.type === 'haul' ? state.items[targetEntityId] : undefined;
  if (job.type === 'haul' && haulItem === undefined) {
    return state as GameState;
  }
  const destinationBuilding =
    job.destinationBuildingId == null
      ? undefined
      : state.buildings[job.destinationBuildingId];
  const destinationTile =
    haulItem === undefined
      ? null
      : destinationBuilding === undefined
        ? availableStorageTile(state, haulItem)
        : state.tiles[destinationBuilding.tileId] ?? null;
  if (job.type === 'haul' && destinationTile === null) {
    return state as GameState;
  }
  if (
    destinationBuilding !== undefined &&
    (!blueprintNeedsResource(destinationBuilding, haulItem as Item) ||
      state.reservations[destinationBuilding.id] !== undefined)
  ) {
    return state as GameState;
  }
  const destinationReservationId =
    destinationTile === null
      ? null
      : destinationBuilding === undefined
        ? `storage-capacity:${destinationTile.id}:${job.id}`
        : destinationBuilding.id;
  const reservations = {
    ...routedState.reservations,
    [targetEntityId]: reservation,
  };
  if (destinationReservationId !== null) {
    reservations[destinationReservationId] = {
      entityId: destinationReservationId,
      jobId: job.id,
      colonistId,
      behavior: null,
    };
  }
  const items = { ...routedState.items };
  if (job.type === 'haul') {
    const item = routedState.items[targetEntityId];
    if (item === undefined) {
      return state as GameState;
    }
    items[item.id] = {
      ...item,
      position: { ...item.position },
      reservedByJobId: job.id,
    };
  }

  return {
    ...routedState,
    jobs: {
      ...routedState.jobs,
      [job.id]: {
        ...job,
        state: 'reserved',
        reservedBy: colonistId,
        workTileId: workTile.id,
        destinationTileId: destinationTile?.id ?? null,
        destinationBuildingId: destinationBuilding?.id ?? null,
        haulQuantity:
          job.type === 'haul'
            ? (job.haulQuantity || haulItem?.quantity || 0)
            : job.haulQuantity,
      },
    },
    reservations,
    items,
  } as GameState;
}

export function reserveJobsForIdleColonists(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  pathFinder: PathFinder = pathfinding.findPath,
): GameState {
  let nextState = state as GameState;

  Object.keys(state.colonists)
    .sort()
    .forEach((colonistId) => {
      const candidate = getJobCandidates(
        nextState,
        colonistId,
        pathFinder,
      )[0];
      if (candidate !== undefined) {
        nextState = reserveJob(nextState, runtime, colonistId, candidate);
      }
    });

  return nextState;
}

export function activateReservedJobs(
  state: DeepReadonly<GameState>,
): GameState {
  let changed = false;
  const jobs = { ...state.jobs } as Record<JobId, Job>;
  const colonists = { ...state.colonists };

  Object.values(state.jobs).forEach((job) => {
    if (
      job.state !== 'reserved' ||
      job.reservedBy === null ||
      !isExecutableJob(job)
    ) {
      return;
    }
    const colonist = state.colonists[job.reservedBy];
    const reservation =
      job.targetEntityId === null
        ? undefined
        : state.reservations[job.targetEntityId];
    if (
      colonist === undefined ||
      colonist.currentJobId !== null ||
      colonist.behavior != null ||
      reservation?.jobId !== job.id ||
      reservation.colonistId !== colonist.id
    ) {
      return;
    }

    jobs[job.id] = {
      ...job,
      state: 'active',
    } as Job;
    colonists[colonist.id] = {
      ...colonist,
      position: { ...colonist.position },
      path: colonist.path?.map((position) => ({ ...position })) ?? null,
      needs: { ...colonist.needs },
      currentJobId: job.id,
    };
    changed = true;
  });

  return changed
    ? ({ ...state, jobs, colonists } as GameState)
    : (state as GameState);
}

function releaseReservations(
  state: DeepReadonly<GameState>,
  job: DeepReadonly<Job>,
): Record<string, Reservation> {
  const reservations = { ...state.reservations } as Record<
    string,
    Reservation
  >;
  Object.entries(reservations).forEach(([entityId, reservation]) => {
    if (reservation.jobId === job.id) {
      delete reservations[entityId];
    }
  });
  return reservations;
}

function releaseHaulItem(
  state: DeepReadonly<GameState>,
  job: DeepReadonly<Job>,
): GameState['items'] {
  if (job.type !== 'haul' || job.targetEntityId === null) {
    return state.items as GameState['items'];
  }
  const item = state.items[job.targetEntityId];
  if (item === undefined || item.reservedByJobId !== job.id) {
    return state.items as GameState['items'];
  }
  return {
    ...state.items,
    [item.id]: {
      ...item,
      position: { ...item.position },
      reservedByJobId: null,
    },
  } as GameState['items'];
}

export function releaseCancelledJobs(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
): GameState {
  let nextState = state as GameState;

  Object.keys(state.jobs)
    .sort()
    .forEach((jobId) => {
      const job = nextState.jobs[jobId];
      if (
        job === undefined ||
        (job.type !== 'chop' && job.type !== 'mine') ||
        (job.state !== 'pending' &&
          job.state !== 'reserved' &&
          job.state !== 'active') ||
        job.targetTileId === null ||
        nextState.designations[job.targetTileId] === job.type
      ) {
        return;
      }

      if (job.reservedBy !== null) {
        nextState = clearColonistDestination(
          nextState,
          runtime,
          job.reservedBy,
        );
      }
      const colonist =
        job.reservedBy === null
          ? undefined
          : nextState.colonists[job.reservedBy];
      const jobTargetIndex = { ...nextState.jobTargetIndex };
      if (
        job.targetEntityId !== null &&
        jobTargetIndex[job.targetEntityId] === job.id
      ) {
        delete jobTargetIndex[job.targetEntityId];
      }

      nextState = {
        ...nextState,
        colonists:
          colonist === undefined
            ? nextState.colonists
            : {
                ...nextState.colonists,
                [colonist.id]: {
                  ...colonist,
                  currentJobId: null,
                },
              },
        jobs: {
          ...nextState.jobs,
          [job.id]: {
            ...job,
            state: 'cancelled',
            reservedBy: null,
            workTileId: null,
          },
        },
        jobTargetIndex,
        reservations: releaseReservations(nextState, job),
      } as GameState;
    });

  return nextState;
}

export function releaseFailedJob(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  jobId: JobId,
): GameState {
  const job = state.jobs[jobId];
  if (
    job === undefined ||
    !isExecutableJob(job) ||
    (job.state !== 'reserved' && job.state !== 'active')
  ) {
    return state as GameState;
  }

  const clearedState =
    job.reservedBy === null
      ? (state as GameState)
      : clearColonistDestination(state, runtime, job.reservedBy);
  const retryCount = job.retryCount + 1;
  const failed = retryCount > MAX_JOB_RETRIES;
  const colonist =
    job.reservedBy === null
      ? undefined
      : clearedState.colonists[job.reservedBy];

  return {
    ...clearedState,
    colonists:
      colonist === undefined
        ? clearedState.colonists
        : {
            ...clearedState.colonists,
            [colonist.id]: {
              ...colonist,
              currentJobId: null,
            },
          },
    jobs: {
      ...clearedState.jobs,
      [job.id]: {
        ...job,
        state: failed ? 'failed' : 'pending',
        reservedBy: null,
        retryCount,
        cooldownUntilTick: state.tick + COOLDOWN_TICKS,
        workTileId: null,
        workTicksCompleted: 0,
      },
    },
    reservations: releaseReservations(clearedState, job),
    items: releaseHaulItem(clearedState, job),
    logs: failed
      ? [
          ...state.logs,
          {
            tick: state.tick,
            type: 'job-failed',
            jobId: job.id,
            message: `Job ${job.id} failed after ${retryCount} attempts.`,
          },
        ].slice(-MAX_LOG_ENTRIES)
      : state.logs,
  } as GameState;
}

export function releaseJobForNeeds(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  jobId: JobId,
): GameState {
  const job = state.jobs[jobId];
  if (
    job === undefined ||
    !isExecutableJob(job) ||
    (job.state !== 'reserved' && job.state !== 'active')
  ) {
    return state as GameState;
  }
  const clearedState =
    job.reservedBy === null
      ? (state as GameState)
      : clearColonistDestination(state, runtime, job.reservedBy);
  const colonist =
    job.reservedBy === null
      ? undefined
      : clearedState.colonists[job.reservedBy];

  return {
    ...clearedState,
    jobs: {
      ...clearedState.jobs,
      [job.id]: {
        ...job,
        state: 'pending',
        reservedBy: null,
        cooldownUntilTick: null,
        workTileId: null,
        workTicksCompleted: 0,
        destinationTileId: null,
      },
    },
    colonists:
      colonist === undefined
        ? clearedState.colonists
        : {
            ...clearedState.colonists,
            [colonist.id]: {
              ...colonist,
              currentJobId: null,
            },
          },
    reservations: releaseReservations(clearedState, job),
    items: releaseHaulItem(clearedState, job),
  } as GameState;
}

function itemForCompletedJob(
  job: DeepReadonly<Job>,
  targetTile: DeepReadonly<Tile>,
): Item {
  const type =
    job.type === 'chop'
      ? 'wood'
      : targetTile.terrain === 'manaVein'
        ? 'manaCrystal'
        : 'stone';
  return {
    id: `item:${type}:${targetTile.id}:${job.id}`,
    type,
    quantity:
      job.type === 'chop'
        ? WOOD_PER_CHOP
        : targetTile.terrain === 'manaVein'
          ? MANA_CRYSTAL_PER_VEIN
          : STONE_PER_MINE,
    position: { x: targetTile.x, y: targetTile.y },
    reservedByJobId: null,
  };
}

function completeFarmJob(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  job: DeepReadonly<Job>,
): GameState {
  const building =
    job.targetEntityId === null
      ? undefined
      : state.buildings[job.targetEntityId];
  const targetTile =
    job.targetTileId === null ? undefined : state.tiles[job.targetTileId];
  if (
    building?.type !== 'farmPlot' ||
    building.farmGrowthStage !== 2 ||
    targetTile === undefined ||
    job.reservedBy === null
  ) {
    return state as GameState;
  }
  const clearedState = clearColonistDestination(
    state,
    runtime,
    job.reservedBy,
  );
  const existingFood = targetTile.itemIds
    .map((itemId) => clearedState.items[itemId])
    .find((candidate) => candidate?.type === 'food');
  const item: Item = existingFood === undefined
    ? {
        id: `item:food:${building.id}:${job.id}`,
        type: 'food',
        quantity: FOOD_PER_HARVEST,
        position: { x: targetTile.x, y: targetTile.y },
        reservedByJobId: null,
      }
    : {
        ...existingFood,
        position: { ...existingFood.position },
        quantity: existingFood.quantity + FOOD_PER_HARVEST,
      };
  const changedTile = cloneTile(clearedState.tiles[targetTile.id]);
  if (existingFood === undefined) {
    changedTile.itemIds.push(item.id);
  }
  const colonist = clearedState.colonists[job.reservedBy];
  const jobTargetIndex = { ...clearedState.jobTargetIndex };
  delete jobTargetIndex[building.id];

  return {
    ...clearedState,
    tiles: {
      ...clearedState.tiles,
      [targetTile.id]: changedTile,
    },
    buildings: {
      ...clearedState.buildings,
      [building.id]: {
        ...building,
        requiredResources: building.requiredResources.map((resource) => ({
          ...resource,
        })),
        farmGrowthStage: 0,
        farmGrowthTicks: 0,
      },
    },
    items: {
      ...clearedState.items,
      [item.id]: item,
    },
    jobs: {
      ...clearedState.jobs,
      [job.id]: {
        ...job,
        state: 'completed',
        reservedBy: null,
        workTileId: null,
        workTicksCompleted: FARM_WORK_TICKS,
      },
    },
    colonists: {
      ...clearedState.colonists,
      [colonist.id]: {
        ...colonist,
        currentJobId: null,
      },
    },
    reservations: releaseReservations(clearedState, job),
    jobTargetIndex,
  } as GameState;
}

function completeHaulJob(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  job: DeepReadonly<Job>,
): GameState {
  if (job.destinationBuildingId != null) {
    return completeBlueprintHaulJob(state, runtime, job);
  }
  const item =
    job.targetEntityId === null ? undefined : state.items[job.targetEntityId];
  const destination =
    job.destinationTileId === null
      ? undefined
      : state.tiles[job.destinationTileId];
  if (
    item === undefined ||
    destination === undefined ||
    job.reservedBy === null
  ) {
    return state as GameState;
  }
  const sourceTileId = itemTileId(item);
  const sourceTile = state.tiles[sourceTileId];
  if (sourceTile === undefined) {
    return state as GameState;
  }
  const clearedState = clearColonistDestination(
    state,
    runtime,
    job.reservedBy,
  );
  const colonist = clearedState.colonists[job.reservedBy];
  const jobTargetIndex = { ...clearedState.jobTargetIndex };
  if (jobTargetIndex[item.id] === job.id) {
    delete jobTargetIndex[item.id];
  }

  return {
    ...clearedState,
    tiles: {
      ...clearedState.tiles,
      [sourceTileId]: {
        ...sourceTile,
        itemIds: sourceTile.itemIds.filter((itemId) => itemId !== item.id),
      },
      [destination.id]: {
        ...destination,
        itemIds: destination.itemIds.includes(item.id)
          ? [...destination.itemIds]
          : [...destination.itemIds, item.id],
      },
    },
    items: {
      ...clearedState.items,
      [item.id]: {
        ...item,
        position: { x: destination.x, y: destination.y },
        reservedByJobId: null,
      },
    },
    jobs: {
      ...clearedState.jobs,
      [job.id]: {
        ...job,
        state: 'completed',
        reservedBy: null,
        workTileId: null,
        workTicksCompleted: 2,
        destinationTileId: destination.id,
      },
    },
    colonists: {
      ...clearedState.colonists,
      [colonist.id]: {
        ...colonist,
        currentJobId: null,
      },
    },
    reservations: releaseReservations(clearedState, job),
    jobTargetIndex,
  } as GameState;
}

function completeBlueprintHaulJob(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  job: DeepReadonly<Job>,
): GameState {
  const item =
    job.targetEntityId === null ? undefined : state.items[job.targetEntityId];
  const building =
    job.destinationBuildingId == null
      ? undefined
      : state.buildings[job.destinationBuildingId];
  if (
    item === undefined ||
    building === undefined ||
    job.reservedBy === null ||
    !blueprintNeedsResource(building, item)
  ) {
    return state as GameState;
  }
  const sourceTileId = itemTileId(item);
  const sourceTile = state.tiles[sourceTileId];
  const transferQuantity = Math.min(
    item.quantity,
    job.haulQuantity || item.quantity,
    blueprintRemainingQuantity(building, item),
  );
  if (sourceTile === undefined || transferQuantity <= 0) {
    return state as GameState;
  }

  const clearedState = clearColonistDestination(
    state,
    runtime,
    job.reservedBy,
  );
  const colonist = clearedState.colonists[job.reservedBy];
  const remainingItemQuantity = item.quantity - transferQuantity;
  const jobTargetIndex = { ...clearedState.jobTargetIndex };
  if (jobTargetIndex[item.id] === job.id) {
    delete jobTargetIndex[item.id];
  }
  const requiredResources = building.requiredResources
    .map((resource) =>
      resource.type === item.type
        ? { ...resource, quantity: resource.quantity - transferQuantity }
        : { ...resource },
    )
    .filter((resource) => resource.quantity > 0);

  return {
    ...clearedState,
    tiles: {
      ...clearedState.tiles,
      [sourceTileId]: {
        ...sourceTile,
        itemIds:
          remainingItemQuantity === 0
            ? sourceTile.itemIds.filter((itemId) => itemId !== item.id)
            : [...sourceTile.itemIds],
      },
    },
    items:
      remainingItemQuantity === 0
        ? Object.fromEntries(
            Object.entries(clearedState.items).filter(([id]) => id !== item.id),
          )
        : {
            ...clearedState.items,
            [item.id]: {
              ...item,
              position: { ...item.position },
              quantity: remainingItemQuantity,
              reservedByJobId: null,
            },
          },
    buildings: {
      ...clearedState.buildings,
      [building.id]: {
        ...building,
        requiredResources,
      },
    },
    jobs: {
      ...clearedState.jobs,
      [job.id]: {
        ...job,
        state: 'completed',
        reservedBy: null,
        workTileId: null,
        workTicksCompleted: 2,
      },
    },
    colonists: {
      ...clearedState.colonists,
      [colonist.id]: { ...colonist, currentJobId: null },
    },
    reservations: releaseReservations(clearedState, job),
    jobTargetIndex,
  } as GameState;
}

function completeBuildJob(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  job: DeepReadonly<Job>,
): GameState {
  const building =
    job.targetEntityId === null ? undefined : state.buildings[job.targetEntityId];
  if (
    building === undefined ||
    !building.isBlueprint ||
    building.requiredResources.length !== 0 ||
    job.reservedBy === null
  ) {
    return state as GameState;
  }
  const walkabilityChangedState =
    building.type === 'wall' ||
    building.type === 'manaFurnace' ||
    building.type === 'manaLamp' ||
    building.type === 'manaMiner'
      ? changeTileWalkability(state, runtime, building.tileId, false)
      : (state as GameState);
  const clearedState = clearColonistDestination(
    walkabilityChangedState,
    runtime,
    job.reservedBy,
  );
  const colonist = clearedState.colonists[job.reservedBy];
  const jobTargetIndex = { ...clearedState.jobTargetIndex };
  if (jobTargetIndex[building.id] === job.id) {
    delete jobTargetIndex[building.id];
  }

  return {
    ...clearedState,
    buildings: {
      ...clearedState.buildings,
      [building.id]: {
        ...building,
        isBlueprint: false,
        hpCurrent: building.hpMax,
        requiredResources: [],
      },
    },
    jobs: {
      ...clearedState.jobs,
      [job.id]: {
        ...job,
        state: 'completed',
        reservedBy: null,
        workTileId: null,
        workTicksCompleted: BUILD_WORK_TICKS,
      },
    },
    colonists: {
      ...clearedState.colonists,
      [colonist.id]: { ...colonist, currentJobId: null },
    },
    reservations: releaseReservations(clearedState, job),
    jobTargetIndex,
  } as GameState;
}

export function releaseCompletedJob(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
  jobId: JobId,
): GameState {
  const job = state.jobs[jobId];
  if (job?.state === 'active' && job.type === 'farm') {
    return completeFarmJob(state, runtime, job);
  }
  if (job?.state === 'active' && job.type === 'haul') {
    return completeHaulJob(state, runtime, job);
  }
  if (job?.state === 'active' && job.type === 'build') {
    return completeBuildJob(state, runtime, job);
  }
  const targetTile =
    job?.targetTileId === null || job?.targetTileId === undefined
      ? undefined
      : state.tiles[job.targetTileId];
  if (
    job === undefined ||
    job.state !== 'active' ||
    job.reservedBy === null ||
    targetTile === undefined ||
    (job.type !== 'chop' && job.type !== 'mine')
  ) {
    return state as GameState;
  }

  const walkabilityChangedState =
    job.type === 'mine'
      ? changeTileWalkability(state, runtime, targetTile.id, true)
      : (state as GameState);
  const clearedState = clearColonistDestination(
    walkabilityChangedState,
    runtime,
    job.reservedBy,
  );
  const item = itemForCompletedJob(job, targetTile);
  const changedTile = cloneTile(clearedState.tiles[targetTile.id]);
  changedTile.terrain = 'grass';
  changedTile.itemIds.push(item.id);
  const designations = { ...clearedState.designations };
  delete designations[targetTile.id];
  const colonist = clearedState.colonists[job.reservedBy];

  return {
    ...clearedState,
    tiles: {
      ...clearedState.tiles,
      [targetTile.id]: changedTile,
    },
    items: {
      ...clearedState.items,
      [item.id]: item,
    },
    jobs: {
      ...clearedState.jobs,
      [job.id]: {
        ...job,
        state: 'completed',
        workTicksCompleted: workTicksForJob(job),
      },
    },
    colonists: {
      ...clearedState.colonists,
      [colonist.id]: {
        ...colonist,
        currentJobId: null,
      },
    },
    reservations: releaseReservations(clearedState, job),
    designations,
  } as GameState;
}

export function processActiveJobsAfterMovement(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
): GameState {
  let nextState = state as GameState;

  Object.keys(state.jobs)
    .sort()
    .forEach((jobId) => {
      const job = nextState.jobs[jobId];
      if (
        job?.state !== 'active' ||
        !isExecutableJob(job) ||
        job.reservedBy === null ||
        job.workTileId === null
      ) {
        return;
      }
      const colonist = nextState.colonists[job.reservedBy];
      const workTile = nextState.tiles[job.workTileId];
      const targetTile =
        job.targetTileId === null
          ? undefined
          : nextState.tiles[job.targetTileId];
      const targetStillValid =
        (job.type === 'chop' && targetTile?.terrain === 'forest') ||
        (job.type === 'mine' &&
          (targetTile?.terrain === 'stone' ||
            targetTile?.terrain === 'manaVein')) ||
        (job.type === 'farm' &&
          job.targetEntityId !== null &&
          nextState.buildings[job.targetEntityId]?.type === 'farmPlot' &&
          nextState.buildings[job.targetEntityId]?.farmGrowthStage === 2) ||
        (job.type === 'build' &&
          job.targetEntityId !== null &&
          nextState.buildings[job.targetEntityId]?.isBlueprint === true &&
          nextState.buildings[job.targetEntityId]?.requiredResources.length ===
            0) ||
        (job.type === 'haul' &&
          job.targetEntityId !== null &&
          nextState.items[job.targetEntityId] !== undefined &&
          (job.destinationBuildingId == null ||
            nextState.buildings[job.destinationBuildingId]?.isBlueprint ===
              true));
      if (colonist === undefined || workTile === undefined || !targetStillValid) {
        nextState = releaseFailedJob(nextState, runtime, job.id);
        return;
      }

      if (job.type === 'haul') {
        const item = nextState.items[job.targetEntityId as string];
        const destination =
          job.destinationBuildingId == null
            ? (job.destinationTileId === null
              ? undefined
              : nextState.tiles[job.destinationTileId])
            : nextState.tiles[
                nextState.buildings[job.destinationBuildingId]?.tileId ?? ''
              ];
        if (item === undefined || destination === undefined) {
          nextState = releaseFailedJob(nextState, runtime, job.id);
          return;
        }
        const target =
          job.workTicksCompleted === 0 ? workTile : destination;
        const atTarget =
          colonist.position.x === target.x &&
          colonist.position.y === target.y;
        if (!atTarget) {
          if (colonist.path === null) {
            nextState = releaseFailedJob(nextState, runtime, job.id);
          }
          return;
        }
        if (job.workTicksCompleted === 0) {
          const routedState = assignColonistDestination(
            nextState,
            runtime,
            colonist.id,
            destination,
          );
          const routedColonist = routedState.colonists[colonist.id];
          if (
            routedColonist.path === null &&
            (routedColonist.position.x !== destination.x ||
              routedColonist.position.y !== destination.y)
          ) {
            nextState = releaseFailedJob(nextState, runtime, job.id);
            return;
          }
          nextState = {
            ...routedState,
            jobs: {
              ...routedState.jobs,
              [job.id]: {
                ...job,
                workTicksCompleted: 1,
              },
            },
          } as GameState;
          return;
        }
        nextState = releaseCompletedJob(nextState, runtime, job.id);
        return;
      }

      const atWorkTile =
        colonist.position.x === workTile.x &&
        colonist.position.y === workTile.y;
      if (!atWorkTile) {
        if (colonist.path === null) {
          nextState = releaseFailedJob(nextState, runtime, job.id);
        }
        return;
      }

      const workTicksCompleted = job.workTicksCompleted + 1;
      if (workTicksCompleted >= workTicksForJob(job)) {
        nextState = releaseCompletedJob(nextState, runtime, job.id);
      } else {
        nextState = {
          ...nextState,
          jobs: {
            ...nextState.jobs,
            [job.id]: {
              ...job,
              workTicksCompleted,
            },
          },
        } as GameState;
      }
    });

  return nextState;
}

export function pruneTerminalJobs(
  state: DeepReadonly<GameState>,
): GameState {
  const terminalJobs = Object.values(state.jobs)
    .filter((job) =>
      job.state === 'completed' || job.state === 'failed' || job.state === 'cancelled',
    )
    .sort((left, right) =>
      right.createdAtTick - left.createdAtTick || right.id.localeCompare(left.id),
    );
  if (terminalJobs.length <= MAX_RETAINED_TERMINAL_JOBS) {
    return state as GameState;
  }

  const jobs = { ...state.jobs } as Record<JobId, Job>;
  terminalJobs.slice(MAX_RETAINED_TERMINAL_JOBS).forEach((job) => {
    delete jobs[job.id];
  });
  return { ...state, jobs } as GameState;
}
