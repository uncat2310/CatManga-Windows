import {FolderOpen, Plus, Search} from "lucide-react";
import {Action} from "../ui/Controls";

export function EmptyState({onAddFiles,onAddFolder,onClear}:{onAddFiles:()=>void;onAddFolder:()=>void;onClear?:()=>void}){
 return <div className="cm-empty">
  {onClear?<Search aria-hidden="true"/>:<FolderOpen aria-hidden="true"/>}
  <h3>{onClear?"没有匹配的漫画":"书架还没有漫画"}</h3>
  <p>{onClear?"换个关键词，或清除搜索。":"添加漫画文件，或选择一个包含多本漫画的目录。"}</p>
  <div className="cm-empty-actions">
   {onClear?<Action onClick={onClear}>清除搜索</Action>:<>
    <Action tone="primary" onClick={onAddFolder}><FolderOpen aria-hidden="true"/>添加目录</Action>
    <Action onClick={onAddFiles}><Plus aria-hidden="true"/>添加文件</Action>
   </>}
  </div>
 </div>;
}
