// The Maker's white sparkle where it shows (`?lab`, dev only): in the
// sidebar next to agents, one of them a yellow star; at the chat header's
// size; and large, as in the empty chat; on the dark and the light theme,
// where a soft outline keeps it from fading. Nothing here reaches the owner.

import type { Face } from "../features/bots/mascotLook";
import type { Mood } from "../features/bots/mascotMood";
import { MakerToy } from "../features/bots/toy/MakerToy";
import { ToyAvatar } from "../features/bots/toy/ToyAvatar";
import type { ToyShape } from "../features/bots/toy/toyLook";
import { Row } from "./labParts";

const AGENTS: { name: string; shape: ToyShape; color: string; mood: Mood }[] = [
  { name: "Sales", shape: "star", color: "#ffcf3f", mood: "working" },
  { name: "Support", shape: "cloud", color: "#5ec8ff", mood: "awake" },
  { name: "Review", shape: "square", color: "#ff5fa8", mood: "idle" },
];
const THEMES = [
  { theme: "dark" as const, background: "#141414", ink: "#f2f2f2" },
  { theme: "light" as const, background: "#f5f2ed", ink: "#1b1b1b" },
];

export function MakerInPlace({ mood, face }: { mood: Mood; face: Face | null }) {
  return (
    <Row title="maker · in place: sidebar · header 32 · empty chat 96">
      {THEMES.map(({ theme, background, ink }) => (
        <div
          key={theme}
          data-theme={theme}
          style={{
            display: "grid",
            gap: 16,
            padding: "18px 22px",
            borderRadius: 14,
            background,
            color: ink,
            fontFamily: "system-ui, sans-serif",
            fontSize: 13,
          }}
        >
          <ul style={{ display: "grid", gap: 12 }}>
            <li style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <MakerToy size={28} mood={mood} face={face} />
              <span>The Maker</span>
            </li>
            {AGENTS.map((agent) => (
              <li key={agent.name} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <ToyAvatar shape={agent.shape} color={agent.color} mood={agent.mood} size={28} />
                <span>{agent.name}</span>
              </li>
            ))}
          </ul>
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 600 }}>
            <MakerToy size={32} mood={mood} face={face} />
            The Maker
          </div>
          <div style={{ display: "flex", justifyContent: "center", padding: "12px 0" }}>
            <MakerToy size={96} mood={mood} face={face} />
          </div>
        </div>
      ))}
    </Row>
  );
}
