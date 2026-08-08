import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, expectTypeOf, it, vi } from 'vitest';

import { createSaveFile } from '../src/save';
import { processGameTick } from '../src/sim/gameTick';
import {
  generateBuildingJobs,
  generateDesignatedJobs,
  releaseCompletedJob,
} from '../src/sim/jobs';
import {
  MANA_BUILDING_CONSUMPTION,
  MANA_BUILDING_OUTPUT,
  MANA_BUILDING_RESOURCE_REQUIREMENTS,
  MANA_CRYSTAL_PER_VEIN,
  MANA_FURNACE_CRYSTAL_CONSUMPTION_PER_TICK,
  MANA_MINER_INTERVAL_TICKS,
  MANA_VEIN_SPAWN_RATE,
  type ManaBuildingType,
} from '../src/sim/manaConstants';
import { processManaInfrastructureTick } from '../src/sim/manaInfrastructure';
import * as manaNetwork from '../src/sim/manaNetwork';
import { createMovementRuntime } from '../src/sim/manualMovement';
import { placeBuildingBlueprint } from '../src/state/buildingActions';
import { createEmptyGameState } from '../src/state/createEmptyGameState';
import { createInitialGameState } from '../src/state/createInitialGameState';
import { designateMine } from '../src/state/designationActions';
import { generateTileMap } from '../src/state/generateTileMap';
import type {
  Building,
  BuildingId,
  Colonist,
  GameState,
  Item,
  JobType,
  ResourceType,
  TerrainType,
  Tile,
  TileId,
} from '../src/types';

function makeGrid(width = 8, height = 8): GameState {
  const state = createEmptyGameState();
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const id = `${x},${y}`;
      state.tiles[id] = {
        id,
        x,
        y,
        terrain: 'grass',
        walkable: true,
        buildingId: null,
        itemIds: [],
      };
    }
  }
  return state;
}

function makeColonist(id: string, x: number, y: number): Colonist {
  return {
    id,
    name: id,
    position: { x, y },
    path: null,
    pathTargetTileId: null,
    needs: { hunger: 0, sleep: 0 },
    currentJobId: null,
    behavior: null,
    behaviorTargetId: null,
    jobPriorities: { chop: 2, mine: 2, farm: 2, build: 2, haul: 2 },
  };
}

function addManaBuilding(
  state: GameState,
  id: BuildingId,
  type: ManaBuildingType,
  tileId: TileId,
  isBlueprint = false,
): Building {
  const building: Building = {
    id,
    type,
    tileId,
    isBlueprint,
    hpCurrent: isBlueprint ? 1 : 100,
    hpMax: 100,
    requiredResources: isBlueprint
      ? MANA_BUILDING_RESOURCE_REQUIREMENTS[type].map((entry) => ({ ...entry }))
      : [],
    farmGrowthStage: null,
    farmGrowthTicks: 0,
    manaConsumption: MANA_BUILDING_CONSUMPTION[type],
    manaOutput: MANA_BUILDING_OUTPUT[type],
    isManaPowered: false,
  };
  state.buildings[id] = building;
  state.tiles[tileId].buildingId = id;
  if (!isBlueprint && type !== 'manaConduit') {
    state.tiles[tileId].walkable = false;
  }
  return building;
}

function addCrystal(state: GameState, quantity: number, id = 'crystal'): void {
  const item: Item = {
    id,
    type: 'manaCrystal',
    quantity,
    position: { x: 0, y: 0 },
    reservedByJobId: null,
  };
  state.items[id] = item;
  state.tiles['0,0'].itemIds.push(id);
}

function setMineable(
  state: GameState,
  tileId: TileId,
  terrain: Extract<TerrainType, 'stone' | 'manaVein'>,
): void {
  state.tiles[tileId] = {
    ...state.tiles[tileId],
    terrain,
    walkable: false,
    itemIds: [...state.tiles[tileId].itemIds],
  };
}

function addLongTestEquipment(state: GameState): void {
  const equipment: Array<[BuildingId, ManaBuildingType, TileId]> = [
    ['mana:furnace', 'manaFurnace', '10,10'],
    ['mana:conduit:1', 'manaConduit', '11,10'],
    ['mana:conduit:2', 'manaConduit', '12,10'],
    ['mana:conduit:3', 'manaConduit', '13,10'],
    ['mana:conduit:4', 'manaConduit', '14,10'],
    ['mana:lamp:1', 'manaLamp', '15,10'],
    ['mana:lamp:2', 'manaLamp', '13,11'],
    ['mana:miner:a', 'manaMiner', '12,9'],
    ['mana:miner:b', 'manaMiner', '14,9'],
  ];
  equipment.forEach(([id, type, tileId]) => {
    const tile = state.tiles[tileId];
    state.tiles[tileId] = {
      ...tile,
      terrain: 'grass',
      walkable: true,
      buildingId: null,
      itemIds: [],
    };
    addManaBuilding(state, id, type, tileId);
  });
  ['12,8', '11,9', '13,9', '14,8', '15,9'].forEach((tileId, index) => {
    setMineable(state, tileId, index % 2 === 0 ? 'manaVein' : 'stone');
  });
  addCrystal(state, 9_000, 'item:long-test-mana');
}

describe('Phase 2 mana types, mining, and construction', () => {
  it('adds manaVein and manaCrystal while keeping exactly five job types', () => {
    const terrainTypes: TerrainType[] = ['grass', 'forest', 'stone', 'manaVein'];
    const resourceTypes: ResourceType[] = ['wood', 'stone', 'food', 'manaCrystal'];
    const jobTypes: JobType[] = ['chop', 'mine', 'farm', 'build', 'haul'];

    expect(terrainTypes).toContain('manaVein');
    expect(resourceTypes).toContain('manaCrystal');
    expect(jobTypes).toHaveLength(5);
    expectTypeOf<JobType>().not.toEqualTypeOf<'manaMine'>();
  });

  it('spawns unwalkable mana veins at the named rate', () => {
    const tiles = generateTileMap(20260730);
    const veins = Object.values(tiles).filter((tile) => tile.terrain === 'manaVein');

    expect(MANA_VEIN_SPAWN_RATE).toBe(0.03);
    expect(veins.length).toBeGreaterThan(0);
    expect(veins.every((tile) => !tile.walkable)).toBe(true);
  });

  it('mines mana veins through the existing mine job and PathIndex transition', () => {
    let state = makeGrid(5, 5);
    state.colonists['colonist-1'] = makeColonist('colonist-1', 2, 1);
    setMineable(state, '2,2', 'manaVein');
    state = designateMine(state, '2,2');
    expect(state.designations['2,2']).toBe('mine');
    const generated = generateDesignatedJobs(state);
    expect(Object.values(generated.jobs)).toMatchObject([{ type: 'mine' }]);

    const runtime = createMovementRuntime();
    state = generated;
    for (let tick = 0; tick < 25; tick += 1) {
      state = processGameTick(state, runtime);
    }

    expect(state.tiles['2,2']).toMatchObject({ terrain: 'grass', walkable: true });
    expect(Object.values(state.items)).toContainEqual(
      expect.objectContaining({ type: 'manaCrystal', quantity: MANA_CRYSTAL_PER_VEIN }),
    );
  });

  it('places all mana buildings as blueprints for the existing haul/build flow', () => {
    const types: ManaBuildingType[] = [
      'manaFurnace',
      'manaConduit',
      'manaLamp',
      'manaMiner',
    ];
    types.forEach((type, index) => {
      let state = makeGrid();
      const tileId = `${index + 1},1`;
      state = placeBuildingBlueprint(state, type, tileId);
      const blueprint = Object.values(state.buildings)[0];
      expect(blueprint).toMatchObject({
        type,
        isBlueprint: true,
        manaConsumption: MANA_BUILDING_CONSUMPTION[type],
        manaOutput: MANA_BUILDING_OUTPUT[type],
      });
      const firstRequirement = blueprint.requiredResources[0];
      state.items.resource = {
        id: 'resource',
        type: firstRequirement.type,
        quantity: firstRequirement.quantity,
        position: { x: 0, y: 0 },
        reservedByJobId: null,
      };
      state.tiles['0,0'].itemIds.push('resource');
      expect(Object.values(generateBuildingJobs(state).jobs)[0]).toMatchObject({
        type: 'haul',
        destinationBuildingId: blueprint.id,
      });
    });
  });

  it('completes mana blueprints through build jobs with the specified walkability', () => {
    const expectedWalkability: Record<ManaBuildingType, boolean> = {
      manaFurnace: false,
      manaConduit: true,
      manaLamp: false,
      manaMiner: false,
    };
    (Object.keys(expectedWalkability) as ManaBuildingType[]).forEach((type) => {
      const state = makeGrid();
      const building = addManaBuilding(state, `blueprint:${type}`, type, '2,2', true);
      building.requiredResources = [];
      state.colonists.colonist = {
        ...makeColonist('colonist', 2, 2),
        currentJobId: `job:build:${building.id}`,
      };
      const jobId = `job:build:${building.id}`;
      state.jobs[jobId] = {
        id: jobId,
        type: 'build',
        priority: 2,
        targetTileId: building.tileId,
        targetEntityId: building.id,
        state: 'active',
        reservedBy: 'colonist',
        createdAtTick: 0,
        retryCount: 0,
        cooldownUntilTick: null,
        workTileId: building.tileId,
        workTicksCompleted: 10,
        destinationTileId: null,
        destinationBuildingId: null,
        haulQuantity: 0,
      };
      state.jobTargetIndex[building.id] = jobId;
      state.reservations[building.id] = {
        entityId: building.id,
        jobId,
        colonistId: 'colonist',
        behavior: null,
      };

      const completed = releaseCompletedJob(state, createMovementRuntime(), jobId);
      expect(completed.buildings[building.id].isBlueprint).toBe(false);
      expect(completed.tiles['2,2'].walkable).toBe(expectedWalkability[type]);
    });
  });
});

describe('Phase 2 ManaNetwork and ManaGrid', () => {
  it('keeps networks and grids outside GameState and save JSON and round-trips mana data', () => {
    const state = makeGrid();
    addManaBuilding(state, 'furnace', 'manaFurnace', '1,1');
    addManaBuilding(state, 'conduit', 'manaConduit', '2,1');
    addManaBuilding(state, 'lamp', 'manaLamp', '3,1');
    addCrystal(state, 4);
    const restored = JSON.parse(JSON.stringify(state)) as GameState;
    const saveJson = JSON.stringify(createSaveFile(state));

    expect(restored).toEqual(state);
    expect('manaNetwork' in state).toBe(false);
    expect('manaGrid' in state).toBe(false);
    expect(saveJson.toLowerCase()).not.toContain('mananetwork');
    expect(saveJson.toLowerCase()).not.toContain('managrid');
  });

  it('connects cardinal neighbors and conduit chains but not diagonal neighbors', () => {
    const state = makeGrid();
    addManaBuilding(state, 'furnace', 'manaFurnace', '1,1');
    addManaBuilding(state, 'conduit-1', 'manaConduit', '2,1');
    addManaBuilding(state, 'conduit-2', 'manaConduit', '3,1');
    addManaBuilding(state, 'lamp', 'manaLamp', '4,1');
    addManaBuilding(state, 'diagonal-miner', 'manaMiner', '5,2');
    const networks = manaNetwork.buildManaNetworks(state.buildings);

    expect(networks).toHaveLength(2);
    expect(networks[0].buildingIds).toEqual([
      'conduit-1',
      'conduit-2',
      'furnace',
      'lamp',
    ]);
    expect(networks[1].buildingIds).toEqual(['diagonal-miner']);
  });

  it('rebuilds after load and only on mana-building addition, completion, or destruction', () => {
    let state = makeGrid();
    addManaBuilding(state, 'furnace', 'manaFurnace', '1,1');
    state = JSON.parse(JSON.stringify(state)) as GameState;
    const runtime = createMovementRuntime();
    const rebuildSpy = vi.spyOn(manaNetwork, 'buildManaNetworks');

    state = processGameTick(state, runtime);
    state = processGameTick(state, runtime);
    state = processGameTick(state, runtime);
    expect(runtime.mana.rebuildCount).toBe(1);
    expect(rebuildSpy).toHaveBeenCalledTimes(1);

    addManaBuilding(state, 'blueprint', 'manaConduit', '2,1', true);
    state = processGameTick(state, runtime);
    expect(runtime.mana.rebuildCount).toBe(2);

    state = {
      ...state,
      buildings: {
        ...state.buildings,
        blueprint: { ...state.buildings.blueprint, isBlueprint: false },
      },
    };
    state = processGameTick(state, runtime);
    expect(runtime.mana.rebuildCount).toBe(3);

    const buildings = { ...state.buildings };
    delete buildings.blueprint;
    state = { ...state, buildings };
    state = processGameTick(state, runtime);
    expect(runtime.mana.rebuildCount).toBe(4);
    expect(rebuildSpy).toHaveBeenCalledTimes(4);
    rebuildSpy.mockRestore();
  });

  it('consumes furnace fuel, reports supply, and drops output to zero when empty', () => {
    let state = makeGrid();
    addManaBuilding(state, 'furnace', 'manaFurnace', '1,1');
    addManaBuilding(state, 'lamp', 'manaLamp', '2,1');
    addCrystal(state, MANA_FURNACE_CRYSTAL_CONSUMPTION_PER_TICK);
    const runtime = createMovementRuntime();

    state = processGameTick(state, runtime);
    expect(runtime.mana.grids[0]).toMatchObject({ supply: 10, demand: 2 });
    expect(state.buildings.lamp.isManaPowered).toBe(true);
    state = processGameTick(state, runtime);
    expect(runtime.mana.grids[0]).toMatchObject({ supply: 0, demand: 0 });
    expect(state.buildings.lamp.isManaPowered).toBe(false);
    addCrystal(state, MANA_FURNACE_CRYSTAL_CONSUMPTION_PER_TICK, 'crystal-2');
    state = processGameTick(state, runtime);
    expect(runtime.mana.grids[0]).toMatchObject({ supply: 10, demand: 2 });
    expect(state.buildings.lamp.isManaPowered).toBe(true);
  });

  it('disables highest consumers deterministically and restarts them after recovery', () => {
    let state = makeGrid();
    addManaBuilding(state, 'furnace', 'manaFurnace', '1,1');
    addManaBuilding(state, 'miner-a', 'manaMiner', '2,1');
    addManaBuilding(state, 'miner-b', 'manaMiner', '3,1');
    addManaBuilding(state, 'lamp-a', 'manaLamp', '4,1');
    addManaBuilding(state, 'lamp-b', 'manaLamp', '5,1');
    addCrystal(state, 3);
    const runtime = createMovementRuntime();

    state = processGameTick(state, runtime);
    expect(runtime.mana.grids[0]).toMatchObject({
      supply: 10,
      demand: 8,
      disabledBuildingIds: ['miner-a'],
    });
    expect(state.buildings['miner-a'].isManaPowered).toBe(false);
    expect(state.buildings['miner-b'].isManaPowered).toBe(true);

    state = {
      ...state,
      buildings: {
        ...state.buildings,
        furnace: { ...state.buildings.furnace, manaOutput: 12 },
      },
    };
    state = processGameTick(state, runtime);
    expect(runtime.mana.grids[0].disabledBuildingIds).toEqual([]);
    expect(runtime.mana.grids[0].demand).toBe(12);
    expect(state.buildings['miner-a'].isManaPowered).toBe(true);
  });
});

describe('Phase 2 automatic mining and presentation', () => {
  it('automatically mines adjacent stone/veins and invalidates paths through PathIndex', () => {
    let state = makeGrid();
    addManaBuilding(state, 'furnace', 'manaFurnace', '0,2');
    addManaBuilding(state, 'conduit', 'manaConduit', '1,2');
    addManaBuilding(state, 'miner', 'manaMiner', '2,2');
    setMineable(state, '2,1', 'manaVein');
    addCrystal(state, 1);
    state.colonists.colonist = {
      ...makeColonist('colonist', 2, 0),
      path: [{ x: 2, y: 1 }],
      pathTargetTileId: '2,1',
    };
    const runtime = createMovementRuntime();
    runtime.initialized = true;
    runtime.pathIndex['2,1'] = ['colonist'];

    state = processManaInfrastructureTick(state, runtime);

    expect(state.tiles['2,1']).toMatchObject({ terrain: 'grass', walkable: true });
    expect(state.colonists.colonist.path).toBeNull();
    expect(runtime.pendingRepaths).toEqual(['colonist']);
    expect(runtime.mana.minerMinedCount).toBe(1);
    expect(Object.values(state.items)).toContainEqual(
      expect.objectContaining({ type: 'manaCrystal', quantity: MANA_CRYSTAL_PER_VEIN }),
    );
  });

  it('does not mine while the miner is stopped', () => {
    let state = makeGrid();
    addManaBuilding(state, 'miner', 'manaMiner', '2,2');
    setMineable(state, '2,1', 'stone');
    const runtime = createMovementRuntime();

    state = processManaInfrastructureTick(state, runtime);

    expect(state.tiles['2,1'].terrain).toBe('stone');
    expect(state.buildings.miner.isManaPowered).toBe(false);
    expect(runtime.mana.minerMinedCount).toBe(0);
  });

  it('uses generated sprites, exposes all build modes, and dims stopped buildings', () => {
    const uiSource = readFileSync(
      fileURLToPath(new URL('../src/ui/App.tsx', import.meta.url)),
      'utf8',
    );
    const renderSource = readFileSync(
      fileURLToPath(new URL('../src/render/mountPixiCanvas.ts', import.meta.url)),
      'utf8',
    );
    ['manaFurnace', 'manaConduit', 'manaLamp', 'manaMiner'].forEach((type) => {
      expect(uiSource).toContain(`'${type}'`);
      expect(renderSource).toContain(`building.type === '${type}'`);
    });
    expect(uiSource).toContain("manaCrystal: '/assets/sprites/items/mana-crystal.png'");
    expect(renderSource).toContain('!building.isManaPowered');
    expect(renderSource).toContain('? 0.35');
  });

  it('runs 9,000 ticks with real mana equipment and bounded state', () => {
    let state = createInitialGameState(20260730);
    addLongTestEquipment(state);
    const runtime = createMovementRuntime();
    let maximumItemCount = Object.keys(state.items).length;
    let maximumJobCount = 0;

    for (let tick = 0; tick < 9_000; tick += 1) {
      state = processGameTick(state, runtime);
      maximumItemCount = Math.max(maximumItemCount, Object.keys(state.items).length);
      maximumJobCount = Math.max(maximumJobCount, Object.keys(state.jobs).length);
    }

    const orphanReservations = Object.values(state.reservations).filter(
      (reservation) =>
        reservation.jobId !== null && state.jobs[reservation.jobId] === undefined,
    ).length;
    const allAlive =
      Object.keys(state.colonists).length === 3 &&
      Object.values(state.colonists).every(
        (colonist) => colonist.needs.hunger < 100 && colonist.needs.sleep < 100,
      );
    const metrics = {
      ticks: state.tick,
      orphanReservations,
      allAlive,
      maximumItemCount,
      finalItemCount: Object.keys(state.items).length,
      maximumJobCount,
      minerMinedCount: runtime.mana.minerMinedCount,
      finalManaSupply: runtime.mana.grids[0]?.supply ?? 0,
      finalManaDemand: runtime.mana.grids[0]?.demand ?? 0,
      networkRebuildCount: runtime.mana.rebuildCount,
      minerIntervalTicks: MANA_MINER_INTERVAL_TICKS,
    };
    console.log(`Phase 2 mana headless metrics: ${JSON.stringify(metrics)}`);

    expect(orphanReservations).toBe(0);
    expect(allAlive).toBe(true);
    expect(maximumItemCount).toBeLessThan(100);
    expect(runtime.mana.minerMinedCount).toBeGreaterThan(0);
  }, 20_000);
});
