import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown, X } from "lucide-react";

type ActionProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: "plain" | "primary" | "quiet" | "icon" | "danger";
};

export const Action = forwardRef<HTMLButtonElement, ActionProps>(function Action(
  { tone = "plain", type = "button", className = "", ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={"cm-control cm-action " + className}
      data-tone={tone}
      {...props}
    />
  );
});

export type ChoiceItem = { value: string; label: string; disabled?: boolean };

interface ChoiceProps {
  label: string;
  value: string;
  items: readonly ChoiceItem[];
  onChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
  placeholder?: string;
  inline?: boolean;
}

export function Choice({
  label,
  value,
  items,
  onChange,
  className = "",
  disabled,
  placeholder,
  inline = false,
}: ChoiceProps) {
  const menu = (
    <Select.Content
      className="cm-choice-menu"
      position="popper"
      sideOffset={6}
      align="start"
      collisionPadding={10}
    >
      <Select.Viewport className="cm-choice-list">
        {items.map((item) => (
          <Select.Item
            key={item.value}
            value={item.value}
            disabled={item.disabled}
            className="cm-choice-item"
          >
            <Select.ItemIndicator className="cm-choice-check">
              <Check size={15} aria-hidden="true" />
            </Select.ItemIndicator>
            <Select.ItemText>{item.label}</Select.ItemText>
          </Select.Item>
        ))}
      </Select.Viewport>
    </Select.Content>
  );

  return (
    <Select.Root value={value} onValueChange={onChange} disabled={disabled}>
      <Select.Trigger aria-label={label} className={"cm-control cm-choice " + className}>
        <Select.Value placeholder={placeholder} />
        <Select.Icon asChild>
          <ChevronDown size={15} aria-hidden="true" />
        </Select.Icon>
      </Select.Trigger>
      {inline ? menu : <Select.Portal>{menu}</Select.Portal>}
    </Select.Root>
  );
}

interface NativeDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  titleId: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

export function NativeDialog({
  open,
  onClose,
  title,
  titleId,
  children,
  footer,
  className = "",
}: NativeDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      onClose();
    };
    dialog.addEventListener("close", handleClose);

    // Fallback light-dismiss when native closedby="any" is not supported.
    if (typeof HTMLDialogElement !== "undefined" && !("closedBy" in HTMLDialogElement.prototype)) {
      const isOutside = (event: PointerEvent) => {
        const rect = dialog.getBoundingClientRect();
        return (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        );
      };
      let pressedOutside = false;
      const onDown = (event: PointerEvent) => {
        pressedOutside = isOutside(event);
      };
      const onUp = (event: PointerEvent) => {
        if (pressedOutside && isOutside(event)) dialog.close();
      };
      dialog.addEventListener("pointerdown", onDown);
      dialog.addEventListener("pointerup", onUp);
      return () => {
        dialog.removeEventListener("close", handleClose);
        dialog.removeEventListener("pointerdown", onDown);
        dialog.removeEventListener("pointerup", onUp);
      };
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
    };
  }, [onClose]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      className={"cm-dialog " + className}
      aria-labelledby={titleId}
      {...({ closedby: "any" } as Record<string, string>)}
    >
      <div className="cm-dialog-header">
        <h1 id={titleId}>{title}</h1>
        <Action tone="icon" onClick={onClose} aria-label={`关闭${title}`}>
          <X aria-hidden="true" />
        </Action>
      </div>
      <div className="cm-dialog-body">{children}</div>
      {footer && <div className="cm-dialog-footer">{footer}</div>}
    </dialog>
  );
}
