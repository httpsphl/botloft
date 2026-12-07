// The tabs along the bottom of the phone (spec 28.7), where a thumb reaches.

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
  /** A count or a dot beside the label. */
  mark?: ReactNode;
}

export function TabBar<T extends string>({
  tabs,
  on,
  pick,
  label,
}: {
  tabs: TabItem<T>[];
  on: T;
  pick(tab: T): void;
  label: string;
}) {
  return (
    <nav className="phone-tabbar fixed inset-x-0 bottom-0 z-20 border-line border-t bg-panel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div role="tablist" aria-label={label} className="mx-auto flex max-w-md">
        {tabs.map(({ id, label: name, icon: Icon, mark }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={on === id}
            onClick={() => pick(id)}
            className={`relative flex h-16 flex-1 flex-col items-center justify-center gap-1 font-medium text-xs ${on === id ? "text-ink" : "text-muted"}`}
          >
            <Icon aria-hidden size={22} strokeWidth={on === id ? 2.4 : 1.9} />
            <span className="inline-flex items-center gap-1">
              {name}
              {mark}
            </span>
          </button>
        ))}
      </div>
    </nav>
  );
}
