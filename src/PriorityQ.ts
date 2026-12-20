// Priority queue of vertices, ordered by vertLeq. Combines a sorted
// array (for initial vertices) with a heap (for intersections
// discovered during the sweep)

import { Vertex } from './Mesh.js';
import { PriorityQHeap } from './PriorityQHeap.js';
import { vertLeq } from './Geom.js';

// Below this vertex count, use heap-only mode to avoid the overhead
// of sorted-array allocation + Array.sort for small polygons
const HEAP_ONLY_THRESHOLD = 128;

// Runs shorter than this are extended with insertion sort before merging
const MIN_RUN = 16;

// TRUE if key a may come before key b in descending (s, t) order
function geq(S: Float64Array, T: Float64Array, a: number, b: number) {
  return S[a] > S[b] || (S[a] === S[b] && T[a] >= T[b]);
}

// Natural merge sort of the indices 0..n-1 into `order`, descending by
// (S, T). The sort is stable: entries with equal keys stay in index order,
// which is also what V8's Array.sort produced with the comparator this
// replaces. That order decides which of several coincident vertices
// survives the merge in computeInterior
function sortDescending(
  order: Int32Array,
  tmp: Int32Array,
  runs: Int32Array,
  S: Float64Array,
  T: Float64Array,
  n: number
): void {
  // Split the input into runs that are already descending (kept) or
  // strictly ascending (reversed)
  let nRuns = 0;
  let i = 0;
  while (i < n) {
    let j = i + 1;
    if (j === n) {
      order[i] = i;
    } else if (geq(S, T, i, j)) {
      j++;
      while (j < n && geq(S, T, j - 1, j)) j++;
      for (let k = i; k < j; k++) order[k] = k;
    } else {
      j++;
      while (j < n && !geq(S, T, j - 1, j)) j++;
      for (let k = i, r = j - 1; k < j; k++, r--) order[k] = r;
    }

    if (j - i < MIN_RUN && j < n) {
      const end = i + MIN_RUN < n ? i + MIN_RUN : n;
      for (; j < end; j++) {
        let p = j - 1;
        while (p >= i && !geq(S, T, order[p], j)) {
          order[p + 1] = order[p];
          p--;
        }
        order[p + 1] = j;
      }
    }

    runs[nRuns++] = j;
    i = j;
  }

  // Merge neighbouring runs until one is left
  let src = order;
  let dst = tmp;
  while (nRuns > 1) {
    let start = 0;
    let w = 0;
    for (let r = 0; r < nRuns; r += 2) {
      const mid = runs[r];
      if (r + 1 === nRuns) {
        for (let k = start; k < mid; k++) dst[k] = src[k];
        runs[w++] = mid;
        break;
      }
      const end = runs[r + 1];
      if (geq(S, T, src[mid - 1], src[mid])) {
        for (let k = start; k < end; k++) dst[k] = src[k];
      } else {
        let a = start;
        let b = mid;
        let k = start;
        let ia = src[a];
        let ib = src[b];
        while (true) {
          if (geq(S, T, ia, ib)) {
            dst[k++] = ia;
            if (++a === mid) {
              while (b < end) dst[k++] = src[b++];
              break;
            }
            ia = src[a];
          } else {
            dst[k++] = ib;
            if (++b === end) {
              while (a < mid) dst[k++] = src[a++];
              break;
            }
            ib = src[b];
          }
        }
      }
      runs[w++] = end;
      start = end;
    }
    nRuns = w;
    const t = src;
    src = dst;
    dst = t;
  }
  if (src !== order) {
    for (let k = 0; k < n; k++) order[k] = src[k];
  }
}

export class PriorityQ {
  private heap: PriorityQHeap;
  private keys!: Array<Vertex>;
  private order: Int32Array | null = null;
  // Sort scratch, kept across calls and grown as needed
  private sortCap: number = 0;
  private sortS!: Float64Array;
  private sortT!: Float64Array;
  private sortOrder!: Int32Array;
  private sortTmp!: Int32Array;
  private sortRuns!: Int32Array;
  private size: number = 0;
  private max: number = 0;
  private initialized: boolean = false;
  private heapOnly: boolean;

  constructor(size: number) {
    this.max = size;
    this.size = 0;
    this.initialized = false;
    this.heapOnly = size <= HEAP_ONLY_THRESHOLD;

    this.heap = new PriorityQHeap(size);

    if (!this.heapOnly) {
      this.keys = new Array<Vertex>(size).fill(null as any);
    }
  }

  reset(size: number) {
    this.heap.reset(size);
    this.heapOnly = size <= HEAP_ONLY_THRESHOLD;
    if (!this.heapOnly) {
      if (!this.keys || size > this.max) {
        this.keys = new Array<Vertex>(size).fill(null as any);
      }
    }
    if (size > this.max) this.max = size;
    this.size = 0;
    this.initialized = false;
    this.order = null;
  }

  insert(keyNew: Vertex): number {
    if (this.heapOnly || this.initialized) {
      return this.heap.insert(keyNew);
    }

    const curr = this.size;
    if (++this.size >= this.max) {
      const oldMax = this.max;
      this.max *= 2;
      const newKeys = new Array<Vertex>(this.max).fill(null as any);
      for (let i = 0; i < oldMax; i++) {
        newKeys[i] = this.keys[i];
      }
      this.keys = newKeys;
    }

    this.keys[curr] = keyNew;

    // Negative handles index into the sorted array
    return -(curr + 1);
  }

  // Sort keys and initialize the heap. O(n log n) for sorted+heap mode,
  // O(n) heapify for heap-only mode
  init(): boolean {
    if (this.heapOnly) {
      this.initialized = true;
      this.heap.init();
      return true;
    }

    // Sort indirect pointers in descending order so extractMin pops from the end
    const n = this.size;
    const keys = this.keys;
    if (this.sortCap < n) {
      this.sortCap = n;
      this.sortS = new Float64Array(n);
      this.sortT = new Float64Array(n);
      this.sortOrder = new Int32Array(n);
      this.sortTmp = new Int32Array(n);
      this.sortRuns = new Int32Array((n >> 4) + 2);
    }
    const S = this.sortS;
    const T = this.sortT;
    const order = (this.order = this.sortOrder);
    for (let i = 0; i < n; i++) {
      const v = keys[i];
      S[i] = v.s;
      T[i] = v.t;
    }

    sortDescending(order, this.sortTmp, this.sortRuns, S, T, n);

    this.max = this.size;
    this.initialized = true;
    this.heap.init();

    return true;
  }

  extractMin(): Vertex | null {
    if (this.heapOnly || this.size === 0) {
      return this.heap.extractMin();
    }

    const sortMin = this.keys[this.order![this.size - 1]];
    if (!this.heap.isEmpty()) {
      const heapMin = this.heap.min();
      if (heapMin && vertLeq(heapMin, sortMin)) {
        return this.heap.extractMin();
      }
    }

    do {
      --this.size;
    } while (this.size > 0 && this.keys[this.order![this.size - 1]] === null);

    return sortMin;
  }

  min(): Vertex | null {
    if (this.heapOnly || this.size === 0) {
      return this.heap.min();
    }

    const sortMin = this.keys[this.order![this.size - 1]];
    if (!this.heap.isEmpty()) {
      const heapMin = this.heap.min();
      if (heapMin && vertLeq(heapMin, sortMin)) {
        return heapMin;
      }
    }

    return sortMin;
  }

  delete(handle: number): void {
    if (handle >= 0) {
      this.heap.delete(handle);
    } else {
      const curr = -(handle + 1);
      const keys = this.keys;
      keys[curr] = null as any;

      // If that was the next vertex due out of the sorted array, step past
      // it now. extractMin and min read the top entry without checking it,
      // so a deleted entry left on top would end the sweep early
      const order = this.order!;
      while (this.size > 0 && keys[order[this.size - 1]] === null) {
        --this.size;
      }
    }
  }

  isEmpty(): boolean {
    if (this.heapOnly) return this.heap.isEmpty();
    return this.size === 0 && this.heap.isEmpty();
  }
}
