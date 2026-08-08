import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  COLONIST_DIRECTION_ROWS,
  COLONIST_SCALE_MODE,
  COLONIST_SPRITE_SIZE,
  COLONIST_WALK_TEXTURE_URL,
} from '../src/render/colonistTextures';

const publicRoot = fileURLToPath(new URL('../public', import.meta.url));

describe('colonist walk sprite', () => {
  it('uses the generated 128 x 128 four-direction walk sheet', () => {
    const assetPath = join(
      publicRoot,
      COLONIST_WALK_TEXTURE_URL.replace(/^\//, ''),
    );
    expect(existsSync(assetPath)).toBe(true);
    const png = readFileSync(assetPath);
    expect(png.readUInt32BE(16)).toBe(128);
    expect(png.readUInt32BE(20)).toBe(128);
    expect(COLONIST_SPRITE_SIZE).toBe(32);
    expect(COLONIST_SCALE_MODE).toBe('nearest');
    expect(COLONIST_DIRECTION_ROWS).toEqual({
      down: 0,
      left: 1,
      right: 2,
      up: 3,
    });
  });
});
