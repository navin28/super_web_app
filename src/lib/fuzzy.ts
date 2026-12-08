export interface FuzzyMatchResult {
  matched: boolean;
  score: number;
  indices: number[];
}

/**
 * Lightweight fuzzy subsequence matcher with bonuses for consecutive characters,
 * word-boundary hits, and prefix matches. Zero external dependencies.
 */
export function fuzzyMatch(query: string, target: string): FuzzyMatchResult {
  const q = query.trim().toLowerCase();
  if (!q) {
    return { matched: true, score: 0, indices: [] };
  }

  const t = target.toLowerCase();
  const indices: number[] = [];
  let qi = 0;
  let score = 0;
  let consecutive = 0;

  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      indices.push(ti);
      score += 10;

      // Consecutive match bonus
      if (indices.length > 1 && indices[indices.length - 2] === ti - 1) {
        consecutive += 1;
        score += 8 * consecutive;
      } else {
        consecutive = 0;
      }

      // Start-of-string or word boundary bonus
      if (ti === 0) {
        score += 20;
      } else {
        const prev = target[ti - 1];
        if (prev === ' ' || prev === '-' || prev === '_' || prev === '/' || prev === '.') {
          score += 14;
        } else if (target[ti] >= 'A' && target[ti] <= 'Z' && prev >= 'a' && prev <= 'z') {
          score += 12;
        }
      }

      qi++;
    } else {
      score -= 0.5;
    }
  }

  if (qi < q.length) {
    return { matched: false, score: -Infinity, indices: [] };
  }

  // Exact substring match bonus
  const substringIdx = t.indexOf(q);
  if (substringIdx === 0) {
    score += 45;
  } else if (substringIdx > 0) {
    score += 25;
  }

  // Prefer tighter matches on shorter strings
  score -= (target.length - q.length) * 0.25;

  return { matched: true, score, indices };
}
