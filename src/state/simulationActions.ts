import { processGameTick } from '../sim/gameTick';
import type { ColonistId, JobType, TileId } from '../types';
import {
  placeBuildingBlueprint as placeBuildingBlueprintState,
  type BlueprintBuildingType,
} from './buildingActions';
import {
  designateChop as designateChopState,
  designateMine as designateMineState,
} from './designationActions';
import { applyTick, applyUiAction } from './gameStore';
import { movementRuntime } from './movementRuntime';
import { getManaNetworkSnapshots } from '../sim/manaNetwork';
import { setJobPriority as setJobPriorityState } from './jobPriorityActions';

export function advanceTicks(count: number): void {
  const tickCount = Math.max(0, Math.floor(count));
  for (let index = 0; index < tickCount; index += 1) {
    applyTick((state) => processGameTick(state, movementRuntime));
  }
}

export function designateChop(tileId: TileId): void {
  applyUiAction((state) => designateChopState(state, tileId));
}

export function designateMine(tileId: TileId): void {
  applyUiAction((state) => designateMineState(state, tileId));
}

export function setJobPriority(
  colonistId: ColonistId,
  jobType: JobType,
  priority: number,
): void {
  applyUiAction((state) =>
    setJobPriorityState(state, colonistId, jobType, priority),
  );
}

export function placeBuildingBlueprint(
  type: BlueprintBuildingType,
  tileId: TileId,
): void {
  applyUiAction((state) => placeBuildingBlueprintState(state, type, tileId));
}

export function getManaNetworks(): Array<{
  id: string;
  supply: number;
  demand: number;
  buildingIds: string[];
  disabledBuildingIds: string[];
}> {
  return getManaNetworkSnapshots(movementRuntime.mana);
}
