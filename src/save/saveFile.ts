import type { GameState } from '../types';

export const CURRENT_SCHEMA_VERSION = 1;

export interface SaveFile {
  schemaVersion: number;
  savedAtTick: number;
  savedAtRealTime: string;
  state: GameState;
}

export type Migration = (old: unknown) => unknown;

export const migrations: Record<number, Migration> = {};

export function createSaveFile(
  state: GameState,
  savedAt: Date = new Date(),
): SaveFile {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    savedAtTick: state.tick,
    savedAtRealTime: savedAt.toISOString(),
    state,
  };
}

function getSchemaVersion(value: unknown): number {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('schemaVersion' in value) ||
    typeof value.schemaVersion !== 'number' ||
    !Number.isInteger(value.schemaVersion)
  ) {
    throw new Error('Save data has an invalid schemaVersion.');
  }

  return value.schemaVersion;
}

function assertCurrentSaveFile(value: unknown): asserts value is SaveFile {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Save data is not an object.');
  }

  if (
    getSchemaVersion(value) !== CURRENT_SCHEMA_VERSION ||
    !('savedAtTick' in value) ||
    typeof value.savedAtTick !== 'number' ||
    !('savedAtRealTime' in value) ||
    typeof value.savedAtRealTime !== 'string' ||
    !('state' in value) ||
    typeof value.state !== 'object' ||
    value.state === null
  ) {
    throw new Error('Save data does not match the current schema.');
  }
}

export function migrateSaveFile(old: unknown): SaveFile {
  let migrated: unknown = old;
  let version = getSchemaVersion(migrated);

  if (version > CURRENT_SCHEMA_VERSION) {
    throw new Error(`Save schema version ${version} is newer than supported.`);
  }

  while (version < CURRENT_SCHEMA_VERSION) {
    const migration = migrations[version];
    if (migration === undefined) {
      throw new Error(`No migration exists for save schema version ${version}.`);
    }

    migrated = migration(migrated);
    const nextVersion = getSchemaVersion(migrated);
    if (nextVersion !== version + 1) {
      throw new Error(
        `Migration for schema version ${version} did not advance by one version.`,
      );
    }
    version = nextVersion;
  }

  assertCurrentSaveFile(migrated);
  return migrated;
}
