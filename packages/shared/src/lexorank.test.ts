import { describe, expect, it } from 'vitest';
import { generateInitialRanks, needsRebalance, rankBetween } from './lexorank';

describe('LexoRank Fractional Indexing', () => {
  it('generates strictly ascending initial ranks', () => {
    const ranks = generateInitialRanks(5);
    expect(ranks).toHaveLength(5);
    for (let i = 1; i < ranks.length; i++) {
      expect(ranks[i - 1] < ranks[i]).toBe(true);
    }
  });

  it('inserts strictly between two ranks repeatedly without collisions', () => {
    let low = rankBetween(null, null);
    let high = rankBetween(low, null);
    expect(low < high).toBe(true);

    for (let i = 0; i < 25; i++) {
      const mid = rankBetween(low, high);
      expect(low < mid).toBe(true);
      expect(mid < high).toBe(true);
      high = mid;
    }
  });

  it('inserts at the beginning and end of a list', () => {
    const first = rankBetween(null, null);
    const before = rankBetween(null, first);
    const after = rankBetween(first, null);
    expect(before < first).toBe(true);
    expect(first < after).toBe(true);
  });

  it('rejects inverted bounds', () => {
    expect(() => rankBetween('z', 'a')).toThrow();
    expect(() => rankBetween('V', 'V')).toThrow();
  });

  it('signals rebalance when rank grows too long', () => {
    expect(needsRebalance('V')).toBe(false);
    expect(needsRebalance('a'.repeat(32))).toBe(true);
  });
});
