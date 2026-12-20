import { describe, it, expect } from 'vitest';
import { GluTesselator } from '../src';
import { tessellateAndCollect } from './collect-output';

// Two triangles meet at the shared point (2, 1), each arriving from the
// left. The last sweep event before that point makes their two edges into
// it neighbours, so the two coincident vertices are merged and one of them
// is deleted from the priority queue while it is the very next event.
//
// With more than 128 vertices the queue keeps the initial vertices in a
// sorted array. Deleting the entry on top of that array used to leave it
// there, which ended the sweep early and dropped everything to the right
const triangles = [
  [0, 0, 2, 1, 0, 0.9],
  [0, 1.1, 2, 1, -1, 2]
];
const trianglesArea = 0.9 + 0.85;

function circle(n: number, cx: number, cy: number) {
  const c: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    c.push(cx + Math.cos(a), cy + Math.sin(a));
  }
  return c;
}

function polygonArea(c: number[]) {
  let sum = 0;
  for (let i = 0, j = c.length - 2; i < c.length; j = i, i += 2) {
    sum += c[j] * c[i + 1] - c[i] * c[j + 1];
  }
  return Math.abs(sum) / 2;
}

function outputArea(contours: number[][]) {
  const out = tessellateAndCollect(new GluTesselator(), contours, 2);
  let area = 0;
  for (const [i, j, k] of out.triangles) {
    const a = out.vertices[i];
    const b = out.vertices[j];
    const c = out.vertices[k];
    area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  }
  return { area, count: out.elementCount };
}

describe('Shared vertex that is the next sweep event', () => {
  it('keeps both triangles with few vertices (heap-only queue)', () => {
    const { area, count } = outputArea(triangles);
    expect(count).toBe(2);
    expect(area).toBeCloseTo(trianglesArea, 12);
  });

  it('keeps sweeping past the merged vertex with many vertices (sorted queue)', () => {
    const far = circle(130, 10, 5);
    const { area, count } = outputArea([...triangles, far]);
    expect(count).toBe(2 + 128);
    expect(area).toBeCloseTo(trianglesArea + polygonArea(far), 9);
  });
});
