// "Needs you" on the home: another computer of the account asks for the key
// of the copies (spec 47.4). Its screen shows a code; the owner approves here
// only if it was them and the codes match, or says it was not them.

import { MonitorUp } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import type { CloudKeyRequest } from "../../lib/protocol.gen";
import { isFromTheAccount, noneOn } from "../../lib/rpcErrors";
import { useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { LoadError } from "../../ui/LoadError";
import { attempt } from "../../ui/toast";
import { spaced } from "../account/KeyAsk";
import { usePendingCards } from "./pending";

export function KeyRequests() {
  const t = useT().home.keyRequest;
  const api = useApi();
  // Signed out, no cloud or no internet: nothing to show. The event brings
  // any request in once the account answers again.
  const read = useRead<CloudKeyRequest[]>(
    () => api.call("cloud.key_requests").then((listed) => listed.requests),
    [],
    { none: noneOn([], isFromTheAccount) },
  );
  const { value, set } = read;
  const requests = value ?? [];
  // While what waits cannot be read either, its notice is the one shown.
  const cards = usePendingCards();
  const cardsFailed = cards.requests === null && cards.error !== null;

  useEffect(
    () =>
      api.subscribe((event) => {
        if (event.name === "cloud.key_requests") {
          set(event.params.requests);
        }
      }),
    [api, set],
  );

  if (value === null && read.error !== null) {
    if (cardsFailed) {
      return null;
    }
    return (
      <div className="mb-6">
        <LoadError title={t.loadFailed} error={read.error} onRetry={read.retry} />
      </div>
    );
  }
  if (requests.length === 0) {
    return null;
  }
  return (
    <ul className="mb-6 flex flex-col gap-3">
      {requests.map((request) => (
        <KeyRequestEntry
          key={request.id}
          request={request}
          onDone={() => set((now) => (now ?? []).filter((each) => each.id !== request.id))}
        />
      ))}
    </ul>
  );
}

function KeyRequestEntry({ request, onDone }: { request: CloudKeyRequest; onDone(): void }) {
  const t = useT().home.keyRequest;
  const api = useApi();
  const [busy, setBusy] = useState(false);

  const answer = async (method: "cloud.key_approve" | "cloud.key_refuse") => {
    setBusy(true);
    const done = await attempt(t.failed, () => api.call(method, { id: request.id }));
    setBusy(false);
    if (done) onDone();
  };

  return (
    <li className="flex flex-col gap-2 rounded-xl bg-bubble px-4 py-3">
      <p className="flex items-center gap-2 font-medium text-sm">
        <MonitorUp aria-hidden size={15} className="text-warn" />
        {t.title(request.device)}
      </p>
      <p className="text-ink-soft text-sm">{t.body}</p>
      <p className="font-mono font-semibold text-xl tracking-widest">{spaced(request.code)}</p>
      <div className="flex gap-2">
        <Button variant="primary" disabled={busy} onClick={() => void answer("cloud.key_approve")}>
          {t.approve}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => void answer("cloud.key_refuse")}>
          {t.refuse}
        </Button>
      </div>
    </li>
  );
}
