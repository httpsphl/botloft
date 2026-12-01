// The drawing of a crew's mark (spec 43.3), with no reading of its own:
// the app's `CrewMark` reads the logo, the phone gets it with the crew.

import { useState } from "react";
import type { Crew } from "../../lib/protocol.gen";
import { crewColor, initialOf, inkOn, logoBackdrop } from "./markStyle";

export type MarkedCrew = Pick<Crew, "id" | "name" | "color" | "logo" | "logoBackground">;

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
  return (
    <span
      aria-hidden
      data-testid="crew-mark"
      data-mark="initial"
      className={`inline-grid shrink-0 select-none place-items-center font-semibold leading-none ${className}`}
      style={{ ...box, background: color, color: inkOn(color), fontSize: Math.round(size * 0.55) }}
    >
      {initialOf(crew.name)}
    </span>
  );
}
