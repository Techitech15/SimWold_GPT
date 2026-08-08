import {
  Application,
  Assets,
  Container,
  Rectangle,
  Sprite,
  Texture,
} from 'pixi.js';

import { handleTileClick } from '../input/tileInteraction';
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  TILE_SIZE,
} from '../state/generateTileMap';
import { gameStore } from '../state/gameStore';
import type {
  ColonistId,
  DeepReadonly,
  GameState,
  BuildingId,
  ItemId,
  TerrainType,
  TileId,
} from '../types';
import {
  advanceWalkAnimation,
  colonistWorldPosition,
  directionFromMovement,
  type ColonistDirection,
} from './colonistAnimation';
import {
  COLONIST_DIRECTION_ROWS,
  COLONIST_SCALE_MODE,
  COLONIST_SPRITE_SIZE,
  COLONIST_WALK_TEXTURE_URL,
} from './colonistTextures';
import { TERRAIN_TEXTURE_URLS } from './terrainTextures';
import {
  BED_TEXTURE_URL,
  DOOR_CLOSED_TEXTURE_URL,
  DOOR_OPEN_TEXTURE_URL,
  FARM_TEXTURE_URLS,
  FLOOR_TEXTURE_URL,
  MANA_BUILDING_TEXTURE_URLS,
  ITEM_TEXTURE_URLS,
  STORAGE_MARKER_TEXTURE_URL,
  WALL_BLUEPRINT_TEXTURE_URL,
  WALL_TEXTURE_URL,
} from './worldObjectTextures';

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
const MAP_PIXEL_WIDTH = MAP_WIDTH * TILE_SIZE;
const MAP_PIXEL_HEIGHT = MAP_HEIGHT * TILE_SIZE;

type ReadonlyTiles = DeepReadonly<GameState>['tiles'];
type ReadonlyColonists = DeepReadonly<GameState>['colonists'];
type ReadonlyBuildings = DeepReadonly<GameState>['buildings'];
type ReadonlyItems = DeepReadonly<GameState>['items'];
type ReadonlyZones = DeepReadonly<GameState>['zones'];
type Direction = ColonistDirection;

interface ColonistRenderState {
  sprite: Sprite;
  direction: Direction;
  frame: number;
  elapsedMs: number;
  isMoving: boolean;
  tileX: number;
  tileY: number;
}

async function loadTerrainTextures(): Promise<Record<TerrainType, Texture>> {
  const [grass, forest, stone, manaVein] = await Promise.all([
    Assets.load<Texture>(TERRAIN_TEXTURE_URLS.grass),
    Assets.load<Texture>(TERRAIN_TEXTURE_URLS.forest),
    Assets.load<Texture>(TERRAIN_TEXTURE_URLS.stone),
    Assets.load<Texture>(TERRAIN_TEXTURE_URLS.manaVein),
  ]);

  grass.source.scaleMode = 'nearest';
  forest.source.scaleMode = 'nearest';
  stone.source.scaleMode = 'nearest';
  manaVein.source.scaleMode = 'nearest';

  return { grass, forest, stone, manaVein };
}

async function loadColonistTextures(): Promise<
  Record<Direction, Texture[]>
> {
  const baseTexture = await Assets.load<Texture>(COLONIST_WALK_TEXTURE_URL);
  baseTexture.source.scaleMode = COLONIST_SCALE_MODE;

  return Object.fromEntries(
    Object.entries(COLONIST_DIRECTION_ROWS).map(([direction, row]) => [
      direction,
      Array.from(
        { length: 4 },
        (_, frame) =>
          new Texture({
            source: baseTexture.source,
            frame: new Rectangle(
              frame * COLONIST_SPRITE_SIZE,
              row * COLONIST_SPRITE_SIZE,
              COLONIST_SPRITE_SIZE,
              COLONIST_SPRITE_SIZE,
            ),
          }),
      ),
    ]),
  ) as Record<Direction, Texture[]>;
}

interface WorldObjectTextures {
  bed: Texture;
  farms: readonly Texture[];
  storage: Texture;
  wall: Texture;
  wallBlueprint: Texture;
  floor: Texture;
  doorOpen: Texture;
  doorClosed: Texture;
  manaBuildings: Record<keyof typeof MANA_BUILDING_TEXTURE_URLS, Texture>;
  items: Record<keyof typeof ITEM_TEXTURE_URLS, Texture>;
}

async function loadWorldObjectTextures(): Promise<WorldObjectTextures> {
  const [
    bed,
    farm0,
    farm1,
    farm2,
    storage,
    wall,
    wallBlueprint,
    floor,
    doorOpen,
    doorClosed,
    food,
    stone,
    wood,
    manaCrystal,
    manaFurnace,
    manaConduit,
    manaLamp,
    manaMiner,
  ] =
    await Promise.all([
      Assets.load<Texture>(BED_TEXTURE_URL),
      ...FARM_TEXTURE_URLS.map((url) => Assets.load<Texture>(url)),
      Assets.load<Texture>(STORAGE_MARKER_TEXTURE_URL),
      Assets.load<Texture>(WALL_TEXTURE_URL),
      Assets.load<Texture>(WALL_BLUEPRINT_TEXTURE_URL),
      Assets.load<Texture>(FLOOR_TEXTURE_URL),
      Assets.load<Texture>(DOOR_OPEN_TEXTURE_URL),
      Assets.load<Texture>(DOOR_CLOSED_TEXTURE_URL),
      Assets.load<Texture>(ITEM_TEXTURE_URLS.food),
      Assets.load<Texture>(ITEM_TEXTURE_URLS.stone),
      Assets.load<Texture>(ITEM_TEXTURE_URLS.wood),
      Assets.load<Texture>(ITEM_TEXTURE_URLS.manaCrystal),
      Assets.load<Texture>(MANA_BUILDING_TEXTURE_URLS.manaFurnace),
      Assets.load<Texture>(MANA_BUILDING_TEXTURE_URLS.manaConduit),
      Assets.load<Texture>(MANA_BUILDING_TEXTURE_URLS.manaLamp),
      Assets.load<Texture>(MANA_BUILDING_TEXTURE_URLS.manaMiner),
    ]);
  [
    bed,
    farm0,
    farm1,
    farm2,
    storage,
    wall,
    wallBlueprint,
    floor,
    doorOpen,
    doorClosed,
    food,
    stone,
    wood,
    manaCrystal,
    manaFurnace,
    manaConduit,
    manaLamp,
    manaMiner,
  ].forEach((texture) => {
    texture.source.scaleMode = 'nearest';
  });
  return {
    bed,
    farms: [farm0, farm1, farm2],
    storage,
    wall,
    wallBlueprint,
    floor,
    doorOpen,
    doorClosed,
    manaBuildings: { manaFurnace, manaConduit, manaLamp, manaMiner },
    items: { food, stone, wood, manaCrystal },
  };
}

export async function mountPixiCanvas(
  container: HTMLElement,
): Promise<() => void> {
  const application = new Application();
  await application.init({
    backgroundColor: 0x171b21,
    antialias: false,
    resizeTo: container,
  });

  const [textures, colonistTextures, worldObjectTextures] = await Promise.all([
    loadTerrainTextures(),
    loadColonistTextures(),
    loadWorldObjectTextures(),
  ]);
  const mapContainer = new Container();
  const tileContainer = new Container();
  const zoneContainer = new Container();
  const buildingContainer = new Container();
  const itemContainer = new Container();
  const colonistContainer = new Container();
  const tileSprites = new Map<TileId, Sprite>();
  const zoneSprites = new Map<string, Sprite>();
  const buildingSprites = new Map<BuildingId, Sprite>();
  const itemSprites = new Map<ItemId, Sprite>();
  const colonistSprites = new Map<ColonistId, ColonistRenderState>();
  mapContainer.addChild(tileContainer);
  mapContainer.addChild(zoneContainer);
  mapContainer.addChild(buildingContainer);
  mapContainer.addChild(itemContainer);
  mapContainer.addChild(colonistContainer);
  application.stage.addChild(mapContainer);
  container.appendChild(application.canvas);

  const syncTiles = (tiles: ReadonlyTiles): void => {
    const currentTileIds = new Set<TileId>();

    Object.values(tiles).forEach((tile) => {
      currentTileIds.add(tile.id);
      const existingSprite = tileSprites.get(tile.id);

      if (existingSprite === undefined) {
        const sprite = new Sprite(textures[tile.terrain]);
        sprite.position.set(tile.x * TILE_SIZE, tile.y * TILE_SIZE);
        sprite.width = TILE_SIZE;
        sprite.height = TILE_SIZE;
        tileSprites.set(tile.id, sprite);
        tileContainer.addChild(sprite);
        return;
      }

      existingSprite.texture = textures[tile.terrain];
      existingSprite.position.set(tile.x * TILE_SIZE, tile.y * TILE_SIZE);
    });

    tileSprites.forEach((sprite, tileId) => {
      if (!currentTileIds.has(tileId)) {
        tileContainer.removeChild(sprite);
        sprite.destroy();
        tileSprites.delete(tileId);
      }
    });
  };

  const syncZones = (zones: ReadonlyZones): void => {
    const currentKeys = new Set<string>();
    Object.values(zones).forEach((zone) => {
      zone.tileIds.forEach((tileId) => {
        const tile = gameStore.getState().tiles[tileId];
        if (tile === undefined) {
          return;
        }
        const key = `${zone.id}:${tileId}`;
        currentKeys.add(key);
        let sprite = zoneSprites.get(key);
        if (sprite === undefined) {
          sprite = new Sprite(worldObjectTextures.storage);
          sprite.width = TILE_SIZE;
          sprite.height = TILE_SIZE;
          zoneSprites.set(key, sprite);
          zoneContainer.addChild(sprite);
        }
        sprite.position.set(tile.x * TILE_SIZE, tile.y * TILE_SIZE);
      });
    });
    zoneSprites.forEach((sprite, key) => {
      if (!currentKeys.has(key)) {
        zoneContainer.removeChild(sprite);
        sprite.destroy();
        zoneSprites.delete(key);
      }
    });
  };

  const syncBuildings = (
    buildings: ReadonlyBuildings,
    colonists: ReadonlyColonists,
  ): void => {
    const currentIds = new Set<BuildingId>();
    Object.values(buildings).forEach((building) => {
      const tile = gameStore.getState().tiles[building.tileId];
      if (tile === undefined) {
        return;
      }
      currentIds.add(building.id);
      const isDoorOpen =
        !building.isBlueprint &&
        building.type === 'door' &&
        Object.values(colonists).some(
          (colonist) =>
            colonist.position.x === tile.x && colonist.position.y === tile.y,
        );
      const texture = building.isBlueprint && building.type === 'wall'
        ? worldObjectTextures.wallBlueprint
        : building.type === 'wall'
          ? worldObjectTextures.wall
          : building.type === 'floor'
            ? worldObjectTextures.floor
            : building.type === 'door'
              ? isDoorOpen ? worldObjectTextures.doorOpen : worldObjectTextures.doorClosed
              : building.type === 'bed'
                ? worldObjectTextures.bed
                : building.type === 'farmPlot'
                  ? worldObjectTextures.farms[building.farmGrowthStage ?? 0]
                  : building.type === 'manaFurnace' ||
                      building.type === 'manaConduit' ||
                      building.type === 'manaLamp' ||
                      building.type === 'manaMiner'
                    ? worldObjectTextures.manaBuildings[building.type]
                  : undefined;
      if (texture === undefined) {
        return;
      }
      let sprite = buildingSprites.get(building.id);
      if (sprite === undefined) {
        sprite = new Sprite(texture);
        sprite.width = TILE_SIZE;
        sprite.height = TILE_SIZE;
        buildingSprites.set(building.id, sprite);
        buildingContainer.addChild(sprite);
      }
      sprite.texture = texture;
      sprite.alpha = building.isBlueprint
        ? 0.5
        : building.manaConsumption > 0 && !building.isManaPowered
          ? 0.35
          : 1;
      sprite.position.set(tile.x * TILE_SIZE, tile.y * TILE_SIZE);
    });
    buildingSprites.forEach((sprite, buildingId) => {
      if (!currentIds.has(buildingId)) {
        buildingContainer.removeChild(sprite);
        sprite.destroy();
        buildingSprites.delete(buildingId);
      }
    });
  };

  const syncItems = (items: ReadonlyItems): void => {
    const currentIds = new Set<ItemId>();
    Object.values(items).forEach((item) => {
      currentIds.add(item.id);
      let sprite = itemSprites.get(item.id);
      const texture = worldObjectTextures.items[item.type];
      if (sprite === undefined) {
        sprite = new Sprite(texture);
        sprite.width = TILE_SIZE;
        sprite.height = TILE_SIZE;
        itemSprites.set(item.id, sprite);
        itemContainer.addChild(sprite);
      }
      sprite.texture = texture;
      sprite.position.set(
        item.position.x * TILE_SIZE,
        item.position.y * TILE_SIZE,
      );
    });
    itemSprites.forEach((sprite, itemId) => {
      if (!currentIds.has(itemId)) {
        itemContainer.removeChild(sprite);
        sprite.destroy();
        itemSprites.delete(itemId);
      }
    });
  };

  const syncColonists = (colonists: ReadonlyColonists): void => {
    const currentColonistIds = new Set<ColonistId>();

    Object.values(colonists).forEach((colonist) => {
      currentColonistIds.add(colonist.id);
      const existing = colonistSprites.get(colonist.id);
      if (existing === undefined) {
        const direction: Direction = 'down';
        const sprite = new Sprite(colonistTextures[direction][0]);
        const position = colonistWorldPosition(
          colonist.position.x,
          colonist.position.y,
          TILE_SIZE,
        );
        sprite.position.set(position.x, position.y);
        sprite.width = COLONIST_SPRITE_SIZE;
        sprite.height = COLONIST_SPRITE_SIZE;
        colonistContainer.addChild(sprite);
        colonistSprites.set(colonist.id, {
          sprite,
          direction,
          frame: 0,
          elapsedMs: 0,
          isMoving: (colonist.path?.length ?? 0) > 0,
          tileX: colonist.position.x,
          tileY: colonist.position.y,
        });
        return;
      }

      existing.direction = directionFromMovement(
        existing.tileX,
        existing.tileY,
        colonist.position.x,
        colonist.position.y,
        existing.direction,
      );
      existing.tileX = colonist.position.x;
      existing.tileY = colonist.position.y;
      existing.isMoving = (colonist.path?.length ?? 0) > 0;
      if (existing.isMoving && colonist.path?.[0] !== undefined) {
        existing.direction = directionFromMovement(
          colonist.position.x,
          colonist.position.y,
          colonist.path[0].x,
          colonist.path[0].y,
          existing.direction,
        );
      }
      const stoppedFrame = advanceWalkAnimation(
        existing,
        0,
        existing.isMoving,
      );
      existing.frame = stoppedFrame.frame;
      existing.elapsedMs = stoppedFrame.elapsedMs;
      existing.sprite.texture =
        colonistTextures[existing.direction][existing.frame];
      const position = colonistWorldPosition(
        colonist.position.x,
        colonist.position.y,
        TILE_SIZE,
      );
      existing.sprite.position.set(position.x, position.y);
    });

    colonistSprites.forEach((renderState, colonistId) => {
      if (!currentColonistIds.has(colonistId)) {
        colonistContainer.removeChild(renderState.sprite);
        renderState.sprite.destroy();
        colonistSprites.delete(colonistId);
      }
    });
  };

  syncTiles(gameStore.getState().tiles);
  syncZones(gameStore.getState().zones);
  syncBuildings(gameStore.getState().buildings, gameStore.getState().colonists);
  syncItems(gameStore.getState().items);
  syncColonists(gameStore.getState().colonists);
  const unsubscribe = gameStore.subscribe((state, previousState) => {
    if (state.tiles !== previousState.tiles) {
      syncTiles(state.tiles);
    }
    if (state.zones !== previousState.zones || state.tiles !== previousState.tiles) {
      syncZones(state.zones);
    }
    if (
      state.buildings !== previousState.buildings ||
      state.tiles !== previousState.tiles
    ) {
      syncBuildings(state.buildings, state.colonists);
    }
    if (state.colonists !== previousState.colonists) {
      syncBuildings(state.buildings, state.colonists);
    }
    if (state.items !== previousState.items) {
      syncItems(state.items);
    }
    if (state.colonists !== previousState.colonists) {
      syncColonists(state.colonists);
    }
  });

  const animateColonists = (ticker: { deltaMS: number }): void => {
    colonistSprites.forEach((renderState) => {
      const nextFrame = advanceWalkAnimation(
        renderState,
        ticker.deltaMS,
        renderState.isMoving,
      );
      if (
        nextFrame.frame === renderState.frame &&
        nextFrame.elapsedMs === renderState.elapsedMs
      ) {
        return;
      }
      renderState.frame = nextFrame.frame;
      renderState.elapsedMs = nextFrame.elapsedMs;
      renderState.sprite.texture =
        colonistTextures[renderState.direction][renderState.frame];
    });
  };
  application.ticker.add(animateColonists);

  const initialZoom = Math.min(
    1,
    Math.max(
      MIN_ZOOM,
      Math.min(
        Math.max(application.renderer.screen.width - TILE_SIZE, TILE_SIZE) /
          MAP_PIXEL_WIDTH,
        Math.max(application.renderer.screen.height - TILE_SIZE, TILE_SIZE) /
          MAP_PIXEL_HEIGHT,
      ),
    ),
  );
  mapContainer.scale.set(initialZoom);
  mapContainer.position.set(
    (application.renderer.screen.width - MAP_PIXEL_WIDTH * initialZoom) / 2,
    (application.renderer.screen.height - MAP_PIXEL_HEIGHT * initialZoom) / 2,
  );

  const canvas = application.canvas;
  canvas.style.cursor = 'grab';
  canvas.style.touchAction = 'none';

  let draggingPointerId: number | null = null;
  let previousPointerX = 0;
  let previousPointerY = 0;
  let pointerDownX = 0;
  let pointerDownY = 0;

  const handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) {
      return;
    }
    draggingPointerId = event.pointerId;
    previousPointerX = event.clientX;
    previousPointerY = event.clientY;
    pointerDownX = event.clientX;
    pointerDownY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = 'grabbing';
  };

  const handlePointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== draggingPointerId) {
      return;
    }
    mapContainer.position.x += event.clientX - previousPointerX;
    mapContainer.position.y += event.clientY - previousPointerY;
    previousPointerX = event.clientX;
    previousPointerY = event.clientY;
  };

  const stopDragging = (event: PointerEvent): void => {
    if (event.pointerId !== draggingPointerId) {
      return;
    }
    const wasClick =
      Math.hypot(
        event.clientX - pointerDownX,
        event.clientY - pointerDownY,
      ) < 4;
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    draggingPointerId = null;
    canvas.style.cursor = 'grab';

    if (wasClick && event.type === 'pointerup') {
      const bounds = canvas.getBoundingClientRect();
      const pointerX = event.clientX - bounds.left;
      const pointerY = event.clientY - bounds.top;
      const tileX = Math.floor(
        (pointerX - mapContainer.position.x) /
          mapContainer.scale.x /
          TILE_SIZE,
      );
      const tileY = Math.floor(
        (pointerY - mapContainer.position.y) /
          mapContainer.scale.y /
          TILE_SIZE,
      );
      if (
        tileX >= 0 &&
        tileX < MAP_WIDTH &&
        tileY >= 0 &&
        tileY < MAP_HEIGHT
      ) {
        handleTileClick(`${tileX},${tileY}`, tileX, tileY);
      }
    }
  };

  const handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const bounds = canvas.getBoundingClientRect();
    const pointerX = event.clientX - bounds.left;
    const pointerY = event.clientY - bounds.top;
    const previousZoom = mapContainer.scale.x;
    const nextZoom = Math.min(
      MAX_ZOOM,
      Math.max(MIN_ZOOM, previousZoom * Math.exp(-event.deltaY * 0.001)),
    );
    const worldX = (pointerX - mapContainer.position.x) / previousZoom;
    const worldY = (pointerY - mapContainer.position.y) / previousZoom;

    mapContainer.scale.set(nextZoom);
    mapContainer.position.set(
      pointerX - worldX * nextZoom,
      pointerY - worldY * nextZoom,
    );
  };

  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerup', stopDragging);
  canvas.addEventListener('pointercancel', stopDragging);
  canvas.addEventListener('wheel', handleWheel, { passive: false });

  return () => {
    unsubscribe();
    application.ticker.remove(animateColonists);
    canvas.removeEventListener('pointerdown', handlePointerDown);
    canvas.removeEventListener('pointermove', handlePointerMove);
    canvas.removeEventListener('pointerup', stopDragging);
    canvas.removeEventListener('pointercancel', stopDragging);
    canvas.removeEventListener('wheel', handleWheel);
    application.destroy(true);
  };
}
