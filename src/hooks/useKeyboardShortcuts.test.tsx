import {fireEvent, render, screen} from "@testing-library/react";
import {expect, test, vi} from "vitest";
import {useKeyboardShortcuts} from "./useKeyboardShortcuts";
function Controls({keyActions}:{keyActions:Record<string,()=>void>}){
  useKeyboardShortcuts(keyActions);
  return <><button>reader-control</button><input aria-label="page-entry"/><div role="slider" tabIndex={0}>seek</div></>;
}
test("fullscreen and Escape remain active with a reader button focused",()=>{
  const fullscreen=vi.fn(),back=vi.fn(),activate=vi.fn();
  render(<Controls keyActions={{f:fullscreen,Escape:back," ":activate}}/>);
  const button=screen.getByRole("button",{name:"reader-control"});
  button.focus();
  fireEvent.keyDown(button,{key:"f"});
  fireEvent.keyDown(button,{key:"Escape"});
  fireEvent.keyDown(button,{key:" "});
  expect(fullscreen).toHaveBeenCalledTimes(1);
  expect(back).toHaveBeenCalledTimes(1);
  expect(activate).not.toHaveBeenCalled();
});
test("form and slider input are not stolen; Ctrl+F does not enter fullscreen",()=>{
  const fullscreen=vi.fn(),next=vi.fn();
  render(<Controls keyActions={{f:fullscreen,ArrowRight:next}}/>);
  fireEvent.keyDown(screen.getByRole("textbox"),{key:"f"});
  fireEvent.keyDown(screen.getByRole("slider"),{key:"ArrowRight"});
  fireEvent.keyDown(screen.getByRole("button"),{key:"f",ctrlKey:true});
  expect(fullscreen).not.toHaveBeenCalled();
  expect(next).not.toHaveBeenCalled();
});
