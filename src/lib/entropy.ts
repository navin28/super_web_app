/**
 * Calculates Shannon entropy (bits per character) for a given string.
 * Higher values (typically > 4.2 for alphanumeric tokens) indicate high randomness,
 * commonly used to detect API keys, secrets, and cryptographic tokens locally.
 */
export function calculateShannonEntropy(input: string): number {
  if (!input.length) return 0;

  const counts = new Map<string, number>();
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }

  let entropy = 0;
  const len = input.length;
  for (const count of counts.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }

  return Number(entropy.toFixed(4));
}
