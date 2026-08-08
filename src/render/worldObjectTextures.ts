import type { ResourceType } from '../types';

export const BED_TEXTURE_URL = '/assets/sprites/buildings/bed.png';
export const FARM_TEXTURE_URLS = [
  '/assets/sprites/buildings/farm-0.png',
  '/assets/sprites/buildings/farm-1.png',
  '/assets/sprites/buildings/farm-2.png',
] as const;
export const STORAGE_MARKER_TEXTURE_URL =
  '/assets/sprites/buildings/storage-marker.png';
export const WALL_TEXTURE_URL = '/assets/sprites/buildings/wall.png';
export const WALL_BLUEPRINT_TEXTURE_URL =
  '/assets/sprites/buildings/wall-blueprint.png';
export const FLOOR_TEXTURE_URL = '/assets/sprites/buildings/floor.png';
export const DOOR_OPEN_TEXTURE_URL =
  '/assets/sprites/buildings/door-open.png';
export const DOOR_CLOSED_TEXTURE_URL =
  '/assets/sprites/buildings/door-closed.png';
export const MANA_BUILDING_TEXTURE_URLS = {
  manaFurnace: '/assets/sprites/buildings/mana-furnace.png',
  manaConduit: '/assets/sprites/buildings/mana-conduit.png',
  manaLamp: '/assets/sprites/buildings/mana-lamp.png',
  manaMiner: '/assets/sprites/buildings/mana-miner.png',
} as const;
export const ITEM_TEXTURE_URLS: Record<ResourceType, string> = {
  food: '/assets/sprites/items/food.png',
  stone: '/assets/sprites/items/stone.png',
  wood: '/assets/sprites/items/wood.png',
  manaCrystal: '/assets/sprites/items/mana-crystal.png',
};
