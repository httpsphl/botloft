// The drawing of a crew's mark (spec 43.3), with no reading of its own:
// the app's `CrewMark` reads the logo, the phone gets it with the crew.

import { useState } from "react";
import { drawingOf } from "./crewIcons";
import { crewColor, initialOf, inkOn, logoBackdrop, type MarkedCrew } from "./markStyle";

export type { MarkedCrew } from "./markStyle";

/** The mark itself, for a logo the caller has: the phone's comes with the crew. */
export function MarkView({
  crew,
  size,
  logo,
  className = "",
}: {
  crew: MarkedCrew;
  size: number;
  logo: string | null;
  className?: string;
}) {
  // A picture with a background of its own fills the square when it is
  // about square; a long one would lose its ends, so it sits whole on white.
  const [long, setLong] = useState(false);
  const radius = Math.max(3, Math.round(size * 0.24));
  const box = {
    width: size,
    height: size,
    borderRadius: radius,
  };

  if (logo) {
    const backdrop = logoBackdrop(crew);
    const fills = backdrop === null && !long;
    return (
      <span
        aria-hidden
        data-testid="crew-mark"
        data-mark="logo"
        className={`inline-grid shrink-0 place-items-center overflow-hidden ring-1 ring-black/10 ${className}`}
        style={{ ...box, background: backdrop ?? "#FFFFFF" }}
      >
        <img
          src={logo}
          alt=""
          draggable={false}
          onLoad={(event) => {
            const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
            setLong(
              width > 0 && height > 0 && Math.max(width, height) / Math.min(width, height) > 1.25,
            );
          }}
          className={fills ? "size-full object-cover" : "size-[78%] object-contain"}
        />
      </span>
    );
  }

  const color = crewColor(crew);
  // An icon a newer computer sent, which this app cannot draw, shows the
  // initial.
  const Drawing = crew.icon ? drawingOf(crew.icon) : null;
  return (
    <span
      aria-hidden
      data-testid="crew-mark"
      data-mark={Drawing ? "icon" : "initial"}
      data-icon={Drawing ? crew.icon : undefined}
      className={`inline-grid shrink-0 select-none place-items-center font-semibold leading-none ${className}`}
      style={{ ...box, background: color, color: inkOn(color), fontSize: Math.round(size * 0.55) }}
    >
      {Drawing ? (
        // Thicker lines on a small mark, so the icon still reads at 14 px.
        <Drawing
          aria-hidden
          size={Math.round(size * 0.6)}
          strokeWidth={size <= 20 ? 2.75 : size >= 48 ? 2 : 2.25}
        />
      ) : (
        initialOf(crew.name)
      )}
    </span>
  );
}
