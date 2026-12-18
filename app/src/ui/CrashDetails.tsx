// The folded Details of a screen that broke (spec 15.3): the error as it is,
// with the sentence before it that says it is technical text for whoever
// fixes it (spec 52.4). Only these screens say so, not every Details.

import { useT } from "../i18n";
import { crashText } from "./crash";
import { Details } from "./Details";

export function CrashDetails({ error }: { error: unknown }) {
  const t = useT();
  return (
    <Details>
      <span className="mb-1 block font-sans text-muted">{t.support.detailsNote}</span>
      {crashText(error)}
    </Details>
  );
}
