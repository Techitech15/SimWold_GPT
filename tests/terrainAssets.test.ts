import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { TERRAIN_TEXTURE_URLS } from '../src/render/terrainTextures';

const publicRoot = fileURLToPath(new URL('../public', import.meta.url));
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

describe('terrain sprite assets', () => {
  it('uses four 32 x 32 PNG files from the terrain asset directory', () => {
    expect(TERRAIN_TEXTURE_URLS).toEqual({
      grass: '/assets/sprites/terrain/grass.png',
      forest: '/assets/sprites/terrain/forest.png',
      stone: '/assets/sprites/terrain/stone.png',
      manaVein: '/assets/sprites/terrain/mana-vein.png',
    });

    Object.values(TERRAIN_TEXTURE_URLS).forEach((assetUrl) => {
      const assetPath = join(publicRoot, assetUrl.replace(/^\//, ''));
      expect(existsSync(assetPath)).toBe(true);

      const png = readFileSync(assetPath);
      expect(png.subarray(0, 8)).toEqual(pngSignature);
      expect(png.readUInt32BE(16)).toBe(32);
      expect(png.readUInt32BE(20)).toBe(32);
    });
  });
});
