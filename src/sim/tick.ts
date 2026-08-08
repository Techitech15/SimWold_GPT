import type { DeepReadonly, GameState } from '../types';

export type TickProcessor = (state: DeepReadonly<GameState>) => GameState;
