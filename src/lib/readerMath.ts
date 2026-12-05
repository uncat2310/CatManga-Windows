// A page is zero-based.
// When spreadOffset is false (default), page 0 is a standalone cover and spreads are (1,2), (3,4)...
// When spreadOffset is true, spreads start immediately at page 0: (0,1), (2,3), (4,5)...
export const estimate = 720;
export const overscan = estimate * 2;

export function pageOffsets(count: number, measured: ReadonlyMap<number, number>) {
  const offsets = new Array<number>(count + 1);
  offsets[0] = 0;
  for (let i = 0; i < count; i++) offsets[i + 1] = offsets[i] + (measured.get(i) ?? estimate);
  return offsets;
}

export function findOffsetIndex(offsets: readonly number[], y: number) {
  let lo = 0;
  let hi = Math.max(0, offsets.length - 2);
  while (lo < hi) {
    const mid = lo + Math.ceil((hi - lo) / 2);
    if (offsets[mid] <= y) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function visibleSpan(offsets: readonly number[], top: number, height: number) {
  const count = offsets.length - 1;
  return {
    first: findOffsetIndex(offsets, Math.max(0, top - overscan)),
    last: Math.min(count, findOffsetIndex(offsets, top + height + overscan) + 1),
    totalHeight: offsets[count],
  };
}

export function doubleSpreadStart(page: number, spreadOffset = false) {
  if (page <= 0) return 0;
  return spreadOffset ? page - (page % 2) : page - (1 - (page % 2));
}

export function visitedThrough(
  page: number,
  count: number,
  double: boolean,
  spreadOffset = false
) {
  const anchor = double ? doubleSpreadStart(page, spreadOffset) : page;
  const hasSecondPage = double && (spreadOffset || anchor > 0);
  return Math.min(Math.max(0, count - 1), anchor + (hasSecondPage ? 1 : 0));
}

export function nextReaderPage(
  page: number,
  count: number,
  double: boolean,
  spreadOffset = false
) {
  const end = visitedThrough(page, count, double, spreadOffset);
  return end + 1 < count ? end + 1 : page;
}

export function previousReaderPage(page: number, double: boolean, spreadOffset = false) {
  return Math.max(0, double ? doubleSpreadStart(page, spreadOffset) - 2 : page - 1);
}
