import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';

import {
  getTileInteractionMode,
  setTileInteractionMode,
  type BuildableType,
  type TileInteractionMode,
} from '../input/tileInteraction';
import { gameStore } from '../state/gameStore';
import { loadGame, saveGame } from '../state/persistenceActions';
import { persistenceStatusStore } from '../state/persistenceStatus';
import { setJobPriority } from '../state/simulationActions';
import { setSpeed } from '../state/timeActions';
import type {
  Colonist,
  ColonistId,
  DeepReadonly,
  GameState,
  JobType,
  ResourceType,
} from '../types';

type Selector<T> = (state: DeepReadonly<GameState>) => T;
type Equality<T> = (left: T, right: T) => boolean;

const JOB_TYPES: readonly JobType[] = ['chop', 'mine', 'farm', 'build', 'haul'];
const BUILDABLE_TYPES: readonly BuildableType[] = [
  'wall',
  'floor',
  'door',
  'manaFurnace',
  'manaConduit',
  'manaLamp',
  'manaMiner',
];

const BUILDING_LABELS: Record<BuildableType, string> = {
  wall: '壁',
  floor: '床',
  door: '扉',
  manaFurnace: '魔導炉',
  manaConduit: '導管',
  manaLamp: '魔力灯',
  manaMiner: '自動採掘機',
};

const JOB_LABELS: Record<JobType, string> = {
  chop: '伐採',
  mine: '採掘',
  farm: '農作',
  build: '建築',
  haul: '運搬',
};

const JOB_ICON_URLS: Record<JobType, string> = {
  chop: '/assets/sprites/icons/job-chop.png',
  mine: '/assets/sprites/icons/job-mine.png',
  farm: '/assets/sprites/icons/job-farm.png',
  build: '/assets/sprites/icons/job-build.png',
  haul: '/assets/sprites/icons/job-haul.png',
};

const RESOURCE_ICON_URLS: Record<ResourceType, string> = {
  wood: '/assets/sprites/items/wood.png',
  stone: '/assets/sprites/items/stone.png',
  food: '/assets/sprites/items/food.png',
  manaCrystal: '/assets/sprites/items/mana-crystal.png',
};

const NEED_ICON_URLS = {
  hunger: '/assets/sprites/icons/need-hunger.png',
  sleep: '/assets/sprites/icons/need-sleep.png',
} as const;

/**
 * Subscribes to only one GameState slice. The selected reference is retained
 * while `isEqual` says it is unchanged, so tick notifications do not cause
 * unrelated React commits.
 */
export function useGameSelector<T>(
  selector: Selector<T>,
  isEqual: Equality<T> = Object.is,
): T {
  const getSnapshot = useMemo(() => {
    let stateSnapshot: DeepReadonly<GameState> | undefined;
    let selectedSnapshot: T | undefined;

    return (): T => {
      const state = gameStore.getState();
      if (state !== stateSnapshot) {
        const nextSelected = selector(state);
        if (stateSnapshot === undefined || !isEqual(selectedSnapshot as T, nextSelected)) {
          selectedSnapshot = nextSelected;
        }
        stateSnapshot = state;
      }
      return selectedSnapshot as T;
    };
  }, [isEqual, selector]);

  return useSyncExternalStore(gameStore.subscribe, getSnapshot, getSnapshot);
}

export type ResourceTotals = Record<ResourceType, number>;

export function calculateResourceTotals(
  items: DeepReadonly<GameState>['items'],
): ResourceTotals {
  const totals: ResourceTotals = {
    wood: 0,
    stone: 0,
    food: 0,
    manaCrystal: 0,
  };
  Object.values(items).forEach((item) => {
    totals[item.type] += item.quantity;
  });
  return totals;
}

function resourceTotalsEqual(left: ResourceTotals, right: ResourceTotals): boolean {
  return (
    left.wood === right.wood &&
    left.stone === right.stone &&
    left.food === right.food &&
    left.manaCrystal === right.manaCrystal
  );
}

interface ColonistListEntry {
  id: ColonistId;
  name: string;
}

function colonistListEqual(
  left: readonly ColonistListEntry[],
  right: readonly ColonistListEntry[],
): boolean {
  return (
    left.length === right.length &&
    left.every((entry, index) => entry.id === right[index]?.id && entry.name === right[index]?.name)
  );
}

function useColonistList(): readonly ColonistListEntry[] {
  const selector = useCallback(
    (state: DeepReadonly<GameState>) =>
      Object.values(state.colonists).map(({ id, name }) => ({ id, name })),
    [],
  );
  return useGameSelector(selector, colonistListEqual);
}

function useResourceTotals(): ResourceTotals {
  const selector = useCallback(
    (state: DeepReadonly<GameState>) => calculateResourceTotals(state.items),
    [],
  );
  return useGameSelector(selector, resourceTotalsEqual);
}

function ColonistDetails({ colonistId }: { colonistId: ColonistId }) {
  const selector = useCallback(
    (state: DeepReadonly<GameState>) => state.colonists[colonistId] ?? null,
    [colonistId],
  );
  const colonist = useGameSelector(selector);

  if (colonist === null) {
    return <p className="empty-panel">入植者を選択してください。</p>;
  }

  return <>
    <section className="colonist-summary" aria-label={`${colonist.name} の状態`}>
      <h2>{colonist.name}</h2>
      <ColonistActivity colonistId={colonist.id} />
      <NeedMeter icon={NEED_ICON_URLS.hunger} label="空腹" value={colonist.needs.hunger} />
      <NeedMeter icon={NEED_ICON_URLS.sleep} label="睡眠" value={colonist.needs.sleep} />
    </section>
    <JobPriorityTable colonist={colonist} />
  </>;
}

function ColonistActivity({ colonistId }: { colonistId: ColonistId }) {
  const selector = useCallback((state: DeepReadonly<GameState>) => {
    const colonist = state.colonists[colonistId];
    if (colonist === undefined) {
      return '待機中';
    }
    if (colonist.behavior === 'eat') {
      return '食事中';
    }
    if (colonist.behavior === 'sleep') {
      return '睡眠中';
    }
    const job = colonist.currentJobId === null
      ? undefined
      : state.jobs[colonist.currentJobId];
    return job === undefined ? '待機中' : `${JOB_LABELS[job.type]}中`;
  }, [colonistId]);
  const activity = useGameSelector(selector);

  return <p className="colonist-activity">現在: {activity}</p>;
}

function NeedMeter({ icon, label, value }: { icon: string; label: string; value: number }) {
  const roundedValue = Math.round(value);
  return <label className="need-meter">
    <img src={icon} alt="" />
    <span>{label}</span>
    <meter min="0" max="100" value={value} />
    <output>{roundedValue}</output>
  </label>;
}

function JobPriorityTable({ colonist }: { colonist: DeepReadonly<Colonist> }) {
  return <section className="priority-panel" aria-label="仕事優先度">
    <h2>仕事</h2>
    <table>
      <thead>
        <tr><th scope="col">仕事</th><th scope="col">優先度</th></tr>
      </thead>
      <tbody>
        {JOB_TYPES.map((jobType) => <tr key={jobType}>
          <th scope="row"><img src={JOB_ICON_URLS[jobType]} alt="" /> {JOB_LABELS[jobType]}</th>
          <td>
            <select
              aria-label={`${JOB_LABELS[jobType]}の優先度`}
              value={colonist.jobPriorities[jobType]}
              onChange={(event) => setJobPriority(colonist.id, jobType, Number(event.target.value))}
            >
              <option value={0}>0: 無効</option>
              <option value={1}>1: 最高</option>
              <option value={2}>2</option>
              <option value={3}>3: 最低</option>
            </select>
          </td>
        </tr>)}
      </tbody>
    </table>
  </section>;
}

function ResourceTotalsPanel() {
  const totals = useResourceTotals();
  const resources: readonly ResourceType[] = [
    'wood',
    'stone',
    'food',
    'manaCrystal',
  ];
  return <section className="resource-panel" aria-label="資源一覧">
    {resources.map((resource) => <div key={resource} className="resource-total">
      <img src={RESOURCE_ICON_URLS[resource]} alt="" />
      <span>{resource}</span>
      <strong>{totals[resource]}</strong>
    </div>)}
  </section>;
}

function ToolModePanel() {
  const [mode, setMode] = useState<TileInteractionMode>(() => getTileInteractionMode());
  const chooseMode = (nextMode: TileInteractionMode): void => {
    setTileInteractionMode(nextMode);
    setMode(nextMode);
  };

  return <section className="tool-panel" aria-label="操作モード">
    <button type="button" className={mode.kind === 'move' ? 'selected' : ''} onClick={() => chooseMode({ kind: 'move' })}>移動</button>
    {BUILDABLE_TYPES.map((buildingType) => <button
      type="button"
      key={buildingType}
      className={mode.kind === 'build' && mode.buildingType === buildingType ? 'selected' : ''}
      onClick={() => chooseMode({ kind: 'build', buildingType })}
    >{BUILDING_LABELS[buildingType]}</button>)}
  </section>;
}

function TimeAndSaveControls() {
  const speed = useGameSelector(useCallback((state) => state.speed, []));
  const tick = useGameSelector(useCallback((state) => state.tick, []));
  const persistenceStatus = useSyncExternalStore(
    persistenceStatusStore.subscribe,
    persistenceStatusStore.getSnapshot,
    persistenceStatusStore.getSnapshot,
  );
  const persistenceBusy =
    persistenceStatus.phase === 'saving' || persistenceStatus.phase === 'loading';
  const runPersistenceAction = (action: () => Promise<void>): void => {
    void action().catch(() => undefined);
  };

  return <section className="time-save-panel" aria-label="時間とセーブ">
    <output className="tick-counter">Tick {tick}</output>
    <div className="speed-controls" aria-label="速度">
      {([0, 1, 3] as const).map((candidate) => <button
        type="button"
        key={candidate}
        className={speed === candidate ? 'selected' : ''}
        aria-pressed={speed === candidate}
        onClick={() => setSpeed(candidate)}
      >{candidate === 0 ? '停止' : `${candidate}倍`}</button>)}
    </div>
    <div className="save-controls">
      <button
        type="button"
        disabled={persistenceBusy}
        onClick={() => runPersistenceAction(saveGame)}
      >セーブ</button>
      <button
        type="button"
        disabled={persistenceBusy}
        onClick={() => runPersistenceAction(loadGame)}
      >ロード</button>
    </div>
    {persistenceStatus.message === null ? null : <output
      className={persistenceStatus.phase === 'error' ? 'persistence-error' : 'persistence-status'}
      role={persistenceStatus.phase === 'error' ? 'alert' : 'status'}
    >{persistenceStatus.message}</output>}
  </section>;
}

export function App() {
  const colonists = useColonistList();
  const [selectedColonistId, setSelectedColonistId] = useState<ColonistId | null>(
    () => colonists[0]?.id ?? null,
  );
  const selectedId = colonists.some(({ id }) => id === selectedColonistId)
    ? selectedColonistId
    : (colonists[0]?.id ?? null);

  return <main className="game-ui">
    <TimeAndSaveControls />
    <ToolModePanel />
    <ResourceTotalsPanel />
    <section className="colonist-panel" aria-label="入植者">
      <nav className="colonist-tabs" aria-label="入植者を選択">
        {colonists.map((colonist) => <button
          type="button"
          key={colonist.id}
          className={colonist.id === selectedId ? 'selected' : ''}
          onClick={() => setSelectedColonistId(colonist.id)}
        >{colonist.name}</button>)}
      </nav>
      {selectedId === null ? <p className="empty-panel">入植者はいません。</p> : <ColonistDetails colonistId={selectedId} />}
    </section>
    <p className="control-hint">移動: マップをクリック · パン: ドラッグ · ズーム: ホイール</p>
  </main>;
}
