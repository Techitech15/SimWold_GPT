import { movePrimaryColonistTo } from './manualMovementInput';
import { placeBuildingBlueprint } from '../state/simulationActions';
import type { BuildingType, TileId } from '../types';

export type TileInteractionMode =
  | { kind: 'move' }
  | { kind: 'build'; buildingType: BuildableType };

export type BuildableType = Extract<
  BuildingType,
  | 'wall'
  | 'floor'
  | 'door'
  | 'manaFurnace'
  | 'manaConduit'
  | 'manaLamp'
  | 'manaMiner'
>;

let mode: TileInteractionMode = { kind: 'move' };

export function getTileInteractionMode(): TileInteractionMode {
  return mode;
}

export function setTileInteractionMode(nextMode: TileInteractionMode): void {
  mode = nextMode;
}

/** Routes a map click through public state actions; this module never writes the store. */
export function handleTileClick(tileId: TileId, x: number, y: number): void {
  if (mode.kind === 'build') {
    placeBuildingBlueprint(mode.buildingType, tileId);
    return;
  }

  movePrimaryColonistTo(x, y);
}
