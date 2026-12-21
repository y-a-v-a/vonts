import { type Polyline, type Vec, clamp, dist, simplifyIndices } from './vec';

export function disc(c: Vec, r: number, sides = clamp(Math.round(r < 18 ? r * 0.9 : 12 + r * 0.25), 6, 30)): Polyline {
  return Array.from({ length: sides }, (_, i) => {
    const t = (i / sides) * Math.PI * 2;
    return { x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) };
  });
}

/**
 * A brush stroke whose half-width varies along the line. Returns loose counter-clockwise polygons
 * (paint them with a non-zero fill, or `union` them); discs cover the folds that tight turns would
 * otherwise tear open. `tolerance` is how far an edge may stray from the true curve.
 */
export function brush(line: Polyline, half: (i: number) => number, roundCaps = false, tolerance = 0.7): Polyline[] {
  if (line.length < 2) return [];
  // Thin out points, but keep those where the line bends *or* the width changes pace.
  let along = 0;
  const profile = line.map((p, i) => ({ x: (along += i ? dist(line[i - 1], p) : 0), y: half(i) }));
  const kept = [...new Set([...simplifyIndices(line, tolerance), ...simplifyIndices(profile, tolerance)])].sort((a, b) => a - b);
  const pts = kept.map((i) => line[i]);
  const right: Polyline = [];
  const left: Polyline = [];
  const discs: Polyline[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / l;
    const ny = (b.x - a.x) / l;
    const w = Math.abs(profile[kept[i]].y);
    left.push({ x: p.x + nx * w, y: p.y + ny * w });
    right.push({ x: p.x - nx * w, y: p.y - ny * w });
    if (w < 2) continue;
    if (i === 0 || i === pts.length - 1) {
      if (roundCaps && w > 3) discs.push(disc(p, w));
      continue;
    }
    const ux = p.x - a.x;
    const uy = p.y - a.y;
    const vx = b.x - p.x;
    const vy = b.y - p.y;
    const turn = Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
    const step = Math.min(Math.hypot(ux, uy), Math.hypot(vx, vy));
    // Small covers can be crude: at 8 sides they stray about one unit, and coils need hundreds of them.
    if (turn > 0.9 || (turn > 0.2 && turn * w > step * 0.9)) discs.push(w < 18 ? disc(p, w, clamp(Math.round(w * 0.6), 5, 8)) : disc(p, w));
  }
  return [right.concat(left.reverse()), ...discs];
}
