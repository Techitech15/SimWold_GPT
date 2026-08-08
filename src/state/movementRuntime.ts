import { createMovementRuntime } from '../sim/manualMovement';
import { createManaRuntime } from '../sim/manaNetwork';

export const movementRuntime = createMovementRuntime();

export function resetMovementRuntime(): void {
  Object.keys(movementRuntime.pathIndex).forEach((tileId) => {
    delete movementRuntime.pathIndex[tileId];
  });
  movementRuntime.pendingRepaths = [];
  movementRuntime.initialized = false;
  movementRuntime.mana = createManaRuntime();
}
