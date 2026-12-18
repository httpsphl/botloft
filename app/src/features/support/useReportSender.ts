// The sender for a report box inside the app, over the app's own connection.

import { useCallback } from "react";
import type { SupportKind } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { reportSender, type SendReport } from "./send";

/** The sender for the app's own connection, for a box inside the app. */
export function useReportSender(kind: SupportKind): SendReport {
  const api = useApi();
  return useCallback<SendReport>(
    (note, details) => reportSender(api, kind)(note, details),
    [api, kind],
  );
}
