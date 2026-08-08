import { loadGameState, saveGameState } from '../save';
import type { GameState } from '../types';
import { applyUiAction } from './gameStore';
import { resetMovementRuntime } from './movementRuntime';
import { setPersistenceStatus } from './persistenceStatus';

function cloneGameState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown save/load error.';
}

export async function saveGame(): Promise<void> {
  setPersistenceStatus({ phase: 'saving', message: 'セーブ中…' });
  const capture: { snapshot?: GameState } = {};
  applyUiAction((state) => {
    capture.snapshot = cloneGameState(state as GameState);
    return state as GameState;
  });

  try {
    if (capture.snapshot === undefined) {
      throw new Error('Failed to capture the current game state.');
    }
    await saveGameState(capture.snapshot);
    setPersistenceStatus({ phase: 'saved', message: 'セーブしました。' });
  } catch (error) {
    setPersistenceStatus({ phase: 'error', message: getErrorMessage(error) });
    throw error;
  }
}

export async function loadGame(): Promise<void> {
  setPersistenceStatus({ phase: 'loading', message: 'ロード中…' });
  try {
    const loadedState = await loadGameState();
    resetMovementRuntime();
    applyUiAction(() => loadedState);
    setPersistenceStatus({ phase: 'loaded', message: 'ロードしました。' });
  } catch (error) {
    setPersistenceStatus({ phase: 'error', message: getErrorMessage(error) });
    throw error;
  }
}
