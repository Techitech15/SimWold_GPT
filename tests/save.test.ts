import 'fake-indexeddb/auto';

import { afterEach, describe, expect, it } from 'vitest';

import { loadGameState, saveGameState } from '../src/save';
import {
  CURRENT_SCHEMA_VERSION,
  createSaveFile,
  migrateSaveFile,
  migrations,
} from '../src/save/saveFile';
import { createEmptyGameState } from '../src/state/createEmptyGameState';

const databasesToDelete: string[] = [];

function uniqueDatabaseName(): string {
  const databaseName = `simworld-test-${crypto.randomUUID()}`;
  databasesToDelete.push(databaseName);
  return databaseName;
}

function deleteDatabase(databaseName: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(databaseName);
    request.onsuccess = () => resolve();
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to delete test database.'));
    request.onblocked = () =>
      reject(new Error('Test database deletion was blocked.'));
  });
}

function putRawSave(
  databaseName: string,
  slotId: string,
  saveFile: unknown,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const openRequest = indexedDB.open(databaseName, 1);
    openRequest.onupgradeneeded = () => {
      openRequest.result.createObjectStore('saves', { keyPath: 'slotId' });
    };
    openRequest.onerror = () =>
      reject(openRequest.error ?? new Error('Failed to open test database.'));
    openRequest.onsuccess = () => {
      const database = openRequest.result;
      const transaction = database.transaction('saves', 'readwrite');
      transaction.objectStore('saves').put({ slotId, saveFile });
      transaction.oncomplete = () => {
        database.close();
        resolve();
      };
      transaction.onerror = () => {
        database.close();
        reject(transaction.error ?? new Error('Failed to seed test save.'));
      };
    };
  });
}

afterEach(async () => {
  await Promise.all(databasesToDelete.splice(0).map(deleteDatabase));
});

describe('save files', () => {
  it('uses schema version 1 and an ISO8601 string timestamp', () => {
    const state = { ...createEmptyGameState(), tick: 42 };
    const savedAt = new Date('2026-07-26T12:34:56.789Z');
    const saveFile = createSaveFile(state, savedAt);

    expect(CURRENT_SCHEMA_VERSION).toBe(1);
    expect(saveFile).toEqual({
      schemaVersion: 1,
      savedAtTick: 42,
      savedAtRealTime: '2026-07-26T12:34:56.789Z',
      state,
    });
    expect(typeof saveFile.savedAtRealTime).toBe('string');
    expect(new Date(saveFile.savedAtRealTime).toISOString()).toBe(
      saveFile.savedAtRealTime,
    );
    expect(migrations).toEqual({});
  });

  it('rejects an old save when its migration is unavailable', async () => {
    const databaseName = uniqueDatabaseName();
    const oldSave = {
      schemaVersion: 0,
      savedAtTick: 0,
      savedAtRealTime: '2026-07-26T00:00:00.000Z',
      state: createEmptyGameState(),
    };

    expect(() => migrateSaveFile(oldSave)).toThrow(
      'No migration exists for save schema version 0.',
    );
    await putRawSave(databaseName, 'old-save', oldSave);
    await expect(loadGameState('old-save', databaseName)).rejects.toThrow(
      'No migration exists for save schema version 0.',
    );
  });

  it('round-trips GameState through IndexedDB', async () => {
    const databaseName = uniqueDatabaseName();
    const state = { ...createEmptyGameState(), tick: 17, speed: 3 as const };

    await saveGameState(state, 'round-trip', databaseName);
    const restored = await loadGameState('round-trip', databaseName);

    expect(restored).toEqual(state);
  });
});
