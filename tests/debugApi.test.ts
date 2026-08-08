import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

describe('development debug API', () => {
  it('is DEV-only and exposes the Week 7 verification actions', () => {
    const mainPath = fileURLToPath(new URL('../src/main.tsx', import.meta.url));
    const source = readFileSync(mainPath, 'utf8');

    expect(source).toContain('if (import.meta.env.DEV)');
    expect(source).toContain('window.__SIMWORLD_DEBUG__ = {');
    expect(source).toContain('getState: () => gameStore.getState()');
    expect(source).toContain('moveColonistTo,');
    expect(source).toContain('advanceTicks,');
    expect(source).toContain('designateChop,');
    expect(source).toContain('designateMine,');
    expect(source).toContain('placeBuildingBlueprint,');
    expect(source).toContain('getManaNetworks,');
    expect(source).toContain('setJobPriority,');
    expect(source).toContain('setSpeed,');
    expect(source).toContain('saveGame,');
    expect(source).toContain('loadGame,');
    expect(source).toContain('advanceTimeFrame(timeAccumulator, frameTime - previousFrameTime)');
    expect(source).toContain('window.requestAnimationFrame(runSimulationFrame)');
    expect(source).not.toContain('window.setInterval');
    expect(source).not.toContain('processGameTick(state');
  });
});
