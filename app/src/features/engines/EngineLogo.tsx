// The engines' own logos (spec 30.6), as each company ships them with its
// program: they say what an agent runs on and nothing else. Settings > About
// says whose they are and where to write about them.

import antigravity from "../../assets/engines/antigravity.png";
import claude from "../../assets/engines/claude.svg";
import openai from "../../assets/engines/openai.png";
import type { AgentKind } from "../../lib/protocol.gen";

/** Always beside the engine's name, so it is silent to screen readers. */
export function EngineLogo({ engine, size = 20 }: { engine: AgentKind; size?: number }) {
  if (engine === "codex") {
    // OpenAI's is one color: black on light, white on dark, as the text is.
    const mask = `url("${openai}") center / contain no-repeat`;
    return (
      <span
        aria-hidden
        data-engine-logo={engine}
        className="inline-block shrink-0 bg-ink"
        style={{ width: size, height: size, mask, WebkitMask: mask }}
      />
    );
  }
  return (
    <img
      aria-hidden
      alt=""
      data-engine-logo={engine}
      src={engine === "claude" ? claude : antigravity}
      width={size}
      height={size}
      draggable={false}
      className="shrink-0 object-contain"
    />
  );
}
