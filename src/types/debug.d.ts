import type {
  ColonistId,
  DeepReadonly,
  GameState,
  BuildingType,
  JobType,
  TileId,
} from './index';

declare global {
  interface Window {
    __SIMWORLD_DEBUG__?: {
      getState: () => DeepReadonly<GameState>;
      moveColonistTo: (colonistId: ColonistId, x: number, y: number) => void;
      advanceTicks: (count: number) => void;
      designateChop: (tileId: TileId) => void;
      designateMine: (tileId: TileId) => void;
      placeBuildingBlueprint: (
        type: Extract<
          BuildingType,
          | 'wall'
          | 'floor'
          | 'door'
          | 'manaFurnace'
          | 'manaConduit'
          | 'manaLamp'
          | 'manaMiner'
        >,
        tileId: TileId,
      ) => void;
      getManaNetworks: () => Array<{
        id: string;
        supply: number;
        demand: number;
        buildingIds: string[];
        disabledBuildingIds: string[];
      }>;
      setJobPriority: (
        colonistId: ColonistId,
        jobType: JobType,
        priority: number,
      ) => void;
      setSpeed: (speed: 0 | 1 | 3) => void;
      saveGame: () => Promise<void>;
      loadGame: () => Promise<void>;
    };
  }
}

export {};
