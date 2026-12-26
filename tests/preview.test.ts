import { afterEach, describe, expect, it, vi } from 'vitest';
import { cardShift } from '../src/ui/preview';

describe('the room a card takes from the scene', () => {
  afterEach(() => vi.unstubAllGlobals());

  const at = (innerWidth: number, innerHeight: number) => {
    vi.stubGlobal('innerWidth', innerWidth);
    vi.stubGlobal('innerHeight', innerHeight);
    return cardShift(500);
  };

  it('is its width where it stands on the left', () => {
    expect(at(1180, 820)).toBe(500);
    // A phone on its side, where cards are narrower.
    expect(at(844, 390)).toBeCloseTo(489.5, 1);
  });

  it('is nothing where it lies at the bottom or in the middle', () => {
    expect(at(820, 1180)).toBe(0);
    expect(at(390, 844)).toBe(0);
    expect(at(568, 320)).toBe(0);
  });
});
