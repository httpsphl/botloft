// An agent that makes pictures, for the preview (spec 8.4, 15.1): with
// `?pictures`, Artist of the crew Studio has one from before; with
// `?pictures=1` (or 3, side by side) it is making more as the page opens,
// each ready some seconds later, and with `?pictures=wait` the one it is on
// never comes. The pictures are drawn on
// a canvas, with details small enough to zoom into.

import type { FakeBotloft } from "../lib/fake";

const FIRST_MS = 7_000;
const NEXT_MS = 2_500;

/** A street of bakeries by night, as a base64 JPG. */
function street(width: number, height: number, seed: number): string | null {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  const context = element.getContext("2d");
  if (!context) {
    return null;
  }
  let state = seed;
  const random = () => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
  const sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#14213d");
  sky.addColorStop(0.7, "#b5533c");
  sky.addColorStop(1, "#f3b562");
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#fff6e0";
  for (let star = 0; star < 160; star++) {
    context.fillRect(random() * width, random() * height * 0.45, 2, 2);
  }
  const wide = width / 7;
  for (let house = 0; house < 7; house++) {
    const top = height * (0.35 + random() * 0.25);
    const left = house * wide;
    context.fillStyle = `hsl(${15 + random() * 30} ${25 + random() * 25}% ${14 + random() * 12}%)`;
    context.fillRect(left, top, wide - 6, height - top);
    for (let y = top + 30; y < height - 190; y += 58) {
      for (let x = left + 22; x < left + wide - 50; x += 52) {
        context.fillStyle = random() > 0.4 ? "#ffd98a" : "#2b2320";
        context.fillRect(x, y, 26, 34);
      }
    }
    context.fillStyle = "#fff1cf";
    context.fillRect(left + 18, height - 140, wide - 42, 100);
    context.fillStyle = "#7a2e1d";
    context.font = "600 22px 'IBM Plex Sans', sans-serif";
    context.fillText(`Bakery No. ${house + 1}`, left + 26, height - 104);
    context.font = "400 10px 'IBM Plex Sans', sans-serif";
    context.fillText("Rye, sourdough and seeded rolls, from 6:30", left + 26, height - 82);
  }
  const url = element.toDataURL("image/jpeg", 0.9);
  return url.slice(url.indexOf(",") + 1);
}

const ASKED = [
  { name: "bakery_street_at_dusk", prompt: "A street of small bakeries at dusk, warm windows" },
  { name: "wide_bakery_banner", prompt: "A 16:9 banner of the same street", ratio: "16:9" },
  { name: "tall_bakery_poster", prompt: "A tall 9:16 poster of the same street", ratio: "9:16" },
];
const SIZES = [
  [1600, 1200],
  [1920, 1080],
  [1080, 1920],
] as const;

export function seedPictures(fake: FakeBotloft, making: string): void {
  const { chat, files } = fake;
  const studio = fake.addCrew("Studio");
  const artist = fake.addBot(studio.id, "Artist", "Makes the pictures the others need").id;
  fake.setBotState(artist, "idle");
  const begin = (index: number) => {
    const asked = ASKED[index % ASKED.length] as (typeof ASKED)[number];
    return chat.tool(artist, "GenerateImage", {
      summary: asked.prompt,
      input: JSON.stringify({ prompt: asked.prompt, aspect_ratio: asked.ratio ?? null }),
    });
  };
  const land = (call: ReturnType<typeof begin>, index: number) => {
    const [width, height] = SIZES[index % SIZES.length] as (typeof SIZES)[number];
    const data = street(width, height, 41 + index);
    const name = `${ASKED[index % ASKED.length]?.name}_${1_798_302_460_994 + index}.jpg`;
    const file = data && files.add(artist, name, { data, folder: "images" });
    chat.finish(call, file ? JSON.stringify({ shown: [file] }) : "No picture.");
  };
  const ask = (body: string) => void fake.call("messages.send", { botId: artist, body });
  ask("Draw the street of our bakeries.");
  land(begin(0), 0);
  chat.reply(artist, "The street at dusk, with a sign on each door.");
  chat.turn(artist);
  if (making === "") {
    return;
  }
  const count = Math.max(1, Number(making) || 1);
  fake.now = Date.now();
  fake.setBotState(artist, "busy");
  ask("Now make some more for the site.");
  const calls = Array.from({ length: count }, (_, index) => begin(index));
  if (making === "wait") {
    return;
  }
  calls.forEach((call, index) => {
    setTimeout(
      () => {
        fake.now = Date.now();
        land(call, index);
        if (index === count - 1) {
          chat.reply(artist, "Here they are.");
          chat.turn(artist);
          fake.setBotState(artist, "idle");
        }
      },
      FIRST_MS + index * NEXT_MS,
    );
  });
}
