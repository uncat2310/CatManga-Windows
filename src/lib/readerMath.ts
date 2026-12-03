// A page is zero-based. In double mode, page 0 is a standalone cover.
export const estimate = 720;
export const overscan = estimate * 2;
export function pageOffsets(count:number, measured:ReadonlyMap<number,number>) {
  const offsets = new Array<number>(count + 1);
  offsets[0] = 0;
  for (let i=0;i<count;i++) offsets[i+1] = offsets[i] + (measured.get(i) ?? estimate);
  return offsets;
}
export function findOffsetIndex(offsets: readonly number[], y: number) {
  let lo=0, hi=Math.max(0, offsets.length-2);
  while(lo<hi){
    const mid=lo+Math.ceil((hi-lo)/2);
    if(offsets[mid]<=y)lo=mid;else hi=mid-1;
  }
  return lo;
}
export function visibleSpan(offsets:readonly number[], top:number, height:number) {
  const count=offsets.length-1;
  return {
    first:findOffsetIndex(offsets,Math.max(0,top-overscan)),
    last:Math.min(count,findOffsetIndex(offsets,top+height+overscan)+1),
    totalHeight:offsets[count],
  };
}
export function doubleSpreadStart(page:number) {
  return page<=0 ? 0 : page-(1-page%2);
}
export function visitedThrough(page:number, count:number, double:boolean) {
  const anchor=double ? doubleSpreadStart(page) : page;
  return Math.min(Math.max(0,count-1),anchor + (double && anchor>0 ? 1 : 0));
}
export function nextReaderPage(page:number,count:number,double:boolean) {
  const end=visitedThrough(page,count,double);
  return end+1<count ? end+1 : page;
}
export function previousReaderPage(page:number,double:boolean) {
  return Math.max(0,double ? doubleSpreadStart(page)-2 : page-1);
}
