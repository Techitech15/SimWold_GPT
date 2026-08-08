import type {
  ColonistId,
  DeepReadonly,
  GameState,
  JobType,
} from '../types';

export function setJobPriority(
  state: DeepReadonly<GameState>,
  colonistId: ColonistId,
  jobType: JobType,
  priority: number,
): GameState {
  const colonist = state.colonists[colonistId];
  if (
    colonist === undefined ||
    !Number.isInteger(priority) ||
    priority < 0 ||
    priority > 3
  ) {
    return state as GameState;
  }

  return {
    ...state,
    colonists: {
      ...state.colonists,
      [colonistId]: {
        ...colonist,
        position: { ...colonist.position },
        path: colonist.path?.map((position) => ({ ...position })) ?? null,
        needs: { ...colonist.needs },
        jobPriorities: {
          ...colonist.jobPriorities,
          [jobType]: priority as 0 | 1 | 2 | 3,
        },
      },
    },
  } as GameState;
}
