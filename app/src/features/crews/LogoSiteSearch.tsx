import { Globe } from "lucide-react";
import { type KeyboardEvent, useState } from "react";
import { useT } from "../../i18n";
import type { LogoCandidate, LogoImage } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { LogoFileError, logoError, logoFromCandidate } from "./logoFile";

type Search =
  | { kind: "idle" }
  | { kind: "searching" }
  | { kind: "found"; candidates: LogoCandidate[] }
  | { kind: "failed"; message: string };

/**
 * Looks for the logo on the company's website (spec 43.4): the address,
 * then the pictures the site shows as its icon, biggest first, to pick one.
 */
export function LogoSiteSearch({
  onPick,
}: {
  onPick(picked: { image: LogoImage; url: string }): void;
}) {
  const words = useT().crews.logo;
  const api = useApi();
  const [address, setAddress] = useState("");
  const [search, setSearch] = useState<Search>({ kind: "idle" });

  const run = async () => {
    if (!address.trim() || search.kind === "searching") {
      return;
    }
    setSearch({ kind: "searching" });
    try {
      const found = await api.call("crews.findLogo", { url: address.trim() });
      setSearch({ kind: "found", candidates: found.candidates });
    } catch (failure) {
      const reason = failure instanceof RpcError ? failure.reason : undefined;
      setSearch({
        kind: "failed",
        message: logoError(reason, words.site.errors) ?? words.site.errors.logo_site_unreachable,
      });
    }
  };

  const pick = async (candidate: LogoCandidate) => {
    try {
      onPick(await logoFromCandidate(candidate));
    } catch (failure) {
      const reason = failure instanceof LogoFileError ? failure.reason : "logo_not_a_picture";
      setSearch({ kind: "failed", message: logoError(reason, words.errors) ?? "" });
    }
  };

  // The field sits in the crew's form: Enter looks, it does not save.
  const enter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void run();
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-sunken/60 p-2.5">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField
            label={words.site.label}
            value={address}
            type="url"
            inputMode="url"
            placeholder={words.site.placeholder}
            onChange={(event) => setAddress(event.target.value)}
            onKeyDown={enter}
            autoFocus
          />
        </div>
        <Button
          icon={Globe}
          onClick={() => void run()}
          disabled={!address.trim() || search.kind === "searching"}
        >
          {search.kind === "searching" ? words.site.searching : words.site.search}
        </Button>
      </div>
      {search.kind === "failed" && (
        <p role="alert" className="text-danger text-xs">
          {search.message}
        </p>
      )}
      {search.kind === "found" && (
        <ul aria-label={words.site.found} className="flex flex-wrap gap-2">
          {search.candidates.map((candidate) => {
            const size = candidate.width === 0 ? "SVG" : `${candidate.width}×${candidate.height}`;
            return (
              <li key={candidate.data.slice(0, 48) + size}>
                <button
                  type="button"
                  aria-label={words.site.use(size)}
                  title={words.site.use(size)}
                  onClick={() => void pick(candidate)}
                  className="flex flex-col items-center gap-1 rounded-lg p-1.5 text-muted text-[11px] hover:bg-panel hover:text-ink"
                >
                  <span className="grid size-12 place-items-center overflow-hidden rounded-[10px] bg-white ring-1 ring-black/10">
                    <img
                      src={`data:${candidate.mediaType};base64,${candidate.data}`}
                      alt=""
                      className="size-[80%] object-contain"
                    />
                  </span>
                  {size}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
