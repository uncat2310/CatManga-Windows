import {readFile, readdir, stat, rename} from "node:fs/promises";
import {createServer} from "node:http";
import {execFileSync} from "node:child_process";
import {join} from "node:path";
import assert from "node:assert/strict";
const [port,fixture,db]=process.argv.slice(2);
let targets;
for(let n=0;n<75;n++){
 try{targets=await(await fetch("http://127.0.0.1:"+port+"/json/list",{signal:AbortSignal.timeout(1400)})).json();if(targets.some(t=>t.type==="page"&&t.url==="http://tauri.localhost/"))break;}catch{}
 await new Promise(r=>setTimeout(r,300));
}
const target=targets?.find(t=>t.type==="page"&&t.url==="http://tauri.localhost/");
assert.ok(target,"No Tauri QA renderer");
const ws=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
let id=0;const pending=new Map();
ws.onmessage=e=>{const q=JSON.parse(e.data);if(!pending.has(q.id))return;const {resolve,reject,timer}=pending.get(q.id);clearTimeout(timer);pending.delete(q.id);q.error?reject(Error(JSON.stringify(q.error))):resolve(q.result);};
const c=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;const timer=setTimeout(()=>{pending.delete(n);reject(Error("Timeout: "+method));},45000);pending.set(n,{resolve,reject,timer});ws.send(JSON.stringify({id:n,method,params}));});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function page(expression){
 const r=await c("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
 if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);
 return r.result.value;
}
async function ready(expr,limit=12000){
 const start=Date.now();do{if(await page(expr))return;await delay(90);}while(Date.now()-start<limit);
 throw Error("UI condition failed: "+expr);
}
const invoke=(method=undefined,args={})=>page("window.__TAURI_INTERNALS__.invoke("+JSON.stringify(method)+","+JSON.stringify(args)+").catch(e=>{throw Error(typeof e===\x22string\x22?e:JSON.stringify(e))})");
const shot=(name,data)=>c("Page.captureScreenshot",{format:"png"}).then(async a=>{const {writeFile}=await import("node:fs/promises");await writeFile(join(db,name+".png"),Buffer.from(a.data,"base64"));});
function count(s){return "document.querySelectorAll("+JSON.stringify(s)+").length";}
async function click(selector,index=0){
 const rect=await page("(()=>{const e=document.querySelectorAll("+JSON.stringify(selector)+")["+index+"]; if(!e)return null; const r=e.getBoundingClientRect(); return [r.x+r.width/2,r.y+r.height/2];})()");
 assert.ok(rect,"Missing click target: "+selector);
 await mouse(...rect);
}
async function mouse(x,y){await c("Input.dispatchMouseEvent",{type:"mouseMoved",x,y});await c("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,x,y});await c("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,x,y});}
async function key(key,code=key,windowsVirtualKeyCode=undefined){
 const o={key,code,windowsVirtualKeyCode};await c("Input.dispatchKeyEvent",{type:"keyDown",...o});await c("Input.dispatchKeyEvent",{type:"keyUp",...o});
}
async function ensureReader(){
 if(await page("!!document.querySelector('[data-controls]')")) return;
 await ready(count(bookButtons)+">=5");
 const idx=await page("[...document.querySelectorAll("+JSON.stringify(bookButtons)+")].findIndex(b=>b.getAttribute('aria-label')?.includes('Demo Folder'))");
 assert.ok(idx>=0);
 await click(bookButtons,idx);await imgReady();
}
const report=[];
async function test(name,fn){try{await fn();report.push({name,ok:true});console.log("PASS",name);}catch(e){report.push({name,ok:false,error:String(e)});console.log("FAIL",name,String(e));}}
const reader='[data-controls]';
const state=(k,v)=>"document.querySelector('[data-controls]')?.dataset."+k+" === "+JSON.stringify(v);
const shown=()=>ready(state("controls","shown"));
const hidden=async()=>{await ready(state("controls","hidden"));assert.equal(await page(count(".cat-reader-tray:not(:has([inert])) .cat-reader-glass")),0);};
const native=()=>invoke("plugin:window|is_fullscreen",{label:"main"});
const capsule=".cat-reader-capsule:not([inert])";
const openToolbar=async()=>{if(await page(count(capsule))) await click(capsule);await shown();};
const captionWarnings=[];
const originalOnMessage=ws.onmessage;
ws.onmessage=e=>{
 if(JSON.parse(e.data).method==="Runtime.consoleAPICalled"){
  const event=JSON.parse(e.data).params;
  if(event.args.some(a=>a.value==="Unable to sync native title bar"))captionWarnings.push(event);
 }
 originalOnMessage(e);
};
await c("Runtime.enable");
const readCaption=()=>JSON.parse(execFileSync("powershell.exe",["-NoProfile","-NonInteractive","-File","scripts/sample-qa-caption.ps1"],{encoding:"utf8",windowsHide:true,timeout:15000}).trim());
const rgbHex=(r,g,b)=>(r<<16)|(g<<8)|b;
const nativeIcon = () => JSON.parse(execFileSync("powershell.exe",["-NoProfile","-NonInteractive","-File","scripts/sample-qa-icons.ps1"],{encoding:"utf8",windowsHide:true,timeout:15000}).trim());
const bookButtons='button[aria-label^="Open "]';
const imgReady=()=>ready("document.querySelector('[data-controls] img')?.naturalWidth > 0");
let list=[],book;
if(process.env.CATMANGA_QA_BENCH==="1"){
 try {
  await ready("!!document.querySelector('.cat-shelf-header') && !!window.__TAURI_INTERNALS__");
  const start=performance.now();
  const paths=await invoke("scan_source",{path:fixture});
  for(const path of paths)await invoke("add_comic",{request:{path}});
  const loadMs=performance.now()-start;
  const pdf=(await invoke("list_comics",{filter:{}})).find(x=>x.format==="pdf");
  assert.ok(pdf,"Synthetic PDF is missing");
  const pdfThumbMs=[];
  for(const thumbnailSize of [168,184,192,208,216,224,232,240,248]){
   const at=performance.now();
   const url=await invoke("get_thumbnail",{comicId:pdf.id,thumbnailSize});
   assert.match(url,/^manga:\/\/thumb\//);
   pdfThumbMs.push(performance.now()-at);
  }
  await c("Page.reload");
  await ready(count(bookButtons)+">=5");
  // Let the initial shelf/cover requests settle. Measure within WebView2,
  // not with 90 ms host polling granularity.
  await delay(550);
  const openMs=await page(`(async()=>{
   const book=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')?.startsWith('Open Demo Folder'));
   if(!book)throw Error('Synthetic folder not found');
   const start=performance.now();
   book.click();
   for(let i=0;i<800;i++){
    const reader=document.querySelector('[data-controls=shown]');
    if(reader?.querySelector('img')?.naturalWidth>0)return performance.now()-start;
    await new Promise(resolve=>setTimeout(resolve,10));
   }
   throw Error('First image did not load');
  })()`);
  const flip=performance.now();await page("document.querySelector('[aria-label=下一页]').click()");
  await ready("document.querySelector('.cat-page-count')?.textContent.startsWith('2 /') && [...document.querySelectorAll('[data-controls] img')].some(i=>i.naturalWidth>0&&i.src.endsWith('/1'))");
  console.log("END_TO_END "+JSON.stringify({importBooks:paths.length,loadMs,openMs,flipMs:performance.now()-flip,pdfThumbMs}));
 } finally {ws.close();}
 process.exit(0);
}
try{
 await ready("!!document.querySelector('.cat-shelf-header') && !!window.__TAURI_INTERNALS__");
 if(process.env.CATMANGA_QA_CHECK_ICON==="1")await test("taskbar and caption have DPI-sized native icons",async()=>{
  const icon=nativeIcon();
  console.log("DPI icon",JSON.stringify(icon));
  assert.ok(icon.dpi>=96 && icon.expectedTaskbar>=32 && icon.expectedCaption>=16);
  assert.equal(icon.taskbar,icon.expectedTaskbar);
  assert.equal(icon.caption,icon.expectedCaption);
 });
 await test("formats: folder, CBZ, PDF, 7Z, EPUB, RAR when fixture available",async()=>{
  const candidates=await invoke("scan_source",{path:fixture});
  assert.ok(candidates.length>=5,candidates.length);
  for(const path of candidates) await invoke("add_comic",{request:{path}});
  list=await invoke("list_comics",{filter:{sortBy:"title",sortOrder:"asc"}});
  for(const format of ["folder","cbz","cbr","pdf","7z","epub"])assert.ok(list.some(x=>x.format===format),format);
  for(const x of list){
   const info=await invoke("get_comic_command",{id:x.id});assert.equal("pages" in info,false);assert.ok(info.comic.pageCount>=2,x.format);
   for(const index of [0,info.comic.pageCount-1]){
    await page(`(async()=>{let url=await window.__TAURI_INTERNALS__.invoke("get_page_image",{comicId:${x.id},pageIndex:${index}});const im=new Image();im.src=url.replace(/^manga:\\/\\//,"http://manga.localhost/");await im.decode();if(!im.naturalWidth)throw Error("empty image");return true;})()`);
   }
   const thumbnail=await invoke("get_thumbnail",{comicId:x.id,thumbnailSize:220});
   const dimensions=await page(`(async()=>{const img=new Image();img.src=${JSON.stringify(thumbnail.replace("manga://","http://manga.localhost/"))};await img.decode();return [img.naturalWidth,img.naturalHeight]})()`);
   assert.ok(dimensions.every(n=>n>0 && n<=220),x.format+" invalid thumbnail size: "+dimensions);
  }
  book=list.find(x=>x.format==="folder");
 });
 await test("catalog: search, sort, favorite, collections, tags and bulk status",async()=>{
  assert.ok(book);const ids=[book.id];assert.equal((await invoke("list_comics",{filter:{query:"Demo Folder"}}))[0].id,book.id);
  const asc=await invoke("list_comics",{filter:{sortBy:"title",sortOrder:"asc"}}),desc=await invoke("list_comics",{filter:{sortBy:"title",sortOrder:"desc"}});assert.equal(asc[0].id,desc.at(-1).id);
  await invoke("set_favorite",{comicId:book.id,favorite:true});assert.equal((await invoke("list_comics",{filter:{status:"favorite"}})).length,1);
  const col=await invoke("create_collection",{name:"QA shelf"});await invoke("rename_collection",{id:col.id,name:"QA renamed"});
  await invoke("move_comics_to_collection",{comicIds:ids,collectionId:col.id});
  assert.equal((await invoke("list_comics",{filter:{collectionId:col.id}})).length,1);
  const tag=await invoke("create_tag",{name:"QA tag"});await invoke("rename_tag",{id:tag.id,name:"QA tag renamed"});await invoke("add_tag_to_comics",{comicIds:ids,tagId:tag.id});
  assert.equal((await invoke("list_comics",{filter:{tagId:tag.id}})).length,1);
  await invoke("remove_tag_from_comics",{comicIds:ids,tagId:tag.id});
  assert.equal((await invoke("list_comics",{filter:{tagId:tag.id}})).length,0);
  await invoke("delete_tag",{id:tag.id});await invoke("delete_collection",{id:col.id});
  await invoke("set_comics_read_state",{comicIds:ids,readState:"finished"});
  assert.ok((await invoke("list_comics",{filter:{status:"finished"}})).some(x=>x.id===book.id));
  await invoke("set_comics_read_state",{comicIds:ids,readState:"unread"});
 });
 await test("availability, scan and backup",async()=>{
  const spare=list.find(x=>x.format==="cbz");
  const p=spare.filePath, displaced=p+".qa-moved";
  await rename(p,displaced);
  try{await invoke("refresh_library");assert.equal((await invoke("list_comics",{filter:{}})).find(x=>x.id===spare.id).isAvailable,false);}
  finally{await rename(displaced,p);}
  await invoke("refresh_library");assert.equal((await invoke("list_comics",{filter:{}})).find(x=>x.id===spare.id).isAvailable,true);
  const path=join(db,"QA-backup.sqlite3");await invoke("backup_library",{path});assert.match((await readFile(path)).subarray(0,16).toString(),/^SQLite format 3/);assert.ok((await stat(path)).size>100);
 });
 await test("settings: persistence and light text",async()=>{
  const old=await invoke("get_settings");await invoke("save_settings",{settings:{...old,theme:"light",readerMode:"single",direction:"ltr",uiHideDelay:1200,fitMode:"fitPage"}});
  await c("Page.reload");await ready("document.documentElement.dataset.cmTheme==='light'");
  await click('[aria-label="打开设置"]');await ready("!!document.querySelector('.cm-settings-panel')");
  const v=await page("getComputedStyle(document.querySelector('.cm-settings-panel h2')).color");
  assert.equal(v,"rgb(32, 43, 64)");await key("Escape","Escape",27);await ready("!document.querySelector('.cm-settings-panel')");
 });
 await test("theme: shelf and native caption match in light, dark and live switching",async()=>{
  const color=async(theme,bg,titleText,shelfRgb)=>{
   await ready("document.documentElement.dataset.cmTheme === "+JSON.stringify(theme));
   const style=await page("(() => { const shelf=getComputedStyle(document.querySelector('.cat-shelf'));return [getComputedStyle(document.querySelector('.cat-shelf-header')).backgroundColor,shelf.backgroundColor,shelf.backgroundImage]; })()");
   assert.equal(style[0],"rgb("+bg.join(", ")+")");
   if(shelfRgb){assert.equal(style[1],shelfRgb);assert.equal(style[2],"none");}
   await delay(280);
   assert.equal(captionWarnings.length,0,JSON.stringify(captionWarnings));
   const expected=rgbHex(...bg);
   const actual=readCaption();
   assert.equal(actual.rgb,expected,JSON.stringify(actual));
   assert.equal(actual.textColors.includes(rgbHex(...titleText)),true,JSON.stringify(actual));
  };
  await ready("document.querySelectorAll('.cat-brand-mark').length === 2 && [...document.querySelectorAll('.cat-brand-mark')].every(i=>i.complete && i.naturalWidth>0)");
  assert.equal(await page("new Set([...document.querySelectorAll('.cat-brand-mark')].map(i=>i.src)).size"),1);
  assert.equal(await page("document.querySelector('.cat-brand-mark').src.includes('CatManga-Selected')"),true);
  const light=()=>color("light",[238,242,251],[22,33,59]);
  await light();await shot("theme-light");
  await click('[aria-label="打开设置"]');await ready("!!document.querySelector('.cm-settings-panel')");
  await click('[aria-label="主题"]');await ready("!!document.querySelector('[role=option]')");
  const option=(label)=>page("[...document.querySelectorAll('[role=option]')].findIndex(e=>e.textContent.trim()==="+JSON.stringify(label)+")");
  await click('[role="option"]',await option("深色"));
  await color("dark",[33,33,33],[236,236,236],"rgb(33, 33, 33)");
  await key("Escape","Escape",27);await ready("!document.querySelector('.cm-settings-panel')");await shot("theme-dark");
  await click('[aria-label="打开设置"]');await click('[aria-label="主题"]');
  await ready("!!document.querySelector('[role=option]')");
  await click('[role="option"]',await option("浅色"));await light();
  await key("Escape","Escape",27);await ready("!document.querySelector('.cm-settings-panel')");
 });
 await test("reader: import visible, zoom, fit, single, double, RTL and resume",async()=>{
  await ready(count(bookButtons)+">=5");
  const match=await page("[...document.querySelectorAll("+JSON.stringify(bookButtons)+")].findIndex(b=>b.getAttribute('aria-label')?.includes('Demo Folder'))");
  assert.ok(match>=0);await click(bookButtons,match);
  await imgReady();await shown();
  await click('[aria-label="下一页"]');await ready("document.querySelector('.cat-page-count')?.textContent.startsWith('2 /')");
  await click('[aria-label="放大"]');await ready("document.querySelector('.cat-zoom-count')?.textContent==='125%'");
  await mouse(630,290);await mouse(630,290);await key("0","Digit0",48);
  await ready("document.querySelector('.cat-zoom-count')?.textContent==='100%'");
  await click('[aria-label="切换阅读模式"]');await ready("document.querySelector('[aria-label=切换阅读模式]')?.textContent?.includes('双页')");await ready(count("[data-controls] img")+">=2");
  await key("Escape","Escape",27);await ready("!!document.querySelector('.cat-shelf-header')");
  const saved=await invoke("get_comic_command",{id:book.id});assert.ok(saved.comic.currentPage>=1);
  await ready(count(bookButtons)+">=5"); const hit=await page("[...document.querySelectorAll("+JSON.stringify(bookButtons)+")].findIndex(b=>b.getAttribute('aria-label')?.includes('Demo Folder'))");
  await click(bookButtons,hit);await imgReady();await shown();
  assert.match(await page("document.querySelector('.cat-page-count')?.textContent"),/^2 /);
  await key("m","KeyM",77);await key("ArrowLeft","ArrowLeft",37);await ready("document.querySelector('.cat-page-count')?.textContent.startsWith('3 /')");
 });
 await test("fullscreen button, native state, Escape retaining reader, F",async()=>{
  await ensureReader(); await openToolbar();
  await click('[aria-label="进入全屏"]'); await ready(state("fullscreen","true")); assert.equal(await native(),true);
  await key("Escape","Escape",27);await ready(state("fullscreen","false"));assert.equal(await native(),false);await imgReady();
  await key("f","KeyF",70);await ready(state("fullscreen","true"));assert.equal(await native(),true);
  await key("Escape","Escape",27);await ready(state("fullscreen","false"));assert.equal(await native(),false);
 });
 await test("immersive: timeout, corner capsule, no hover auto-open, B and center click",async()=>{
  await ensureReader();await hidden();
  await ready("getComputedStyle(document.querySelector('.cat-reader-capsule')).opacity==='1' && getComputedStyle(document.querySelector('.cat-reader-capsule')).transform==='none'");
  const rect=await page("(()=>{const r=document.querySelector('.cat-reader-capsule').getBoundingClientRect();return [r.x,r.y,r.width,r.height,innerWidth-r.right,innerHeight-r.bottom];})()");
  assert.deepEqual(rect.slice(2),[44,32,14,12]);
  await shot("reader-capsule");
  await c("Input.dispatchMouseEvent",{type:"mouseMoved",x:422,y:371});
  await c("Input.dispatchMouseEvent",{type:"mouseMoved",x:rect[0]+22,y:rect[1]+16});
  await delay(250);assert.equal(await page(count(".cat-reader-tray:not(:has([inert])) .cat-reader-glass")),0);
  await openToolbar();
  assert.equal(await page(count(capsule)),0);
  assert.match(await page("document.querySelector('.cat-page-count').textContent"),/^\d+ \/ \d+$/);
  const centerPoint=await page("[innerWidth/2,innerHeight/2]");
  for (const light of [false,true]) {
   // Synthetic print texture over the QA page, below the controls.
   await page(`(() => {const host=document.querySelector('[data-controls]');let bg=document.querySelector('#qa-print');
    if(!bg){bg=document.createElement('div');bg.id='qa-print';host.prepend(bg);}
    bg.style.cssText='position:absolute;inset:0;pointer-events:none;z-index:1;background:repeating-linear-gradient(35deg,'+
    (${light}?'#fff 0 10px,#909090 10px 12px':'#131313 0 10px,#686868 10px 12px')+')';})()`);
   await delay(180);await shot(light?"reader-expanded-light":"reader-expanded-dark");
   for(let i=0;i<4;i++)await mouse(...centerPoint);
   await shown();await delay(180);
   assert.equal(await page("getComputedStyle(document.querySelector('.cat-reader-tray')).opacity"),"1");
   await mouse(...centerPoint);await hidden();await delay(180);
   await shot(light?"reader-capsule-light":"reader-capsule-dark");await openToolbar();
  }
  await page("document.querySelector('#qa-print')?.remove()");
  await shot("reader-expanded");
  await key("b","KeyB",66);await hidden();
  const center=await page("[innerWidth/2,innerHeight/2]");
  await mouse(...center);assert.equal(await page(state("controls","shown")),true,"center click should open");
  await mouse(...center);await hidden();
  await page("document.querySelector('.cat-reader-capsule').focus()");
  await c("Input.dispatchKeyEvent",{type:"keyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13,text:"\r"});
  await c("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
  assert.equal(await page(state("controls","shown")),true,"keyboard must activate the capsule");
 });
 await test("webtoon: scroll, progress, and auto-hidden overlay",async()=>{
  await ensureReader();await openToolbar();
  await click('[aria-label="切换阅读模式"]');
  if(!await page("document.querySelector('[aria-label=切换阅读模式]')?.textContent?.includes('条漫')"))
   await click('[aria-label="切换阅读模式"]');
  await ready("document.querySelector('[aria-label=切换阅读模式]')?.textContent?.includes('条漫')");
  await hidden();
  const initial=await page("document.querySelector('[data-controls] .overflow-y-auto').scrollTop");
  await c("Input.dispatchMouseEvent",{type:"mouseWheel",x:600,y:400,deltaX:0,deltaY:800});
  await ready("document.querySelector('[data-controls] .overflow-y-auto').scrollTop !== "+initial);
  await hidden();
  await key("Escape","Escape",27);await ready("!!document.querySelector('.cat-shelf-header')");
 });
 await test("WebDAV: authenticated listing, download, image-folder recognition",async()=>{
  const bytes=await readFile(join(fixture,"Demo Folder","1.png"));
  let badCover=true;
  const server=createServer((q,r)=>{
   if(q.headers.authorization!=="Basic "+Buffer.from("qa:fake-pass").toString("base64")){r.writeHead(401);r.end();return;}
   if(q.method==="GET"){r.writeHead(200,{"Content-Type":"image/png"});r.end(badCover ? Buffer.from("Unreadable cover") : bytes);return;}
   if(q.method!=="PROPFIND"){r.writeHead(405);r.end();return;}
   q.resume();
   const paths=q.url==="/dav/"?[["/dav/",true],["/dav/QA%20Remote/",true]]:[["/dav/QA%20Remote/",true],["/dav/QA%20Remote/2.png",false],["/dav/QA%20Remote/1.png",false]];
   r.writeHead(207,{"Content-Type":"application/xml"});r.end('<D:multistatus xmlns:D="DAV:">'+paths.map(([p,d])=>'<D:response><D:href>'+p+'</D:href><D:propstat><D:prop><D:resourcetype>'+(d?'<D:collection/>':'')+'</D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>').join('')+'</D:multistatus>');
  });
  await new Promise((resolve,reject)=>{server.on("error",reject);server.listen(0,"127.0.0.1",resolve);});
  try{
   const address="http://127.0.0.1:"+server.address().port+"/dav/";
   await assert.rejects(invoke("scan_dav_source",{address,username:"qa",password:"wrong"}));
   const books=await invoke("scan_dav_source",{address,username:"qa",password:"fake-pass"});
   assert.equal(books.length,1);assert.equal(books[0].format,"folder");
   const downloadRoot=join(db,"WebDAV Books");
   const before=await readdir(downloadRoot).catch(error=>{if(error.code==="ENOENT")return [];throw error;});
   await assert.rejects(invoke("import_dav_book",{id:books[0].id}));
   assert.deepEqual((await readdir(downloadRoot)).sort(),before.sort());
   badCover=false;
   const id=await invoke("import_dav_book",{id:books[0].id});
   const {comic}=await invoke("get_comic_command",{id});assert.equal(comic.pageCount,2);
  }finally{await new Promise(resolve=>server.close(resolve));}
 });
 await test("network dialog: SMB inputs, WebDAV switching and Escape",async()=>{
  await ready("!!document.querySelector('.cat-shelf-header')");
  const n=await page("[...document.querySelectorAll('button')].findIndex(b=>b.textContent.trim()==='网络书库')");
  assert.ok(n>=0);await click("button",n);
  await ready("!!document.querySelector('dialog[open] .cat-network')");
  assert.equal(await page("document.querySelector('.cat-network [role=combobox]')?.textContent?.trim()"),"SMB");
  assert.equal(await page("document.querySelectorAll('.cat-network input[type=password]').length"),0);
  await click(".cat-network [role=combobox]");
  await ready("!!document.querySelector('[role=listbox]')");
  await click("[role=option]",1);
  await ready("!!document.querySelector('.cat-network input[type=password]')");
  await key("Escape","Escape",27);await ready("!document.querySelector('dialog[open] .cat-network')");
 });
 await test("9000-page CBZ opens and resumes at its last page",async()=>{
  const x=await invoke("add_comic",{request:{path:join(db,"..","Large QA.cbz")}});
  assert.equal(x.pageCount,9000);
  const start=performance.now();
  const info=await invoke("get_comic_command",{id:x.id});
  console.log("LARGE_QA",JSON.stringify({pages:x.pageCount,openResponseBytes:Buffer.byteLength(JSON.stringify(info)),commandRoundTripMs:performance.now()-start}));
  assert.equal("pages" in info,false);
  await invoke("update_reading_progress",{comicId:x.id,currentPage:8999});
  await page("location.reload()");
  await ready(count('button[aria-label*="Large QA"]')+">0");
  await click('button[aria-label*="Large QA"]');
  await imgReady();
  await ready("document.querySelector('.cat-page-count')?.textContent.trim()==='9000 / 9000'");
  await key("Escape","Escape",27);await ready("!!document.querySelector('.cat-shelf-header')");
 });
 await test("remove from test library without deleting source",async()=>{
  for(const x of list.slice(0,2))await stat(x.filePath);
  await invoke("remove_comics",{comicIds:list.slice(0,2).map(x=>x.id)});
  for(const x of list.slice(0,2))await stat(x.filePath);
 });
}finally{ws.close();const {writeFile}=await import("node:fs/promises");await writeFile(join(db,"results.json"),JSON.stringify(report,null,2));}
if(report.some(i=>!i.ok))process.exitCode=1;
