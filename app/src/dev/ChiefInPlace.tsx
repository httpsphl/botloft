// The chief as a star in its crown (`?lab`, dev only), to see before the
// shapes follow the agents' roles: the star crowned at the sizes the app
// uses and in a few colors, and a crew where each shape says the role, the
// chief's star leading it, on the dark and the light theme. Nothing here
// reaches the owner.

import type { Mood } from "../features/bots/mascotMood";
import { ToyAvatar } from "../features/bots/toy/ToyAvatar";
import type { ToyShape } from "../features/bots/toy/toyLook";
import { NO_WEAR } from "../lib/mascot";
import { Row } from "./labParts";

const CROWN = { ...NO_WEAR, hat: "crown" as const };
const COLORS = ["#ffcf3f", "#ff7a59", "#5ec8ff", "#ff5fa8", "#4ade5c"];
const SIZES = [96, 56, 40, 32, 28];
const THEMES = [
  { theme: "dark" as const, background: "#141414", ink: "#f2f2f2" },
  { theme: "light" as const, background: "#f5f2ed", ink: "#1b1b1b" },
];
/** A crew where the shape says the role (the proposal of spec 44.2). */
const CREW: { name: string; role: string; shape: ToyShape; color: string; mood: Mood }[] = [
  { name: "Chief", role: "leads the crew", shape: "star", color: "#ffcf3f", mood: "working" },
  { name: "Ana", role: "designer", shape: "flower", color: "#ff5fa8", mood: "awake" },
  { name: "Leo", role: "developer", shape: "square", color: "#5ec8ff", mood: "working" },
  { name: "Bia", role: "copywriter", shape: "drop", color: "#8b6bff", mood: "idle" },
  { name: "Rui", role: "researcher", shape: "circle", color: "#4ade5c", mood: "awake" },
  { name: "Gil", role: "marketing", shape: "cloud", color: "#ff7a59", mood: "waiting" },
];

function Panel({
  theme,
  background,
  ink,
  children,
}: (typeof THEMES)[number] & { children: React.ReactNode }) {
  return (
    <div
      data-theme={theme}
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "flex-end",
        gap: 24,
        padding: "32px 28px 22px",
        borderRadius: 16,
        background,
        color: ink,
        fontFamily: "system-ui, sans-serif",
        fontSize: 13,
      }}
    >
      {children}
    </div>
  );
}

export function ChiefInPlace({ mood }: { mood: Mood }) {
  return (
    <>
      <Row title="chief · star + crown · 96 · 56 · 40 · 32 · 28">
        {THEMES.map((surface) => (
          <Panel key={surface.theme} {...surface}>
            {SIZES.map((size) => (
              <ToyAvatar
                key={size}
                shape="star"
                color="#ffcf3f"
                wear={CROWN}
                mood={mood}
                size={size}
              />
            ))}
          </Panel>
        ))}
      </Row>
      <Row title="chief · star + crown · colors · 64">
        <Panel {...(THEMES[0] as (typeof THEMES)[number])}>
          {COLORS.map((color) => (
            <ToyAvatar key={color} shape="star" color={color} wear={CROWN} mood={mood} size={64} />
          ))}
        </Panel>
      </Row>
      <Row title="crew · the shape says the role · 28">
        {THEMES.map((surface) => (
          <Panel key={surface.theme} {...surface}>
            <ul style={{ display: "grid", gap: 12 }}>
              {CREW.map((agent) => (
                <li key={agent.name} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <ToyAvatar
                    shape={agent.shape}
                    color={agent.color}
                    wear={agent.shape === "star" ? CROWN : NO_WEAR}
                    mood={agent.mood}
                    size={28}
                  />
                  <span>
                    <b>{agent.name}</b> · {agent.role}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      </Row>
    </>
  );
}
