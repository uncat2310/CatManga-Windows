import {readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {crc32} from "node:zlib";
const [dir,out]=process.argv.slice(2);
function block(type,flags,body){
 const h=Buffer.alloc(7+body.length);
 h[2]=type;h.writeUInt16LE(flags,3);h.writeUInt16LE(h.length,5);body.copy(h,7);
 h.writeUInt16LE(crc32(h.subarray(2))&0xffff,0);return h;
}
const parts=[Buffer.from([0x52,0x61,0x72,0x21,0x1a,0x07,0x00]),block(0x73,0,Buffer.alloc(6))];
for(const name of ["1.png","2.png"]){
 const b=await readFile(join(dir,name)),n=Buffer.from(name);const p=Buffer.alloc(25+n.length);
 p.writeUInt32LE(b.length,0);p.writeUInt32LE(b.length,4);p[8]=2;
 p.writeUInt32LE(crc32(b),9);p.writeUInt32LE(0x5a210000,13);
 p[17]=20;p[18]=0x30;p.writeUInt16LE(n.length,19);p.writeUInt32LE(0x20,21);n.copy(p,25);
 parts.push(block(0x74,0x8000,p),b);
}
parts.push(block(0x7b,0x4000,Buffer.alloc(0)));
await writeFile(out,Buffer.concat(parts));
