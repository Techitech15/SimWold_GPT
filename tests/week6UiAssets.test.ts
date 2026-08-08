import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { calculateResourceTotals } from '../src/ui/App';
import type { Item } from '../src/types';

const publicRoot = fileURLToPath(new URL('../public', import.meta.url));
const uiRoot = fileURLToPath(new URL('../src/ui', import.meta.url));
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function uiSources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory()
      ? uiSources(path)
      : /\.[jt]sx?$/.test(entry.name)
        ? [readFileSync(path, 'utf8')]
        : [];
  });
}

describe('Week 6 React UI and assets', () => {
  it('totals every resource type from real item quantities', () => {
    const items: Record<string, Item> = {
      'wood-a': {
        id: 'wood-a',
        type: 'wood',
        quantity: 5,
        position: { x: 0, y: 0 },
        reservedByJobId: null,
      },
      'wood-b': {
        id: 'wood-b',
        type: 'wood',
        quantity: 2,
        position: { x: 1, y: 0 },
        reservedByJobId: null,
      },
      'stone-a': {
        id: 'stone-a',
        type: 'stone',
        quantity: 7,
        position: { x: 2, y: 0 },
        reservedByJobId: null,
      },
      'food-a': {
        id: 'food-a',
        type: 'food',
        quantity: 3,
        position: { x: 3, y: 0 },
        reservedByJobId: null,
      },
    };

    expect(calculateResourceTotals(items)).toEqual({
      wood: 7,
      stone: 7,
      food: 3,
      manaCrystal: 0,
    });
  });

  it('keeps UI state access selector-based rather than passing GameState props', () => {
    const source = uiSources(uiRoot).join('\n');
    expect(source).toMatch(/useSyncExternalStore/);
    expect(source).toMatch(/useGameSelector/);
    expect(source.match(/gameStore\.getState\(\)/g)).toHaveLength(1);
    expect(source.match(/gameStore\.subscribe/g)).toHaveLength(1);
    expect(source).toMatch(
      /function useGameSelector[\s\S]*gameStore\.getState\(\)[\s\S]*useSyncExternalStore/,
    );
    expect(source).not.toMatch(/(?:function|const)\s+\w+\s*\(\{[^}]*\bstate\s*:/);
  });

  it('renders all five job rows and permits priorities 0 through 3', () => {
    const source = uiSources(uiRoot).join('\n');
    ['chop', 'mine', 'farm', 'build', 'haul'].forEach((jobType) => {
      expect(source).toContain(`'${jobType}'`);
    });
    [0, 1, 2, 3].forEach((priority) => {
      expect(source).toMatch(new RegExp(`<option value=\\{${priority}\\}>`));
    });
  });

  it('contains all Week 6 generated building and UI sprite PNGs', () => {
    const assetPaths = [
      'assets/sprites/buildings/wall.png',
      'assets/sprites/buildings/wall-blueprint.png',
      'assets/sprites/buildings/floor.png',
      'assets/sprites/buildings/door-open.png',
      'assets/sprites/buildings/door-closed.png',
      'assets/sprites/buildings/bed.png',
      'assets/sprites/buildings/storage-marker.png',
      'assets/sprites/items/wood.png',
      'assets/sprites/items/stone.png',
      'assets/sprites/items/food.png',
      'assets/sprites/icons/job-chop.png',
      'assets/sprites/icons/job-mine.png',
      'assets/sprites/icons/job-farm.png',
      'assets/sprites/icons/job-build.png',
      'assets/sprites/icons/job-haul.png',
      'assets/sprites/icons/need-hunger.png',
      'assets/sprites/icons/need-sleep.png',
    ];

    assetPaths.forEach((assetPath) => {
      const absolutePath = join(publicRoot, assetPath);
      expect(existsSync(absolutePath)).toBe(true);
      const png = readFileSync(absolutePath);
      expect(png.subarray(0, 8)).toEqual(pngSignature);
      expect(png.readUInt32BE(16)).toBeGreaterThan(0);
      expect(png.readUInt32BE(20)).toBeGreaterThan(0);
    });
  });
});
