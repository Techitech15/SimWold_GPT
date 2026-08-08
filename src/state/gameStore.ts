import { createStore } from 'zustand/vanilla';

import type { TickProcessor } from '../sim/tick';
import type { DeepReadonly, GameState } from '../types';
import { createInitialGameState } from './createInitialGameState';

export type UiAction = (state: DeepReadonly<GameState>) => GameState;

type ReadonlyGameState = DeepReadonly<GameState>;
type GameStateListener = (
  state: ReadonlyGameState,
  previousState: ReadonlyGameState,
) => void;

const writableStore = createStore<GameState>(() => createInitialGameState());

export const gameStore = {
  getState: (): ReadonlyGameState => writableStore.getState(),
  getInitialState: (): ReadonlyGameState => writableStore.getInitialState(),
  subscribe: (listener: GameStateListener): (() => void) =>
    writableStore.subscribe(listener),
};

export function applyUiAction(action: UiAction): void {
  writableStore.setState(action(writableStore.getState()), true);
}

export function applyTick(processor: TickProcessor): void {
  writableStore.setState(processor(writableStore.getState()), true);
}
