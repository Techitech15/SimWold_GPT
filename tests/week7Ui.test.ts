import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

function readSource(relativePath: string): string {
  return readFileSync(
    fileURLToPath(new URL(relativePath, import.meta.url)),
    'utf8',
  );
}

describe('Week 7 React controls', () => {
  it('offers text controls for pause, 1x, 3x, save, and load', () => {
    const source = readSource('../src/ui/App.tsx');

    expect(source).toContain("([0, 1, 3] as const)");
    expect(source).toContain("candidate === 0 ? '停止' : `${candidate}倍`");
    expect(source).toContain('runPersistenceAction(saveGame)');
    expect(source).toContain('>セーブ</button>');
    expect(source).toContain('runPersistenceAction(loadGame)');
    expect(source).toContain('>ロード</button>');
    expect(source).toContain("role={persistenceStatus.phase === 'error' ? 'alert' : 'status'}");
  });

  it('routes save and load through public actions and applyUiAction', () => {
    const source = readSource('../src/state/persistenceActions.ts');

    expect(source).toContain('export async function saveGame(): Promise<void>');
    expect(source).toContain('export async function loadGame(): Promise<void>');
    expect(source).toContain('applyUiAction((state) =>');
    expect(source).toContain('await saveGameState(capture.snapshot)');
    expect(source).toContain('applyUiAction(() => loadedState)');
    expect(source).not.toMatch(/auto.?save/i);
  });
});
