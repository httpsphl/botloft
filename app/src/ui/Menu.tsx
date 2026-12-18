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
  /** A few quiet words at the end of the row: what is new there. Muted, whatever the row. */
  note?: string;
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
  return items.map(({ label, id, icon: Icon, danger, disabled, checked, note, onSelect }) => (
    <button
      key={id ?? label}
      type="button"
      {...(checked === undefined
        ? { role: "menuitem" }
        : { role: "menuitemradio", "aria-checked": checked })}
      disabled={disabled}
      // For whoever hears the row: "Files, 2 new files".
      aria-label={note ? `${label}, ${note}` : undefined}
      onClick={() => {
        onPick();
        onSelect();
      }}
      className={`h-8 whitespace-nowrap ${POPOVER_ITEM} ${danger ? "text-danger" : "text-ink"}`}
    >
      {Icon && <Icon aria-hidden size={14} />}
      {/* Without an icon the mark leads the row; with one it closes it. */}
      {checked !== undefined && !Icon && (
        <Check aria-hidden size={14} className={checked ? "" : "invisible"} />
      )}
      {label}
      {(note || (Icon && checked)) && (
        <span className="ml-auto flex items-center gap-2 pl-4 text-muted text-xs">
          {note}
          {Icon && checked && <Check aria-hidden size={14} className="text-ink" />}
        </span>
      )}
    </button>
  ));
}

/** What a menu's button needs, whatever it looks like. */
export interface MenuButton {
  "aria-haspopup": "menu";
  "aria-expanded": boolean;
  onClick(): void;
  onKeyDown(event: KeyboardEvent<HTMLElement>): void;
}

/** A button that opens a short list of actions. */
export function Menu({
  label,
  icon,
  items,
  text,
  quiet = false,
  raised = false,
  beside = false,
  trigger,
}: {
  label: string;
  icon: LucideIcon;
  items: MenuItem[];
  /** Words beside the icon, on a primary button; without them, the icon alone. */
  text?: ReactNode;
  /** With `text`, a small quiet button instead (a header's current choice). */
  quiet?: boolean;
  /** The quiet button stands out: what it chooses is on screen (an open panel). */
  raised?: boolean;
  /** Opens to the right of the button, not under it (the rail). */
  beside?: boolean;
  /** Another look for the button, with what makes it the menu's. */
  trigger?: (button: MenuButton) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pop = usePresence(open);
  const root = useRef<HTMLDivElement>(null);

  useDismiss(
    open,
    root,
    useCallback((by: "escape" | "outside") => {
      // Escape with the keyboard in the list: it goes back to the button,
      // not to nowhere. A press outside takes it where it lands.
      if (
        by === "escape" &&
        root.current?.querySelector('[role="menu"]')?.contains(document.activeElement)
      ) {
        root.current.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus();
      }
      setOpen(false);
    }, []),
  );

  // On the button of the open list, the arrows walk into it.
  const intoList = (event: KeyboardEvent<HTMLElement>) => {
    if (!open || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) {
      return;
    }
    const rows = root.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)');
    event.preventDefault();
    rows?.[event.key === "ArrowDown" ? 0 : rows.length - 1]?.focus();
  };

  const button: MenuButton = {
    "aria-haspopup": "menu",
    "aria-expanded": open,
    onClick: () => setOpen(!open),
    onKeyDown: intoList,
  };

  return (
    <div ref={root} className="relative">
      {trigger ? (
        trigger(button)
      ) : text ? (
        <Button
          variant={quiet ? (raised ? "secondary" : "ghost") : "primary"}
          {...(quiet ? { size: "sm" as const, "aria-label": label, title: label } : {})}
          icon={icon}
          {...button}
        >
          {text}
        </Button>
      ) : (
        <Button variant="ghost" icon={icon} label={label} {...button} />
      )}
      {pop.shown && (
        <div
          data-leaving={pop.leaving || undefined}
          inert={pop.leaving || undefined}
          role="menu"
          onKeyDown={menuKeys}
          className={`absolute min-w-60 ${
            beside
              ? "top-0 left-full ml-2 origin-top-left"
              : "top-full right-0 mt-1 origin-top-right"
          } ${POPOVER}`}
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
