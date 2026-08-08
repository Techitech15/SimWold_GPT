export const CHOP_WORK_TICKS = 10;
export const MINE_WORK_TICKS = 15;

export const WOOD_PER_CHOP = 5;
export const STONE_PER_MINE = 4;

export const DEFAULT_CHOP_PRIORITY = 2;
export const DEFAULT_MINE_PRIORITY = 2;
export const DEFAULT_FARM_PRIORITY = 1;
export const DEFAULT_BUILD_PRIORITY = 2;
export const DEFAULT_HAUL_PRIORITY = 2;

export const BUILD_WORK_TICKS = 10;

export const BLUEPRINT_RESOURCE_REQUIREMENTS = {
  wall: [{ type: 'stone', quantity: 4 }],
  floor: [{ type: 'wood', quantity: 2 }],
  door: [{ type: 'wood', quantity: 3 }],
} as const;

export const COOLDOWN_TICKS = 50;
export const MAX_JOB_RETRIES = 3;
export const MAX_LOG_ENTRIES = 200;
export const MAX_RETAINED_TERMINAL_JOBS = 100;
