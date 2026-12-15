import { Check, type LucideIcon } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useCallback, useRef, useState } from "react";
import { Button } from "./Button";
import { usePresence } from "./presence";
import { POPOVER, POPOVER_ITEM } from "./surface";
import { useDismiss } from "./useDismiss";

export interface MenuItem {
  label: string;
  /** Tells apart items with the same words (two untitled conversations). */
  id?: string;
  icon?: LucideIcon;
  danger?: boolean;
  disabled?: boolean;
  /** Makes the item one of a set of choices, marked when chosen. */
  checked?: boolean;
  onSelect(): void;
}

/** The arrow keys, Home and End walk the items of the menu they are pressed in. */
export function menuKeys(event: KeyboardEvent<HTMLElement>): void {
  const items = [
    ...event.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)'),
  ];
  const last = items.length - 1;
  const at = items.indexOf(document.activeElement as HTMLElement);
  let next: number;
  switch (event.key) {
    case "ArrowDown":
      next = at >= last ? 0 : at + 1;
      break;
    case "ArrowUp":
      next = at <= 0 ? last : at - 1;
      break;
    case "Home":
      next = 0;
      break;
    case "End":
      next = last;
      break;
    default:
      return;
  }
  event.preventDefault();
  items[next]?.focus();
}

/** The rows of a menu. `onPick` runs first: it closes the menu. */
export function MenuItems({ items, onPick }: { items: MenuItem[]; onPick(): void }) {
  return items.map(({ label, id, icon: Icon, danger, disabled, checked, onSelect }) => (
    <button
      key={id ?? label}
      type="button"
      {...(checked === undefined
        ? { role: "menuitem" }
        : { role: "menuitemradio", "aria-checked": checked })}
      disabled={disabled}
      onClick={() => {
        onPick();
        onSelect();
      }}
      className={`h-8 whitespace-nowrap ${POPOVER_ITEM} ${danger ? "text-danger" : "text-ink"}`}
    >
      {Icon && <Icon aria-hidden size={14} />}
      {checked !== undefined && (
        <Check aria-hidden size={14} className={checked ? "" : "invisible"} />
      )}
      {label}
    </button>
  ));
}

/** A button that opens a short list of actions. */
export function Menu({
  label,
  icon,
  items,
  text,
  quiet = false,
}: {
  label: string;
  icon: LucideIcon;
  items: MenuItem[];
  /** Words beside the icon, on a primary button; without them, the icon alone. */
  text?: ReactNode;
  /** With `text`, a small quiet button instead (a header's current choice). */
  quiet?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const pop = usePresence(open);
  const root = useRef<HTMLDivElement>(null);

  useDismiss(
    open,
    root,
    useCallback(() => setOpen(false), []),
  );

  return (
    <div ref={root} className="relative">
      {text ? (
        <Button
          variant={quiet ? "ghost" : "primary"}
          {...(quiet ? { size: "sm" as const, "aria-label": label } : {})}
          icon={icon}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {text}
        </Button>
      ) : (
        <Button
          variant="ghost"
          icon={icon}
          label={label}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        />
      )}
      {pop.shown && (
        <div
          data-leaving={pop.leaving || undefined}
          inert={pop.leaving || undefined}
          role="menu"
          onKeyDown={menuKeys}
          className={`absolute top-full right-0 mt-1 min-w-60 origin-top-right ${POPOVER}`}
        >
          <MenuItems
            items={items}
            onPick={() => {
              setOpen(false);
              // The chosen item goes with the list: the keyboard goes back to
              // the button, where a dialog the item opens returns it.
              root.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus();
            }}
          />
        </div>
      )}
    </div>
  );
}
