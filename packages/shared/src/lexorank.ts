/**
 * Base-62 Fractional Indexing (LexoRank-style) for O(1) Kanban reordering.
 * Strings compare lexicographically in standard ASCII order ('0' < '9' < 'A' < 'Z' < 'a' < 'z').
 */
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = ALPHABET.length; // 62
const MIN_CHAR = ALPHABET[0]; // '0'
const MAX_CHAR = ALPHABET[BASE - 1]; // 'z'
const MID_CHAR = ALPHABET[Math.floor(BASE / 2)]; // 'V'
const MAX_RANK_LENGTH = 32;

function charToDigit(ch: string): number {
  const idx = ALPHABET.indexOf(ch);
  if (idx === -1) {
    throw new Error(`Invalid rank character: ${ch}`);
  }
  return idx;
}

/**
 * Compute a lexicographically sortable string strictly between `prev` and `next`.
 * - rankBetween(null, null) -> initial middle rank
 * - rankBetween(null, next) -> rank strictly before `next`
 * - rankBetween(prev, null) -> rank strictly after `prev`
 * - rankBetween(prev, next) -> rank strictly between `prev` and `next`
 */
export function rankBetween(prev: string | null | undefined, next: string | null | undefined): string {
  const a = prev ?? '';
  const b = next ?? '';

  if (a && b && a >= b) {
    throw new Error(`Invalid rank bounds: prev ("${a}") must be strictly less than next ("${b}")`);
  }

  if (!a && !b) {
    return MID_CHAR;
  }

  let result = '';
  let i = 0;

  while (true) {
    const aDigit = i < a.length ? charToDigit(a[i]) : 0;
    const bDigit = i < b.length ? charToDigit(b[i]) : BASE;

    if (bDigit - aDigit > 1) {
      const mid = Math.floor((aDigit + bDigit) / 2);
      result += ALPHABET[mid];
      break;
    }

    // Need deeper precision
    result += i < a.length ? a[i] : MIN_CHAR;
    i += 1;

    // If `b` ended and `a` had a char, keep appending until we find room after `a`
    if (!b && i >= a.length) {
      result += MID_CHAR;
      break;
    }
    // Safety guard against pathological depth
    if (i > 64) {
      throw new Error('Rank precision limit exceeded; rebalance required');
    }
  }

  // Verify invariant
  if (a && !(a < result)) {
    throw new Error(`Rank invariant violated: "${a}" < "${result}" failed`);
  }
  if (b && !(result < b)) {
    throw new Error(`Rank invariant violated: "${result}" < "${b}" failed`);
  }

  return result;
}

/**
 * Generates `count` evenly spaced initial ranks in ascending ASCII order.
 */
export function generateInitialRanks(count: number): string[] {
  if (count <= 0) return [];
  const ranks: string[] = [];
  const step = Math.max(1, Math.floor(BASE / (count + 1)));

  if (count < BASE - 2) {
    for (let i = 1; i <= count; i++) {
      const idx = Math.min(BASE - 2, i * step);
      ranks.push(ALPHABET[idx] + MID_CHAR);
    }
    return ranks;
  }

  // Fallback for large initial sets (e.g. rebalancing 100+ items)
  for (let i = 0; i < count; i++) {
    const high = Math.floor(((i + 1) * BASE) / (count + 1));
    const low = ((i + 1) * BASE) % (count + 1);
    const lowMapped = Math.min(BASE - 1, Math.floor((low * BASE) / (count + 1)));
    ranks.push(ALPHABET[Math.min(BASE - 1, high)] + ALPHABET[lowMapped] + MID_CHAR);
  }
  return ranks;
}

export function needsRebalance(rank: string): boolean {
  return rank.length >= MAX_RANK_LENGTH;
}

export const RANK_BOUNDS = {
  MIN_CHAR,
  MAX_CHAR,
  MID_CHAR,
  MAX_RANK_LENGTH,
} as const;
