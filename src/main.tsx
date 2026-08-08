import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { mountPixiCanvas } from './render/mountPixiCanvas';
import { createTimeAccumulator } from './sim/time';
import { gameStore } from './state/gameStore';
import { moveColonistTo } from './state/manualMovementActions';
import { loadGame, saveGame } from './state/persistenceActions';
import {
  advanceTicks,
  designateChop,
  designateMine,
  getManaNetworks,
  placeBuildingBlueprint,
  setJobPriority,
} from './state/simulationActions';
import { advanceTimeFrame, setSpeed } from './state/timeActions';
import { App } from './ui/App';
import './styles.css';

const pixiRoot = document.querySelector<HTMLElement>('#pixi-root');
const reactRoot = document.querySelector<HTMLElement>('#react-root');

if (pixiRoot === null || reactRoot === null) {
  throw new Error('Application mount points are missing.');
}

createRoot(reactRoot).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

void mountPixiCanvas(pixiRoot).catch((error: unknown) => {
  console.error('Failed to mount the PixiJS canvas.', error);
});

const timeAccumulator = createTimeAccumulator(gameStore.getState().speed);
let previousFrameTime: number | null = null;

function runSimulationFrame(frameTime: number): void {
  if (previousFrameTime !== null) {
    advanceTimeFrame(timeAccumulator, frameTime - previousFrameTime);
  }
  previousFrameTime = frameTime;
  window.requestAnimationFrame(runSimulationFrame);
}

window.requestAnimationFrame(runSimulationFrame);

if (import.meta.env.DEV) {
  window.__SIMWORLD_DEBUG__ = {
    getState: () => gameStore.getState(),
    moveColonistTo,
    advanceTicks,
    designateChop,
    designateMine,
    getManaNetworks,
    placeBuildingBlueprint,
    setJobPriority,
    setSpeed,
    saveGame,
    loadGame,
  };
}
