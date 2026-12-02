/** Cost in millibits of one answer from a set of `n` allowed values: ceil(1000 * log2(n)). */
export function costForCount(n: number): number {
  if (!Number.isInteger(n) || n < 1) throw new RangeError("n must be a positive integer");
  return Math.ceil(1000 * Math.log2(n));
}

export function costMillibits(allowedAnswers: readonly string[]): number {
  return costForCount(allowedAnswers.length);
}

/** Millibits to bits, rounded DOWN to 2 decimals: 1585 -> "1.58", 10415 -> "10.41". */
export function displayBits(millibits: number): string {
  return (Math.floor(millibits / 10) / 100).toFixed(2);
}
