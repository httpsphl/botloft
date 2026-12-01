import { useState } from "react";
import type { Crew } from "../../lib/protocol.gen";
import { useCrewLogo } from "./crewLogo";
import { crewColor, initialOf, inkOn, logoBackdrop } from "./markStyle";

export type MarkedCrew = Pick<Crew, "id" | "name" | "color" | "logo" | "logoBackground">;

/**
 * A crew's mark (spec 43.3): its logo in a rounded square, or the first
 * letter of its name in the crew's color. It sits beside the name, so it
 * says nothing to a screen reader. `url` shows a logo not saved yet.
 */
export function CrewMark({
  crew,
  size,
  url,
  className = "",
}: {
  crew: MarkedCrew;
  size: number;
  url?: string | null | undefined;
  className?: string;
}) {
  const saved = useCrewLogo(url === undefined ? crew : undefined);
  const logo = url === undefined ? saved : url;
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
