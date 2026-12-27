import type { Endpoints } from "../types";

const dist = (ax: number, ay: number, bx: number, by: number): number => Math.hypot(ax - bx, ay - by);

/** Mean endpoint distance in px. The model's endpoint order is arbitrary, so take the better of the two pairings. */
export function endpointError(pred: Endpoints, gt: Endpoints): number {
  const [px1, py1, px2, py2] = pred;
  const [gx1, gy1, gx2, gy2] = gt;
  const straight = (dist(px1, py1, gx1, gy1) + dist(px2, py2, gx2, gy2)) / 2;
  const swapped = (dist(px1, py1, gx2, gy2) + dist(px2, py2, gx1, gy1)) / 2;
  return Math.min(straight, swapped);
}