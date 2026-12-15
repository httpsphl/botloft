import { type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";

export interface Tab<T extends string> {
  id: T;
  label: string;
}

/**
 * A row of tabs; the panels are the caller's, labelled by `tabId(id)`. The
 * accent line under the selected tab slides to the next one. A row wider
 * than the window scrolls sideways, and the selected tab comes into view.
 */
export function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
}: {
  label: string;
  tabs: Tab<T>[];
  value: T;
  onChange(value: T): void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [line, setLine] = useState<{ left: number; width: number } | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measured when the selection or the tabs change
  useLayoutEffect(() => {
    const row = list.current;
    const measure = () => {
      const selected = row?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (selected) {
        setLine({ left: selected.offsetLeft + 4, width: selected.offsetWidth - 8 });
      }
    };
    measure();
    // jsdom has no scrollIntoView.
    row
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    // The tabs change width after the first measure when the app's font
    // arrives, or the window's text size changes: the line follows them.
    if (!row || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    for (const tab of row.querySelectorAll('[role="tab"]')) watch.observe(tab);
    return () => watch.disconnect();
  }, [value, tabs]);

  // The tablist pattern: arrows move between the tabs (wrapping), Home and
  // End jump to the ends, and focus follows the selection.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const to = tabStep(
      event.key,
      tabs.findIndex((tab) => tab.id === value),
      tabs.length,
    );
    const next = tabs[to];
    if (!next) {
      return;
    }
    event.preventDefault();
    onChange(next.id);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus();
  };

  return (
    <div
      ref={list}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="relative flex h-9 shrink-0 gap-1 overflow-x-auto overflow-y-hidden border-line border-b px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((tab) => {
        const selected = tab.id === value;
        return (
          <button
            key={tab.id}
            id={tabId(tab.id)}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={`shrink-0 whitespace-nowrap px-2.5 font-medium text-sm transition-colors ${selected ? "text-ink" : "text-muted hover:text-ink"}`}
          >
            {tab.label}
          </button>
        );
      })}
      {line && (
        <span
          aria-hidden
          // A transform, not left and width: it moves without laying the row out again.
          className="absolute bottom-0 left-0 h-0.5 w-px origin-left bg-accent transition-transform duration-(--dur-slow) ease-(--ease-out)"
          style={{ transform: `translateX(${line.left}px) scaleX(${line.width})` }}
        />
      )}
    </div>
  );
}

/**
 * Where a key moves from tab `at` of `count`: the arrows along the row (or
 * the column, when `vertical`) wrap at the ends, Home and End jump to them.
 * -1 for any other key.
 */
export function tabStep(key: string, at: number, count: number, vertical = false): number {
  const last = count - 1;
  if (key === (vertical ? "ArrowDown" : "ArrowRight")) {
    return at >= last ? 0 : at + 1;
  }
  if (key === (vertical ? "ArrowUp" : "ArrowLeft")) {
    return at <= 0 ? last : at - 1;
  }
  return key === "Home" ? 0 : key === "End" ? last : -1;
}

export function tabId(id: string): string {
  return `tab-${id}`;
}
