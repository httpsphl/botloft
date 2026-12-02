import { Globe, ImagePlus, Shapes, Trash2 } from "lucide-react";
import { type ClipboardEvent, type DragEvent, useRef, useState } from "react";
import { useT } from "../../i18n";
import type { CrewIcon, LogoBackground, LogoImage, LogoTone } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { CrewIconPicker } from "./CrewIconPicker";
import { CrewMark, type MarkedCrew } from "./CrewMark";
import { LogoSiteSearch } from "./LogoSiteSearch";
import { LOGO_ACCEPT, LogoFileError, logoError, logoFromFile, previewTone } from "./logoFile";

/**
 * The mark while the dialog is open: the logo or icon the crew has (or
 * none), both removed for the initial, a new picture not saved yet, or an
 * icon in their place (spec 43.8).
 */
export type LogoDraft =
  | { kind: "kept" }
  | { kind: "removed" }
  | { kind: "new"; image: LogoImage; url: string; tone: LogoTone }
  | { kind: "icon"; icon: CrewIcon };

const BACKGROUNDS: (LogoBackground | null)[] = [null, "light", "dark", "crew"];

/**
 * Picks, pastes or drops the crew's logo, or one of the app's icons, shows
 * it as it will look and lets the owner choose the logo's background
 * (spec 43.3, 43.8).
 */
export function CrewLogoField({
  crew,
  draft,
  onDraft,
  background,
  onBackground,
}: {
  /** The crew as the preview shows it: saved, or the one being made. */
  crew: MarkedCrew;
  draft: LogoDraft;
  onDraft(draft: LogoDraft): void;
  background: LogoBackground | null;
  onBackground(background: LogoBackground | null): void;
}) {
  const words = useT().crews.logo;
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [site, setSite] = useState(false);
  const [icons, setIcons] = useState(false);

  const kept = draft.kind === "kept";
  // A picture, new or saved: only it has a background to choose.
  const pictured = draft.kind === "new" || (kept && crew.logo !== null);
  const icon = draft.kind === "icon" ? draft.icon : kept ? crew.icon : null;
  const has = pictured || icon !== null;
  const shown: MarkedCrew = {
    ...crew,
    logoBackground: background,
    logo: draft.kind === "new" ? { tone: draft.tone, updatedAt: 0 } : kept ? crew.logo : null,
    icon,
  };
  const url = draft.kind === "new" ? draft.url : kept ? undefined : null;

  /** A new picture for the preview, its background guessed until measured. */
  const use = async (picked: { image: LogoImage; url: string }) => {
    onDraft({ kind: "new", ...picked, tone: "dark" });
    const tone = await previewTone(picked.url);
    if (tone) {
      onDraft({ kind: "new", ...picked, tone });
    }
  };

  const take = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    setError(null);
    try {
      await use(await logoFromFile(file));
    } catch (failure) {
      const reason = failure instanceof LogoFileError ? failure.reason : "logo_not_a_picture";
      setError(logoError(reason, words.errors) ?? null);
    }
  };

  const dropped = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    void take(event.dataTransfer.files[0]);
  };
  const pasted = (event: ClipboardEvent) => {
    const file = event.clipboardData.files[0];
    if (file) {
      event.preventDefault();
      void take(file);
    }
  };

  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 font-medium text-ink-soft text-sm">{words.label}</legend>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label={words.drop}
          title={words.drop}
          onClick={() => input.current?.click()}
          onPaste={pasted}
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={dropped}
          className={`rounded-2xl p-1 ${over ? "ring-2 ring-accent" : "ring-1 ring-line hover:ring-ink-soft"}`}
        >
          <CrewMark crew={shown} size={56} url={url} />
        </button>
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" icon={ImagePlus} onClick={() => input.current?.click()}>
              {words.choose}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={Globe}
              aria-expanded={site}
              onClick={() => {
                setSite(!site);
                setIcons(false);
              }}
            >
              {words.site.open}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={Shapes}
              aria-expanded={icons}
              onClick={() => {
                setIcons(!icons);
                setSite(false);
              }}
            >
              {words.icon}
            </Button>
            {has && (
              <Button
                size="sm"
                variant="ghost"
                icon={Trash2}
                onClick={() => onDraft({ kind: "removed" })}
              >
                {words.remove}
              </Button>
            )}
          </div>
          <p className="text-muted text-xs">{words.hint}</p>
        </div>
        <input
          ref={input}
          type="file"
          accept={LOGO_ACCEPT}
          hidden
          data-testid="logo-input"
          onChange={(event) => {
            void take(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>
      {error && (
        <p role="alert" className="text-danger text-xs">
          {error}
        </p>
      )}
      {site && (
        <LogoSiteSearch
          onPick={(picked) => {
            setSite(false);
            setError(null);
            void use(picked);
          }}
        />
      )}
      {icons && (
        <CrewIconPicker
          chosen={icon}
          onPick={(picked) => {
            setError(null);
            onDraft({ kind: "icon", icon: picked });
          }}
        />
      )}
      {pictured && (
        <fieldset className="m-0 flex flex-wrap items-center gap-1.5 border-0 p-0 pt-1">
          <legend className="float-left mr-1 text-muted text-xs">{words.background}</legend>
          {BACKGROUNDS.map((choice) => {
            const on = background === choice;
            return (
              <button
                key={choice ?? "auto"}
                type="button"
                aria-pressed={on}
                onClick={() => onBackground(choice)}
                className={`rounded-lg px-2 py-1 font-medium text-xs ${on ? "bg-sunken text-ink ring-2 ring-accent" : "text-muted hover:text-ink"}`}
              >
                {words.backgrounds[choice ?? "auto"]}
              </button>
            );
          })}
        </fieldset>
      )}
    </fieldset>
  );
}
