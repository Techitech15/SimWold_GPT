import type { DeepReadonly, GameState } from '../types';
import {
  processMovementTick,
  type MovementRuntime,
} from './manualMovement';
import {
  activateReservedJobs,
  generateBuildingJobs,
  generateDesignatedJobs,
  generateSurvivalJobs,
  processActiveJobsAfterMovement,
  pruneTerminalJobs,
  releaseCancelledJobs,
  reserveJobsForIdleColonists,
} from './jobs';
import {
  advanceNeedsAndFarmGrowth,
  beginNeededBehaviors,
  processNeedBehaviorsAfterMovement,
} from './survival';
import { processManaInfrastructureTick } from './manaInfrastructure';

export function processGameTick(
  state: DeepReadonly<GameState>,
  runtime: MovementRuntime,
): GameState {
  const manaState = processManaInfrastructureTick(state, runtime);
  const advancedState = advanceNeedsAndFarmGrowth(manaState);
  const designatedState = generateDesignatedJobs(advancedState);
  const generatedState = generateSurvivalJobs(designatedState);
  const buildingGeneratedState = generateBuildingJobs(generatedState);
  const cancellationReleasedState = releaseCancelledJobs(
    buildingGeneratedState,
    runtime,
  );
  const behaviorState = beginNeededBehaviors(
    cancellationReleasedState,
    runtime,
  );
  const activatedState = activateReservedJobs(behaviorState);
  const movedState = processMovementTick(activatedState, runtime);
  const needsProcessedState = processNeedBehaviorsAfterMovement(
    movedState,
    runtime,
  );
  const executedState = processActiveJobsAfterMovement(
    needsProcessedState,
    runtime,
  );
  return pruneTerminalJobs(reserveJobsForIdleColonists(executedState, runtime));
}
