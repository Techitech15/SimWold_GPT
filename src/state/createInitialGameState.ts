import type { GameState } from '../types';
import { createEmptyGameState } from './createEmptyGameState';
import { createInitialColonists } from './createInitialColonists';
import {
  DEFAULT_MAP_SEED,
  generateTileMap,
} from './generateTileMap';
import { addInitialSurvivalScenario } from './createInitialSurvivalScenario';

export function createInitialGameState(
  seed = DEFAULT_MAP_SEED,
): GameState {
  const tiles = generateTileMap(seed);
  const scenarioState = addInitialSurvivalScenario({
    ...createEmptyGameState(),
    speed: 1,
    tiles,
  });

  return {
    ...scenarioState,
    colonists: createInitialColonists(scenarioState.tiles),
  };
}
