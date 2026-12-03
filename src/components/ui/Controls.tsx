import {forwardRef, type ButtonHTMLAttributes} from "react";
import * as Select from "@radix-ui/react-select";
import {Check, ChevronDown} from "lucide-react";

type ActionProps = ButtonHTMLAttributes<HTMLButtonElement> & {tone?:"plain"|"primary"|"quiet"|"icon"};
export const Action=forwardRef<HTMLButtonElement,ActionProps>(function Action({tone="plain",type="button",className="",...props},ref){
 return <button ref={ref} type={type} className={"cm-control cm-action "+className} data-tone={tone} {...props}/>;
});
export type ChoiceItem={value:string,label:string,disabled?:boolean};
interface ChoiceProps {
 label:string;value:string;items:readonly ChoiceItem[];onChange:(value:string)=>void;
 className?:string;disabled?:boolean;placeholder?:string;inline?:boolean;
}
export function Choice({label,value,items,onChange,className="",disabled,placeholder,inline=false}:ChoiceProps){
 const menu=<Select.Content className="cm-choice-menu" position="popper" sideOffset={6} align="start" collisionPadding={10}>
  <Select.Viewport className="cm-choice-list">
   {items.map(i=><Select.Item key={i.value} value={i.value} disabled={i.disabled} className="cm-choice-item">
    <Select.ItemIndicator className="cm-choice-check"><Check size={15} aria-hidden="true"/></Select.ItemIndicator>
    <Select.ItemText>{i.label}</Select.ItemText>
   </Select.Item>)}
  </Select.Viewport>
 </Select.Content>;
 return <Select.Root value={value} onValueChange={onChange} disabled={disabled}>
  <Select.Trigger aria-label={label} className={"cm-control cm-choice "+className}>
   <Select.Value placeholder={placeholder}/><Select.Icon asChild><ChevronDown size={15} aria-hidden="true"/></Select.Icon>
  </Select.Trigger>
  {inline?menu:<Select.Portal>{menu}</Select.Portal>}
 </Select.Root>;
}
