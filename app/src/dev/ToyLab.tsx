// The toy mascot (ToyAvatar.tsx) in `?lab`, dev only: each shape in our
// colors, every mood and face, each finish, what it may wear, crews that
// share a style, and the Maker's white sparkle where it shows. Only working
// mascots move on and on; the others move in short moments. Nothing here
// reaches the owner.

import { type ReactNode, useState } from "react";
import type { Face } from "../features/bots/mascotLook";
import type { Mood } from "../features/bots/mascotMood";
import { ToyAvatar } from "../features/bots/toy/ToyAvatar";
import {
  DEFAULT_FINISH,
  FINISHES,
  type Finish,
  NO_WEAR,
  TOY_SHAPES,
  type ToyShape,
  type Wear,
} from "../features/bots/toy/toyLook";
import { ChiefInPlace } from "./ChiefInPlace";
import { Pick, Row } from "./labParts";
import { MakerInPlace } from "./MakerInPlace";

const MOODS: Mood[] = ["awake", "working", "waiting", "tired", "idle"];
const FACES = ["no face", "focus", "worried", "sleepy"] as const;
const WEARS = [
  "none",
  "beret",
  "beanie",
  "party",
  "crown",
  "glasses",
  "shades",
  "headphones",
] as const;
type WearName = (typeof WEARS)[number];
const COLORS = ["#ff7a59", "#5ec8ff", "#4ade5c", "#ff5fa8", "#8b6bff", "#ffcf3f", "#3fe0c5"];
const DARK = "#141414";
const LIGHT = "#f5f2ed";

function wearOf(name: WearName): Wear {
  if (name === "glasses") return { ...NO_WEAR, glasses: "round" };
  if (name === "shades") return { ...NO_WEAR, glasses: "shades" };
  if (name === "headphones") return { ...NO_WEAR, headphones: true };
  if (name === "none") return NO_WEAR;
  return { ...NO_WEAR, hat: name };
}

const CREWS: {
  name: string;
  wear: WearName;
  agents: { name: string; shape: ToyShape; color: string; mood: Mood }[];
}[] = [
  {
    name: "Writers",
    wear: "beret",
    agents: [
      { name: "Chief", shape: "star", color: "#ffcf3f", mood: "working" },
      { name: "Draft", shape: "cloud", color: "#5ec8ff", mood: "awake" },
      { name: "Review", shape: "square", color: "#ff5fa8", mood: "waiting" },
    ],
  },
  {
    name: "Night shift",
    wear: "headphones",
    agents: [
      { name: "Watch", shape: "ghost", color: "#ffffff", mood: "idle" },
      { name: "Backup", shape: "pill", color: "#8b6bff", mood: "idle" },
      { name: "Alerts", shape: "drop", color: "#3fe0c5", mood: "working" },
    ],
  },
  {
    name: "Launch",
    wear: "party",
    agents: [
      { name: "Site", shape: "flower", color: "#4ade5c", mood: "awake" },
      { name: "Posts", shape: "clover", color: "#5ec8ff", mood: "tired" },
      { name: "Store", shape: "flame", color: "#ff7a59", mood: "working" },
    ],
  },
];

function Panel({ background, children }: { background: string; children: ReactNode }) {
  return (
    <div
      data-theme={background === LIGHT ? "light" : "dark"}
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "flex-end",
        gap: 28,
        padding: "36px 32px 24px",
        borderRadius: 16,
        background,
        color: background === LIGHT ? "#1b1b1b" : "#f2f2f2",
      }}
    >
      {children}
    </div>
  );
}

function Named({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div style={{ display: "grid", justifyItems: "center", gap: 10 }}>
      {children}
      <span style={{ fontFamily: "monospace", fontSize: 11, opacity: 0.6 }}>{name}</span>
    </div>
  );
}

export function ToyLab() {
  const [mood, setMood] = useState<Mood>("awake");
  const [finish, setFinish] = useState<Finish>(DEFAULT_FINISH);
  const [wear, setWear] = useState<WearName>("none");
  const [face, setFace] = useState<(typeof FACES)[number]>("no face");
  /** From working to idle: the mascot cheers, then sleeps. */
  const cheer = () => {
    setMood("working");
    setTimeout(() => setMood("idle"), 1500);
  };
  const look = {
    mood,
    finish,
    wear: wearOf(wear),
    face: face === "no face" ? null : (face satisfies Face),
  };
  return (
    <>
      <Row title="toy (bot-avatars on our clock)">
        <div style={{ display: "grid", gap: 8 }}>
          <Pick all={MOODS} now={mood} set={setMood} />
          <Pick all={["cheer"] as const} now={null} set={cheer} />
          <Pick all={FINISHES} now={finish} set={setFinish} />
          <Pick all={WEARS} now={wear} set={setWear} />
          <Pick all={FACES} now={face} set={setFace} />
        </div>
      </Row>
      <Row title="toy · finishes · 96">
        {(["flame"] as const).map((shape) => (
          <Panel key={shape} background={DARK}>
            {FINISHES.map((each) => (
              <Named key={each} name={each}>
                <ToyAvatar
                  shape={shape}
                  color="#ff7a59"
                  size={96}
                  mood={mood}
                  finish={each}
                  wear={look.wear}
                />
              </Named>
            ))}
          </Panel>
        ))}
      </Row>
      <Row title="toy · shapes · 96">
        <Panel background={DARK}>
          {TOY_SHAPES.map((shape, index) => (
            <Named key={shape} name={shape}>
              <ToyAvatar
                shape={shape}
                color={COLORS[index % COLORS.length] as string}
                size={96}
                {...look}
              />
            </Named>
          ))}
        </Panel>
      </Row>
      <Row title="toy · light · 64">
        <Panel background={LIGHT}>
          {TOY_SHAPES.map((shape, index) => (
            <ToyAvatar
              key={shape}
              shape={shape}
              color={COLORS[index % COLORS.length] as string}
              size={64}
              {...look}
            />
          ))}
        </Panel>
      </Row>
      <Row title="toy · crews share a style · 28">
        {CREWS.map((crew) => (
          <Panel key={crew.name} background={DARK}>
            <ul style={{ display: "grid", gap: 14, fontFamily: "monospace", fontSize: 12 }}>
              <li style={{ opacity: 0.6 }}>
                {crew.name} · {crew.wear}
              </li>
              {crew.agents.map((agent) => (
                <li key={agent.name} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <ToyAvatar
                    shape={agent.shape}
                    color={agent.color}
                    mood={agent.mood}
                    finish={finish}
                    wear={wearOf(crew.wear)}
                    size={28}
                  />
                  <span>
                    {agent.name} · {agent.mood}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      </Row>
      <ChiefInPlace mood={mood} />
      <MakerInPlace mood={mood} face={look.face} />
    </>
  );
}
