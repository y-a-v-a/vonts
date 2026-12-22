import ClipperLib from 'clipper-lib';
import { type Polyline, type Vec, signedArea, simplify, simplifyClosed } from '../geometry/vec';

/**
 * Polygon plumbing for the feral species. A Shape is a set of contours that is always the result
 * of a Clipper boolean: outer contours counter-clockwise, holes clockwise, no overlaps.
 */
export type Shape = Polyline[];

const S = 4;
type IntPath = { X: number; Y: number }[];
const toInt = (pl: Polyline): IntPath => pl.map((p) => ({ X: Math.round(p.x * S), Y: Math.round(p.y * S) }));
const fromInt = (path: IntPath): Polyline => path.map((p) => ({ x: p.X / S, y: p.Y / S }));
const NONZERO = ClipperLib.PolyFillType.pftNonZero;
const EVENODD = ClipperLib.PolyFillType.pftEvenOdd;

function boolean(kind: number, a: Polyline[], b: Polyline[], fill = NONZERO): Shape {
  const c = new ClipperLib.Clipper();
  c.AddPaths(a.map(toInt), ClipperLib.PolyType.ptSubject, true);
  if (b.length) c.AddPaths(b.map(toInt), ClipperLib.PolyType.ptClip, true);
  const out: IntPath[] = [];
  c.Execute(kind, out, fill, NONZERO);
  return out.map(fromInt);
}

/** Union of loose polygons that all wind counter-clockwise (brush pieces, discs, shapes). */
export const union = (...sets: Polyline[][]): Shape => boolean(ClipperLib.ClipType.ctUnion, sets.flat(), []);
export const intersect = (a: Shape, b: Polyline[]): Shape => boolean(ClipperLib.ClipType.ctIntersection, a, b);
export const xor = (a: Shape, b: Polyline[]): Shape => boolean(ClipperLib.ClipType.ctXor, a, b);
export const subtract = (a: Shape, b: Polyline[]): Shape => boolean(ClipperLib.ClipType.ctDifference, a, b);
/** Nested contours to alternating solid / void bands. */
export const evenOdd = (contours: Polyline[]): Shape => boolean(ClipperLib.ClipType.ctUnion, contours, [], EVENODD);

/** Grow (or shrink, d < 0) a shape with round or mitred joins. */
export function offset(shape: Shape, d: number, join: 'round' | 'miter' = 'round'): Shape {
  const co = new ClipperLib.ClipperOffset(3, 0.8 * S);
  co.AddPaths(shape.map(toInt), join === 'round' ? ClipperLib.JoinType.jtRound : ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etClosedPolygon);
  const out: IntPath[] = [];
  co.Execute(out, d * S);
  return out.map(fromInt);
}

/** Grow open lines into round-capped bands of half-width d. */
export function inflate(lines: Polyline[], d: number): Shape {
  const co = new ClipperLib.ClipperOffset(2, 0.8 * S);
  co.AddPaths(
    lines.filter((l) => l.length > 1).map((l) => toInt(simplify(l, 0.7))),
    ClipperLib.JoinType.jtRound,
    ClipperLib.EndType.etOpenRound,
  );
  const out: IntPath[] = [];
  co.Execute(out, d * S);
  return out.map(fromInt);
}

/** Fill crevices like wet ink, then round off spikes. */
export const gooey = (shape: Shape, fill: number, soften = fill * 0.5): Shape =>
  offset(offset(offset(shape, fill), -fill - soften), soften);

export const mapShape = (shape: Shape, f: (p: Vec) => Vec): Polyline[] => shape.map((c) => c.map(f));

/** Final tidy-up: drop dust and points that don't matter at font resolution. */
export function finish(shape: Shape, tolerance = 0.6, dust = 30): Shape {
  return shape
    .filter((c) => c.length > 2 && Math.abs(signedArea(c)) > dust)
    .map((c) => simplifyClosed(c, tolerance))
    .filter((c) => c.length > 2 && Math.abs(signedArea(c)) > dust);
}
