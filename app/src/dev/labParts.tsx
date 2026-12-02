// The lab's own small parts (MascotLab.tsx, ToyLab.tsx): a titled row and
// a row of buttons to pick from. Dev only: nothing here reaches the owner.

import type { ReactNode } from "react";

export function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ display: "grid", gap: 12 }}>
      <h2 style={{ fontFamily: "monospace", fontSize: 13, opacity: 0.6 }}>{title}</h2>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 28 }}>
        {children}
      </div>
    </section>
  );
}

export function Pick<T extends string>({
  all,
  now,
  set,
}: {
  all: readonly T[];
  now: T | null;
  set: (value: T) => void;
}) {
  return (
    <div style={{ display: "flex", gap: 6 }}>
      {all.map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => set(value)}
          style={{
            fontFamily: "monospace",
            fontSize: 12,
            padding: "4px 10px",
            borderRadius: 8,
            border: "1px solid var(--line-strong)",
            background: value === now ? "var(--accent)" : "var(--panel)",
            color: value === now ? "#fff" : "var(--ink)",
          }}
        >
          {value}
        </button>
      ))}
    </div>
  );
}
