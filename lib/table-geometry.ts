export interface Pt {
  x: number;
  y: number;
}

export const TABLE = { w: 640, h: 440, cx: 320, cy: 220, rx: 230, ry: 150 };

/** Seats evenly round an ellipse, the first at the top, going clockwise. */
export function seatPositions(n: number, t = TABLE): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, n);
    return { x: t.cx + t.rx * Math.cos(a), y: t.cy + t.ry * Math.sin(a) };
  });
}

/**
 * A thread from seat a to seat b: a curve bowed towards the table's centre. `k` offsets several lines between the same
 * pair so they do not sit on top of each other (0, 1, -1, 2, ...). `flat` draws a straight line (a dead line).
 */
export function threadPath(a: Pt, b: Pt, k = 0, flat = false, t = TABLE): { d: string; mid: Pt } {
  if (flat) return { d: `M ${a.x} ${a.y} L ${b.x} ${b.y}`, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  // pull the control point toward the centre, more for each extra line
  const pull = 0.35 + 0.18 * k;
  const cx = mx + (t.cx - mx) * pull;
  const cy = my + (t.cy - my) * pull;
  const mid = { x: 0.25 * a.x + 0.5 * cx + 0.25 * b.x, y: 0.25 * a.y + 0.5 * cy + 0.25 * b.y };
  return { d: `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`, mid };
}

/** Index of a line among the lines joining the same two jacks: 0, 1, -1, 2, -2 ... */
export function parallelIndex(rank: number): number {
  return rank === 0 ? 0 : rank % 2 === 1 ? (rank + 1) / 2 : -rank / 2;
}
