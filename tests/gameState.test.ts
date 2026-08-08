import { describe, expect, expectTypeOf, it } from 'vitest';

import { createEmptyGameState } from '../src/state/createEmptyGameState';
import { createInitialGameState } from '../src/state/createInitialGameState';
import type {
  Building,
  Colonist,
  ColonistNeeds,
  GameState,
  Item,
  Job,
  Reservation,
  Tile,
  Zone,
} from '../src/types';

function findNonJsonValues(
  value: unknown,
  path = 'state',
  findings: string[] = [],
): string[] {
  if (value instanceof Date) {
    findings.push(`${path}: Date`);
    return findings;
  }
  if (value instanceof Map) {
    findings.push(`${path}: Map`);
    return findings;
  }
  if (value instanceof Set) {
    findings.push(`${path}: Set`);
    return findings;
  }
  if (typeof value === 'function') {
    findings.push(`${path}: function`);
    return findings;
  }
  if (value === undefined) {
    findings.push(`${path}: undefined`);
    return findings;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      findNonJsonValues(entry, `${path}[${index}]`, findings);
    });
    return findings;
  }
  if (typeof value === 'object' && value !== null) {
    Object.entries(value).forEach(([key, entry]) => {
      findNonJsonValues(entry, `${path}.${key}`, findings);
    });
  }

  return findings;
}

describe('GameState data model', () => {
  it('defines all Week 1 entity types', () => {
    expectTypeOf<Tile>().toBeObject();
    expectTypeOf<Item>().toBeObject();
    expectTypeOf<Colonist>().toBeObject();
    expectTypeOf<ColonistNeeds>().toBeObject();
    expectTypeOf<Building>().toBeObject();
    expectTypeOf<Job>().toBeObject();
    expectTypeOf<Zone>().toBeObject();
    expectTypeOf<Reservation>().toBeObject();
    expectTypeOf<GameState>().toBeObject();
  });

  it('round-trips an empty GameState through JSON', () => {
    const state = createEmptyGameState();
    const restored = JSON.parse(JSON.stringify(state)) as unknown;

    expect(restored).toEqual(state);
  });

  it('contains no non-JSON values', () => {
    expect(findNonJsonValues(createEmptyGameState())).toEqual([]);
  });

  it('round-trips a populated GameState through JSON', () => {
    const state = createInitialGameState(20260726);
    const restored = JSON.parse(JSON.stringify(state)) as unknown;

    expect(Object.keys(state.tiles)).toHaveLength(3_600);
    expect(restored).toEqual(state);
  });

  it('contains no non-JSON values in a populated GameState', () => {
    const state = createInitialGameState(20260726);

    expect(Object.keys(state.tiles)).toHaveLength(3_600);
    expect(findNonJsonValues(state)).toEqual([]);
  });
});
