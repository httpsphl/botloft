import { useCrewLogo } from "./crewLogo";
import { type MarkedCrew, MarkView } from "./MarkView";

export type { MarkedCrew } from "./MarkView";

/**
 * A crew's mark (spec 43.3): its logo in a rounded square, or its icon
 * (43.8) or the first letter of its name in the crew's color. It sits
 * beside the name, so it says nothing to a screen reader. `url` shows a
 * logo not saved yet.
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
  return (
    <MarkView
      crew={crew}
      size={size}
      logo={url === undefined ? saved : url}
      className={className}
    />
  );
}
