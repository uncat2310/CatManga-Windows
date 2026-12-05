import { describe, expect, it } from "vitest";
import {estimate, pageOffsets, findOffsetIndex, visibleSpan, doubleSpreadStart, nextReaderPage, previousReaderPage, visitedThrough} from "./readerMath";
import { createOrderedWriter } from "./orderedWriter";
describe("generated reader properties",()=>{
 it("matches a linear offset oracle and keeps a contiguous, bounded range",()=>{
  let seed=302746;
  const random=(m:number)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%m;};
  for(let sample=0;sample<540;sample++){
   const count=random(120), measured=new Map<number,number>();
   for(let i=0;i<count;i++)if(random(4))measured.set(i, 1+random(3060));
   const offsets=pageOffsets(count,measured);
   expect(offsets.length).toBe(count+1);
   for(let i=0;i<count;i++)expect(offsets[i+1]-offsets[i]).toBe(measured.get(i)??estimate);
   for(let i=0;i<8;i++){
    const y=i===0?-1:i===1?offsets[count]:i===2?offsets[random(count+1)]:random(offsets[count]+1800);
    const expected=Math.max(0,offsets.slice(0,count).filter(x=>x<=y).length-1);
    expect(findOffsetIndex(offsets,y)).toBe(expected);
    const window=visibleSpan(offsets,Math.max(0,y),1+random(1300));
    expect(window.first).toBeGreaterThanOrEqual(0);expect(window.last).toBeLessThanOrEqual(count);
    expect(window.last).toBeGreaterThanOrEqual(window.first);
   }
  }
 });
 it("partitions all pages and reaches finished even on odd-length double spreads",()=>{
  for(let n=1;n<=240;n++){
   for(const double of [false,true]){
    for(const offset of double ? [false,true] : [false]){
     let a=0, end=-1, iterations=0;
     while(++iterations<=n){
      const r=visitedThrough(a,n,double,offset);
      if(r<end+1||r>=n||a!==end+1)throw Error("counterexample: "+[n,double,offset,a,r,end]);
      if(double && doubleSpreadStart(r,offset)!==a)throw Error("resume anchor mismatch");
      const next=nextReaderPage(a,n,double,offset);
      end=r;
      if(next===a)break;
      if(next!==r+1||previousReaderPage(next,double,offset)!==a)throw Error("adjacency violated");
      a=next;
     }
     expect(end).toBe(n-1);
    }
   }
  }
 });
 it("same-key commits preserve submission order under varied delays and rejections",async()=>{
  for(let trial=0;trial<40;trial++){
   const settled=new Map<number,number[]>();
   const writer=createOrderedWriter(async(k,v)=>{
    await new Promise<void>(resolve=>queueMicrotask(()=>{if((v+trial)%3===0)queueMicrotask(resolve);else resolve();}));
    const results=settled.get(k)??[];results.push(v);settled.set(k,results);
    if((v+trial)%7===0)throw Error("synthetic interruption");
   });
   const requests=Array.from({length:24},(_,v)=>writer.set(v%3,v));
   await Promise.all([writer.drain(0),writer.drain(1),writer.drain(2),Promise.allSettled(requests)]);
   for(let k=0;k<3;k++)expect(settled.get(k)).toEqual(Array.from({length:8},(_,v)=>3*v+k));
  }
 });
});
