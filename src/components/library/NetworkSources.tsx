import {useState} from "react";
import {invoke} from "@tauri-apps/api/core";
import {Modal} from "glisse";
import {Action,Choice} from "../ui/Controls";
type Card={id:number,title:string,format:string};
export function NetworkSources({importPaths,collectionId,onImported}:{importPaths:(paths:string[])=>Promise<void>,collectionId?:number,onImported:()=>Promise<void>}) {
 const [open,setOpen]=useState(false),[kind,setKind]=useState("smb"),[address,setAddress]=useState(""),[username,setUsername]=useState(""),[password,setPassword]=useState(""),[cards,setCards]=useState<Card[]>([]),[busy,setBusy]=useState(false),[note,setNote]=useState("");
 async function scan(e:React.FormEvent){
  e.preventDefault();setBusy(true);setNote("");setCards([]);
  try {
   if(kind==="smb"){
    const path=address.trim().replace(/^smb:\/\//i,"//").split("/").join("\\");
    if(!/^\\\\[^\\]+\\[^\\]+/.test(path))throw "请输入 Windows 共享路径，包含服务器和共享名。";
    const paths=await invoke<string[]>("scan_source",{path});if(!paths.length)throw "这个共享路径没有识别到漫画。";
    await importPaths(paths);setOpen(false);
   }else{
    if(/^http:\/\//i.test(address)&&password&&!window.confirm("HTTP 不加密密码。确认这是你信任的局域网，再继续？"))return;
    const next=await invoke<Card[]>("scan_dav_source",{address:address.trim(),username,password});
    setCards(next);if(!next.length)setNote("没有找到可读漫画。");
   }
  }catch(e){setNote(String(e));}finally{setBusy(false);setPassword("");}
 }
 async function download(card:Card){
   setBusy(true);setNote("正在把这一本保存到本地离线书库…");
   try{await invoke<number>("import_dav_book",{id:card.id,collectionId});setCards(x=>x.filter(c=>c.id!==card.id));setNote("下载完成，已添加到书架。");await onImported();}
   catch(e){setNote("导入失败，可再次点击下载重试："+String(e));}finally{setBusy(false);}
 }
 return <>
  <Action onClick={()=>setOpen(true)}>网络书库</Action>
  <Modal open={open} onOpenChange={setOpen} title="网络书库">
   <Modal.Header>网络书库</Modal.Header>
   <Modal.Body>
    <form className="cat-network" onSubmit={scan}>
     <label>协议 <Choice inline label="协议" value={kind} items={[{value:"smb",label:"SMB"},{value:"dav",label:"WebDAV"}]} onChange={k=>{setKind(k);setAddress("");setNote("");setCards([]);}}/></label>
     <label>地址 <input className="cm-control" required autoComplete="off" placeholder={kind==="smb"?"\\\\NAS\\漫画":"https://nas.example/dav/"} value={address} onChange={e=>setAddress(e.target.value)}/></label>
     {kind==="dav"?<><label>用户名 <input className="cm-control" value={username} onChange={e=>setUsername(e.target.value)}/></label><label>密码 <input className="cm-control" type="password" value={password} onChange={e=>setPassword(e.target.value)}/></label><small>选一本下载到本地后阅读。账号只在本次运行中使用。</small></>:<small>使用 Windows 已登录的共享账号，不需要在这里输入密码。</small>}
     <Action type="submit" tone="primary" disabled={busy}>{busy?"处理中…":"扫描书库"}</Action>
     {note&&<p role="status">{note}</p>}
    </form>
    {!!cards.length&&<ul className="cat-network-list">{cards.map(c=><li key={c.id}><span title={c.title}>{c.title}</span><Action disabled={busy} onClick={()=>void download(c)}>下载到书架</Action></li>)}</ul>}
   </Modal.Body>
  </Modal>
 </>;
}
