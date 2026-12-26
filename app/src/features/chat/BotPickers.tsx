// The model and effort of an agent, as its engine has them (spec 30): Claude
// Code has its own list, Codex takes an effort besides its models, and the
// effort of an Antigravity model is part of its name.

import type { Bot } from "../../lib/protocol.gen";
import { AgentModelPicker } from "./AgentModelPicker";
import { EffortPicker } from "./EffortPicker";
import { ModelPicker } from "./ModelPicker";

interface Props {
  bot: Bot;
  onLater(text: string): void;
  /** The side its menus open from; the button's end by itself. */
  opensFrom?: "start" | "end";
}

export function BotPickers(props: Props) {
  const { agent } = props.bot;
  return (
    <>
      {agent !== "agy" && <EffortPicker {...props} />}
      {agent === "claude" ? <ModelPicker {...props} /> : <AgentModelPicker {...props} />}
    </>
  );
}
