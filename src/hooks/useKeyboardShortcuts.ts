import { useEffect } from "react";

interface ShortcutMap {
  [key: string]: () => void;
}

export function useKeyboardShortcuts(shortcuts: ShortcutMap, enabled = true) {
  useEffect(() => {
    if (!enabled) return;

    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.key !== "Escape" && shouldIgnoreShortcut(e.target, e.key))) return;

      const key = e.key;
      const modifiers: string[] = [];
      if (e.metaKey) modifiers.push("meta");
      if (e.ctrlKey) modifiers.push("ctrl");
      if (e.altKey) modifiers.push("alt");
      if (e.shiftKey) modifiers.push("shift");

      const combo = [...modifiers, key].join("+");
      const action = shortcuts[combo] || (!e.ctrlKey && !e.altKey && !e.metaKey ? shortcuts[key] : undefined);
      if (action) {
        e.preventDefault();
        action();
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [shortcuts, enabled]);
}

function shouldIgnoreShortcut(target: EventTarget | null, key: string) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest("input, textarea, select, [role='slider'], [role='combobox'], [contenteditable='true'], [role='textbox']")) return true;
  return (key === " " || key === "Enter") && Boolean(target.closest("button"));
}
