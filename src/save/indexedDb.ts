import type { GameState } from '../types';
import { createSaveFile, migrateSaveFile, type SaveFile } from './saveFile';

const DEFAULT_DATABASE_NAME = 'simworld-saves';
const DATABASE_VERSION = 1;
const STORE_NAME = 'saves';
const DEFAULT_SLOT_ID = 'default';

interface SaveRecord {
  slotId: string;
  saveFile: SaveFile;
}

function openDatabase(databaseName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, DATABASE_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'slotId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open the save database.'));
  });
}

function waitForTransaction(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Save transaction was aborted.'));
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('Save transaction failed.'));
  });
}

export async function saveGameState(
  state: GameState,
  slotId = DEFAULT_SLOT_ID,
  databaseName = DEFAULT_DATABASE_NAME,
): Promise<SaveFile> {
  const database = await openDatabase(databaseName);
  const saveFile = createSaveFile(state);

  try {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    const record: SaveRecord = { slotId, saveFile };
    transaction.objectStore(STORE_NAME).put(record);
    await waitForTransaction(transaction);
    return saveFile;
  } finally {
    database.close();
  }
}

export async function loadGameState(
  slotId = DEFAULT_SLOT_ID,
  databaseName = DEFAULT_DATABASE_NAME,
): Promise<GameState> {
  const database = await openDatabase(databaseName);

  try {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    const request = transaction
      .objectStore(STORE_NAME)
      .get(slotId) as IDBRequest<SaveRecord | undefined>;
    const record = await new Promise<SaveRecord | undefined>(
      (resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
          reject(request.error ?? new Error('Failed to read the save.'));
      },
    );

    if (record === undefined) {
      throw new Error(`No save exists in slot "${slotId}".`);
    }

    return migrateSaveFile(record.saveFile).state;
  } finally {
    database.close();
  }
}
