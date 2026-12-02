import type { Crew } from "../../lib/protocol.gen";
import { isSolo } from "../../store/assistants";
import { CrewMark } from "../crews/CrewMark";
import { AssistantsMark } from "./AssistantsEntry";

/**
 * Where an agent sits, as a mark beside its name: its crew's, or the
 * assistants' for an agent with no crew (spec 46.5).
 */
export function PlaceMark({ crew, size }: { crew: Crew; size: number }) {
  return isSolo(crew) ? <AssistantsMark size={size} /> : <CrewMark crew={crew} size={size} />;
}
