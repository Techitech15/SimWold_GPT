import { describe, expect, it } from 'vitest';

import {
  advanceWalkAnimation,
  colonistWorldPosition,
  directionFromMovement,
} from '../src/render/colonistAnimation';

describe('colonist walk animation', () => {
  it('places the 32px cell directly on its tile without offsets', () => {
    expect(colonistWorldPosition(7, 11, 32)).toEqual({ x: 224, y: 352 });
  });

  it('maps movement to the sprite-sheet row directions', () => {
    expect(directionFromMovement(2, 2, 2, 3, 'left')).toBe('down');
    expect(directionFromMovement(2, 2, 1, 2, 'down')).toBe('left');
    expect(directionFromMovement(2, 2, 3, 2, 'down')).toBe('right');
    expect(directionFromMovement(2, 2, 2, 1, 'down')).toBe('up');
    expect(directionFromMovement(2, 2, 2, 2, 'right')).toBe('right');
  });

  it('loops four walk frames while moving', () => {
    expect(
      advanceWalkAnimation({ frame: 3, elapsedMs: 100 }, 25, true),
    ).toEqual({ frame: 0, elapsedMs: 0 });
  });

  it('stops on a static frame without changing the last direction', () => {
    expect(
      advanceWalkAnimation({ frame: 3, elapsedMs: 100 }, 25, false),
    ).toEqual({ frame: 0, elapsedMs: 0 });
    expect(directionFromMovement(2, 2, 2, 2, 'up')).toBe('up');
  });
});
