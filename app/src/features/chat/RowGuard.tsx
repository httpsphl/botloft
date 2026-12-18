// Each row of the chat on its own (spec 15.3): one that breaks while drawn
// shows a quiet line in its place, with nothing of what it held, and the
// other rows stay. No "try again": the same item would break again.

import type { ReactNode } from "react";
import { useT } from "../../i18n";
import { ErrorBoundary } from "../../ui/ErrorBoundary";
import type { Row } from "./rows";

function RowCrashed() {
  const t = useT();
  return (
    <li className="flex justify-center">
      <span className="text-muted text-xs">{t.shell.crash.message}</span>
    </li>
  );
}

const rowCrashed = () => <RowCrashed />;

/** One row, keyed as the row is. */
export function guardRow(key: string, row: ReactNode): ReactNode {
  return (
    <ErrorBoundary key={key} layer="row" fallback={rowCrashed}>
      {row}
    </ErrorBoundary>
  );
}

/** Every row, each drawn by `draw` inside its own boundary. */
export function guardRows(rows: Row[], draw: (row: Row, index: number) => ReactNode): ReactNode[] {
  return rows.map((row, index) => guardRow(row.key, draw(row, index)));
}
