import {
  assignColonistDestination,
  changeTileWalkability,
} from '../sim/manualMovement';
import type { ColonistId, TileId } from '../types';
import { applyUiAction } from './gameStore';
import { movementRuntime } from './movementRuntime';

export function moveColonistTo(
  colonistId: ColonistId,
  x: number,
  y: number,
): void {
  applyUiAction((state) =>
    assignColonistDestination(state, movementRuntime, colonistId, { x, y }),
  );
}

export function setTileWalkable(tileId: TileId, walkable: boolean): void {
  applyUiAction((state) =>
    changeTileWalkability(state, movementRuntime, tileId, walkable),
  );
}
