import { gameStore } from '../state/gameStore';
import { moveColonistTo } from '../state/manualMovementActions';

export function movePrimaryColonistTo(x: number, y: number): void {
  const primaryColonist = Object.values(gameStore.getState().colonists)[0];
  if (primaryColonist !== undefined) {
    moveColonistTo(primaryColonist.id, x, y);
  }
}
