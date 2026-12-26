// A picture that opens big when clicked, wherever it is shown (spec 15.1):
// the whole window for it, to zoom into any part (ImageViewer.tsx).

import { type ReactNode, useState } from "react";
import { useT } from "../../i18n";
import { ImageViewer } from "./ImageViewer";

export function OpenBig({
  src,
  name,
  className = "",
  children,
}: {
  src: string;
  name: string;
  className?: string;
  /** The picture as it shows here. */
  children: ReactNode;
}) {
  const t = useT().files.picture;
  const [big, setBig] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={t.enlarge(name)}
        title={t.enlarge(name)}
        onClick={() => setBig(true)}
        className={`cursor-zoom-in ${className}`}
      >
        {children}
      </button>
      {big && <ImageViewer src={src} name={name} onClose={() => setBig(false)} />}
    </>
  );
}
