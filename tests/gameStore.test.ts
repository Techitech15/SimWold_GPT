import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  applyTick,
  applyUiAction,
  gameStore,
} from '../src/state/gameStore';

describe('GameState store write boundaries', () => {
  it('exposes read access without zustand setState', () => {
    expect(gameStore.getState()).toMatchObject({
      tick: expect.any(Number),
      reservations: expect.any(Object),
    });
    expect('setState' in gameStore).toBe(false);
  });

  it('writes through only the UI action and tick entry points', () => {
    applyUiAction((state) => ({ ...state, speed: 1 }));
    expect(gameStore.getState().speed).toBe(1);

    applyTick((state) => ({ ...state, tick: state.tick + 1 }));
    expect(gameStore.getState().tick).toBe(1);
  });

  it('keeps exactly two internal setState call sites', () => {
    const sourcePath = fileURLToPath(
      new URL('../src/state/gameStore.ts', import.meta.url),
    );
    const source = readFileSync(sourcePath, 'utf8');
    const setStateCalls = source.match(/\bwritableStore\.setState\s*\(/g) ?? [];

    expect(setStateCalls).toHaveLength(2);
    expect(source).toContain('export function applyUiAction');
    expect(source).toContain('export function applyTick');
  });
});
