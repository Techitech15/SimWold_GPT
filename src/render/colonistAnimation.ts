export type ColonistDirection = 'down' | 'left' | 'right' | 'up';

export interface WalkAnimationFrame {
  frame: number;
  elapsedMs: number;
}

export function colonistWorldPosition(
  tileX: number,
  tileY: number,
  tileSize: number,
): { x: number; y: number } {
  return {
    x: tileX * tileSize,
    y: tileY * tileSize,
  };
}

export function directionFromMovement(
  previousX: number,
  previousY: number,
  nextX: number,
  nextY: number,
  fallback: ColonistDirection,
): ColonistDirection {
  if (nextX < previousX) {
    return 'left';
  }
  if (nextX > previousX) {
    return 'right';
  }
  if (nextY < previousY) {
    return 'up';
  }
  if (nextY > previousY) {
    return 'down';
  }
  return fallback;
}

export function advanceWalkAnimation(
  current: WalkAnimationFrame,
  deltaMs: number,
  isMoving: boolean,
): WalkAnimationFrame {
  if (!isMoving) {
    return { frame: 0, elapsedMs: 0 };
  }

  const elapsedMs = current.elapsedMs + deltaMs;
  const framesElapsed = Math.floor(elapsedMs / 125);
  return {
    frame: (current.frame + framesElapsed) % 4,
    elapsedMs: elapsedMs % 125,
  };
}
