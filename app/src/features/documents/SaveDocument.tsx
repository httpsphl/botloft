// "Save" for a document (spec 48.6): a web page or a PDF, where the owner
// picks. Without Edge or Chrome on the computer, the PDF says so and points
// to the web page.

import { Download, FileCode, FileText, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import { RpcError } from "../../lib/api";
import { useApi, useHost } from "../../store/context";
import { Menu } from "../../ui/Menu";
import { notifyError } from "../../ui/toast";
import { type Saved, type SaveFormat, saveDocument } from "./save";

export function SaveDocument({ saved }: { saved: Saved }) {
  const t = useT().documents;
  const api = useApi();
  const host = useHost();
  const [busy, setBusy] = useState(false);

  const save = async (format: SaveFormat) => {
    setBusy(true);
    try {
      await saveDocument(api, host, saved, format);
    } catch (failure) {
      const noBrowser = failure instanceof RpcError && failure.reason === "no_browser";
      notifyError(t.saveFailed, noBrowser ? new Error(t.noBrowser) : failure);
    } finally {
      setBusy(false);
    }
  };

  const items = [
    { label: t.asPdf, icon: FileText, disabled: busy, onSelect: () => void save("pdf") },
    { label: t.asHtml, icon: FileCode, disabled: busy, onSelect: () => void save("html") },
  ];
  return (
    <Menu
      label={busy ? t.saving : t.save}
      icon={busy ? LoaderCircle : Download}
      items={items}
      text={busy ? t.saving : t.save}
      quiet
    />
  );
}
