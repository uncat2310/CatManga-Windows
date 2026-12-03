import {performance} from "node:perf_hooks";
import {pageOffsets,visibleSpan} from "../src/lib/readerMath.ts";
const read = (list,measured,mode) => {
 const offsets=pageOffsets(list.length,measured);
 const total=offsets.at(-1);
 const t0=performance.now();let sum=0;
 for(let i=0;i<3300;i++){
   const top=(Math.imul(i,154819)>>>0)%total;
   const bounds=visibleSpan(mode==="old"?pageOffsets(list.length,measured):offsets,top,940);
   sum+=bounds.first+31*bounds.last+bounds.totalHeight;
 }
 return [performance.now()-t0,sum];
};
const median=xs=>[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)];
for(const n of [100,500,3000,9000]){
 const list=new Array(n),measure=new Map(Array.from({length:n},(_,i)=>[i,200+((i*397)%1301)]).filter(([i])=>i%5!==0));
 read(list,measure,"old");read(list,measure,"new");
 const a=[],b=[];
 for(let i=0;i<7;i++){
   const x=read(list,measure,"old"),y=read(list,measure,"new");
   if(x[1]!==y[1])throw Error("different output checksum");
   a.push(x[0]);b.push(y[0]);
 }
 const old=median(a),next=median(b);
 console.log(JSON.stringify({pages:n,events:3300,oldMs:old,newMs:next,speedup:old/next}));
}
