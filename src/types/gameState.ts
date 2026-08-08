export type TileId = string;
export type ColonistId = string;
export type BuildingId = string;
export type ItemId = string;
export type JobId = string;
export type ZoneId = string;

export type Vector2 = {
  x: number;
  y: number;
};

export type TerrainType = 'grass' | 'forest' | 'stone' | 'manaVein';

export interface Tile {
  id: TileId;
  x: number;
  y: number;
  terrain: TerrainType;
  walkable: boolean;
  buildingId: BuildingId | null;
  itemIds: ItemId[];
}

export type ResourceType = 'wood' | 'stone' | 'food' | 'manaCrystal';

export interface Item {
  id: ItemId;
  type: ResourceType;
  quantity: number;
  position: Vector2;
  reservedByJobId: JobId | null;
}

export type NeedType = 'hunger' | 'sleep';

export interface ColonistNeeds {
  hunger: number;
  sleep: number;
}

export type NeedBehaviorType = 'eat' | 'sleep';

export type JobType = 'chop' | 'mine' | 'farm' | 'build' | 'haul';

export type JobPriorities = Record<JobType, 0 | 1 | 2 | 3>;

export interface Colonist {
  id: ColonistId;
  name: string;
  position: Vector2;
  path: Vector2[] | null;
  pathTargetTileId: TileId | null;
  needs: ColonistNeeds;
  currentJobId: JobId | null;
  behavior: NeedBehaviorType | null;
  behaviorTargetId: string | null;
  jobPriorities: JobPriorities;
}

export type BuildingType =
  | 'wall'
  | 'floor'
  | 'door'
  | 'bed'
  | 'farmPlot'
  | 'storageZoneMarker'
  | 'manaFurnace'
  | 'manaConduit'
  | 'manaLamp'
  | 'manaMiner';

export interface Building {
  id: BuildingId;
  type: BuildingType;
  tileId: TileId;
  isBlueprint: boolean;
  hpCurrent: number;
  hpMax: number;
  requiredResources: { type: ResourceType; quantity: number }[];
  farmGrowthStage: 0 | 1 | 2 | null;
  farmGrowthTicks: number;
  manaConsumption: number;
  manaOutput: number;
  isManaPowered: boolean;
}

export type DesignationType = 'chop' | 'mine';
export type JobState =
  | 'pending'
  | 'reserved'
  | 'active'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface Job {
  id: JobId;
  type: JobType;
  priority: number;
  targetTileId: TileId | null;
  targetEntityId: string | null;
  state: JobState;
  reservedBy: ColonistId | null;
  createdAtTick: number;
  retryCount: number;
  cooldownUntilTick: number | null;
  workTileId: TileId | null;
  workTicksCompleted: number;
  destinationTileId: TileId | null;
  destinationBuildingId: BuildingId | null;
  haulQuantity: number;
}

export interface Zone {
  id: ZoneId;
  type: 'storage';
  tileIds: TileId[];
}

export interface Reservation {
  entityId: string;
  jobId: JobId | null;
  colonistId: ColonistId;
  behavior: NeedBehaviorType | null;
}

export interface SimulationLogEntry {
  tick: number;
  type: 'job-failed';
  jobId: JobId;
  message: string;
}

export interface GameState {
  tick: number;
  speed: 0 | 1 | 3;
  tiles: Record<TileId, Tile>;
  colonists: Record<ColonistId, Colonist>;
  buildings: Record<BuildingId, Building>;
  items: Record<ItemId, Item>;
  jobs: Record<JobId, Job>;
  jobTargetIndex: Record<string, JobId>;
  zones: Record<ZoneId, Zone>;
  reservations: Record<string, Reservation>;
  designations: Record<TileId, DesignationType>;
  logs: SimulationLogEntry[];
}
