import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createInitialGameState } from '../src/state/createInitialGameState';
import { applyUiAction, gameStore } from '../src/state/gameStore';
import {
  movementRuntime,
  resetMovementRuntime,
} from '../src/state/movementRuntime';
import { loadGame, saveGame } from '../src/state/persistenceActions';
import {
  persistenceStatusStore,
  setPersistenceStatus,
} from '../src/state/persistenceStatus';
import {
  advanceTicks,
  designateChop,
  placeBuildingBlueprint,
} from '../src/state/simulationActions';
import type {
  DeepReadonly,
  GameState,
  Reservation,
  Tile,
} from '../src/types';

const DEFAULT_DATABASE_NAME = 'simworld-saves';
const DEFAULT_SLOT_ID = 'default';
const STORE_NAME = 'saves';

interface RuntimeSnapshot {
  pathIndex: Record<string, string[]>;
  pendingRepaths: string[];
  initialized: boolean;
}

function cloneState(state: DeepReadonly<GameState>): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

function replaceStoreState(state: DeepReadonly<GameState>): void {
  applyUiAction(() => state as GameState);
}

function snapshotRuntime(): RuntimeSnapshot {
  return {
    pathIndex: Object.fromEntries(
      Object.entries(movementRuntime.pathIndex).map(([tileId, colonistIds]) => [
        tileId,
        [...colonistIds],
      ]),
    ),
    pendingRepaths: [...movementRuntime.pendingRepaths],
    initialized: movementRuntime.initialized,
  };
}

function restoreRuntime(snapshot: RuntimeSnapshot): void {
  resetMovementRuntime();
  Object.entries(snapshot.pathIndex).forEach(([tileId, colonistIds]) => {
    movementRuntime.pathIndex[tileId] = [...colonistIds];
  });
  movementRuntime.pendingRepaths = [...snapshot.pendingRepaths];
  movementRuntime.initialized = snapshot.initialized;
}

async function withRestoredGame(
  testBody: () => Promise<void>,
): Promise<void> {
  const originalState = gameStore.getState();
  const originalRuntime = snapshotRuntime();
  const originalStatus = persistenceStatusStore.getSnapshot();
  try {
    resetMovementRuntime();
    await testBody();
  } finally {
    replaceStoreState(originalState);
    restoreRuntime(originalRuntime);
    setPersistenceStatus(originalStatus);
  }
}

function deleteDefaultDatabase(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DEFAULT_DATABASE_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to delete the default database.'));
    request.onblocked = () =>
      reject(new Error('Default database deletion was blocked.'));
  });
}

function putRawDefaultSave(saveFile: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DEFAULT_DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: 'slotId' });
      }
    };
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open the default database.'));
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put({
        slotId: DEFAULT_SLOT_ID,
        saveFile,
      });
      transaction.oncomplete = () => {
        database.close();
        resolve();
      };
      transaction.onerror = () => {
        database.close();
        reject(transaction.error ?? new Error('Failed to seed the default save.'));
      };
    };
  });
}

function findEmptyWalkableTile(state: DeepReadonly<GameState>): DeepReadonly<Tile> {
  const tile = Object.values(state.tiles).find(
    (candidate) =>
      candidate.walkable &&
      candidate.buildingId === null &&
      candidate.itemIds.length === 0,
  );
  if (tile === undefined) {
    throw new Error('No empty walkable tile exists in the test scenario.');
  }
  return tile;
}

function orphanReservations(state: DeepReadonly<GameState>): Reservation[] {
  return Object.values(state.reservations).filter((reservation) => {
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
  }) as Reservation[];
}

beforeEach(async () => {
  await deleteDefaultDatabase();
});

afterEach(async () => {
  await deleteDefaultDatabase();
});

describe.sequential('Week 7 public save/load integration', () => {
  it('round-trips every required GameState collection through the default slot', async () => {
    await withRestoredGame(async () => {
      replaceStoreState(createInitialGameState(20260731));
      const forestTile = Object.values(gameStore.getState().tiles).find(
        (tile) => tile.terrain === 'forest' && tile.buildingId === null,
      );
      expect(forestTile).toBeDefined();
      if (forestTile === undefined) {
        throw new Error('No forest tile exists in the test scenario.');
      }
      designateChop(forestTile.id);
      placeBuildingBlueprint(
        'floor',
        findEmptyWalkableTile(gameStore.getState()).id,
      );
      advanceTicks(1);

      const savedState = cloneState(gameStore.getState());
      await saveGame();
      applyUiAction((state) => ({
        ...state,
        tick: state.tick + 999,
        colonists: {},
        buildings: {},
        items: {},
        jobs: {},
        jobTargetIndex: {},
        reservations: {},
        designations: {},
      } as GameState));

      await loadGame();
      const loadedState = gameStore.getState();
      expect(loadedState.tick).toBe(savedState.tick);
      expect(loadedState.colonists).toEqual(savedState.colonists);
      expect(loadedState.buildings).toEqual(savedState.buildings);
      expect(loadedState.items).toEqual(savedState.items);
      expect(loadedState.jobs).toEqual(savedState.jobs);
      expect(loadedState.reservations).toEqual(savedState.reservations);
      expect(loadedState.designations).toEqual(savedState.designations);
    });
  });

  it('rebuilds PathIndex from the loaded paths on the first tick', async () => {
    await withRestoredGame(async () => {
      const initialState = createInitialGameState(20260731);
      const colonistId = Object.keys(initialState.colonists)[0];
      const pathTiles = Object.values(initialState.tiles)
        .filter((tile) => tile.walkable && tile.buildingId === null)
        .slice(0, 2);
      expect(pathTiles).toHaveLength(2);
      const path = pathTiles.map(({ x, y }) => ({ x, y }));
      replaceStoreState({
        ...initialState,
        colonists: {
          ...initialState.colonists,
          [colonistId]: {
            ...initialState.colonists[colonistId],
            path,
            pathTargetTileId: pathTiles[1].id,
          },
        },
      });
      await saveGame();

      advanceTicks(1);
      expect(movementRuntime.initialized).toBe(true);
      await loadGame();

      expect(movementRuntime.initialized).toBe(false);
      expect(movementRuntime.pathIndex).toEqual({});
      const loadedTick = gameStore.getState().tick;
      expect(gameStore.getState().colonists[colonistId].path).toEqual(path);

      advanceTicks(1);

      expect(gameStore.getState().tick).toBe(loadedTick + 1);
      expect(movementRuntime.initialized).toBe(true);
      expect(movementRuntime.pathIndex[pathTiles[0].id]).toBeUndefined();
      expect(movementRuntime.pathIndex[pathTiles[1].id]).toContain(colonistId);
      expect(gameStore.getState().colonists[colonistId].path).toEqual([
        path[1],
      ]);
    });
  });

  it('continues 1,000 ticks from a save containing live reservations without creating orphans', async () => {
    await withRestoredGame(async () => {
      replaceStoreState(createInitialGameState(20260731));
      for (
        let tick = 0;
        tick < 2_000 &&
        Object.keys(gameStore.getState().reservations).length === 0;
        tick += 1
      ) {
        advanceTicks(1);
      }
      expect(Object.keys(gameStore.getState().reservations).length).toBeGreaterThan(
        0,
      );

      await saveGame();
      applyUiAction((state) => ({ ...state, reservations: {} } as GameState));
      await loadGame();
      expect(Object.keys(gameStore.getState().reservations).length).toBeGreaterThan(
        0,
      );

      advanceTicks(1_000);

      expect(orphanReservations(gameStore.getState())).toEqual([]);
    });
  }, 30_000);

  it('rejects an unmigratable old default save and publishes the UI error status', async () => {
    await withRestoredGame(async () => {
      const oldSave = {
        schemaVersion: 0,
        savedAtTick: 0,
        savedAtRealTime: '2026-07-31T00:00:00.000Z',
        state: createInitialGameState(20260731),
      };
      await putRawDefaultSave(oldSave);

      await expect(loadGame()).rejects.toThrow(
        'No migration exists for save schema version 0.',
      );
      expect(persistenceStatusStore.getSnapshot()).toEqual({
        phase: 'error',
        message: 'No migration exists for save schema version 0.',
      });
    });
  });
});
