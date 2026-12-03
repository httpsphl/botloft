// "Needs you" on the home: another computer of the account asks for the key
// of the copies (spec 47.4). Its screen shows a code; the owner approves here
// only if it was them and the codes match, or says it was not them.

import { MonitorUp } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import type { CloudKeyRequest } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { attempt } from "../../ui/toast";
import { spaced } from "../account/KeyAsk";

export function KeyRequests() {
  const api = useApi();
  const [requests, setRequests] = useState<CloudKeyRequest[]>([]);

  useEffect(() => {
    let live = true;
    api
      .call("cloud.key_requests")
      .then((listed) => {
        if (live) setRequests(listed.requests);
      })
      // Signed out, or no cloud: nothing to show.
      .catch(() => null);
    const off = api.subscribe((event) => {
      if (event.name === "cloud.key_requests") {
        setRequests(event.params.requests);
      }
    });
    return () => {
      live = false;
      off();
    };
  }, [api]);

  if (requests.length === 0) {
    return null;
  }
  return (
    <ul className="mb-6 flex flex-col gap-3">
      {requests.map((request) => (
        <KeyRequestEntry
          key={request.id}
          request={request}
          onDone={() => setRequests((now) => now.filter((each) => each.id !== request.id))}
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
