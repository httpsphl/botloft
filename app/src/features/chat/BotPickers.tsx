// The model and effort of an agent, picked the same way on every engine
// (spec 30.6).

import type { Bot } from "../../lib/protocol.gen";
import { EffortPicker } from "./EffortPicker";
import { ModelPicker } from "./ModelPicker";

interface Props {
  bot: Bot;
  onLater(text: string): void;
  /** The side its menus open from; the button's end by itself. */
  opensFrom?: "start" | "end";
}

export function BotPickers(props: Props) {
  return (
    <>
      <EffortPicker {...props} />
      <ModelPicker {...props} />
    </>
  );
}
