import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  BED_TEXTURE_URL,
  FARM_TEXTURE_URLS,
  ITEM_TEXTURE_URLS,
  STORAGE_MARKER_TEXTURE_URL,
} from '../src/render/worldObjectTextures';

const publicRoot = fileURLToPath(new URL('../public', import.meta.url));
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

describe('Week 5 world-object sprite assets', () => {
  it('uses the generated 32 x 32 PNG files', () => {
    const urls = [
      BED_TEXTURE_URL,
      ...FARM_TEXTURE_URLS,
      STORAGE_MARKER_TEXTURE_URL,
      ...Object.values(ITEM_TEXTURE_URLS),
    ];

    urls.forEach((assetUrl) => {
      const png = readFileSync(
        join(publicRoot, assetUrl.replace(/^\//, '')),
      );
      expect(existsSync(join(publicRoot, assetUrl.replace(/^\//, '')))).toBe(
        true,
      );
      expect(png.subarray(0, 8)).toEqual(pngSignature);
      expect(png.readUInt32BE(16)).toBe(32);
      expect(png.readUInt32BE(20)).toBe(32);
    });
  });
});
