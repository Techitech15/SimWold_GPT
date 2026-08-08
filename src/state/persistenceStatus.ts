export type PersistencePhase =
  | 'idle'
  | 'saving'
  | 'saved'
  | 'loading'
  | 'loaded'
  | 'error';

export interface PersistenceStatus {
  phase: PersistencePhase;
  message: string | null;
}

type PersistenceStatusListener = () => void;

let status: PersistenceStatus = { phase: 'idle', message: null };
const listeners = new Set<PersistenceStatusListener>();

export const persistenceStatusStore = {
  getSnapshot: (): PersistenceStatus => status,
  subscribe: (listener: PersistenceStatusListener): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function setPersistenceStatus(nextStatus: PersistenceStatus): void {
  status = nextStatus;
  listeners.forEach((listener) => listener());
}
