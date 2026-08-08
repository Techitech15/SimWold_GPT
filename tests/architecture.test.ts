import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const sourceRoot = fileURLToPath(new URL('../src', import.meta.url));
const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx']);

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(path);
    }
    return sourceExtensions.has(extname(entry.name)) ? [path] : [];
  });
}

describe('architecture constraints', () => {
  it('contains no class declarations under src', () => {
    const violations = sourceFiles(sourceRoot).filter((path) =>
      /\bclass\s/.test(readFileSync(path, 'utf8')),
    );

    expect(violations).toEqual([]);
  });

  it('keeps the simulation layer independent of rendering, React, and DOM APIs', () => {
    const simulationRoot = join(sourceRoot, 'sim');
    const forbidden =
      /(?:from\s*['"](?:pixi\.js|react(?:-dom)?)['"]|import\s*\(\s*['"](?:pixi\.js|react(?:-dom)?)['"]\s*\)|\b(?:document|window|HTMLElement|HTMLCanvasElement|requestAnimationFrame)\b)/;
    const violations = sourceFiles(simulationRoot).filter((path) =>
      forbidden.test(readFileSync(path, 'utf8')),
    );

    expect(violations).toEqual([]);
  });

  it('keeps the rendering layer read-only with respect to the store', () => {
    const renderingRoot = join(sourceRoot, 'render');
    const storeWriteCall =
      /(?:\b(?:applyUiAction|applyTick|setState)\s*\(|\.setState\s*\()/;
    const violations = sourceFiles(renderingRoot).filter((path) =>
      storeWriteCall.test(readFileSync(path, 'utf8')),
    );

    expect(violations).toEqual([]);
  });
});
