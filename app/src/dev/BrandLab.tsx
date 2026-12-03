// Botloft's own mark in the lab (spec 44.8), dev only (`?lab&brand`): the
// mark as the app icon on a dark and a light square and at the sizes it
// lives at (64, 48, 32 and the title bar's 16). The owner chose it from a
// round of candidates (the crowned star, crews, the Maker) on 2026-12-02.
//
// `?lab&brand&export` draws the mark large and offers `window.botloftBrand`,
// which composes the pictures the app's files are made from (scripts
// brand-icons.mjs): the icon on its black square, and the mark alone on a
// clear background, outlined for a light one. Nothing here reaches the owner.

import { type ReactNode, useEffect, useRef } from "react";
import { BRAND_EYES, BRAND_TILT, BrandMark } from "../features/bots/BrandMark";
import {
  MAKER_LIGHT,
  MAKER_OUTLINE,
  MAKER_SMALL_OUTLINE,
  MAKER_TOY_COLOR,
} from "../features/bots/toy/makerLook";
import { ToyAvatar } from "../features/bots/toy/ToyAvatar";

type Theme = "dark" | "light";

const TILES: Record<Theme, string> = { dark: "#111113", light: "#ffffff" };
/** The size the mark is drawn at for the files, before it is scaled down. */
const LARGE = 900;
/** The Maker's soft outline on a light surface, as toy.css draws it, scaled up from 28 px. */
const OUTLINE_AT = (px: number) =>
  `drop-shadow(0 0 ${0.6 * (px / 28)}px rgb(0 0 0 / 0.5)) drop-shadow(0 ${px / 28}px ${2 * (px / 28)}px rgb(0 0 0 / 0.16))`;

function Tile({ theme, size, children }: { theme: Theme; size: number; children: ReactNode }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: size * 0.22,
        background: TILES[theme],
        boxShadow: theme === "light" ? "0 0 0 1px #0002" : "none",
      }}
    >
      {children}
    </span>
  );
}

/** A canvas of `width` by `height` filled with `background` (or clear). */
function surface(width: number, height: number, background: string | null) {
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("no 2d context");
  // The mark is drawn large and scaled down: smoothly, for the small icons.
  ctx.imageSmoothingQuality = "high";
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }
  return { out, ctx };
}

/** Draws the mark `size` px across, centered on (`x`, `y`), leaning as it does in the app. */
function place(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  {
    x,
    y,
    size,
    outlined,
    tilt,
  }: { x: number; y: number; size: number; outlined: boolean; tilt: number },
) {
  // The toy's canvas holds its box and half again around it, for hops and turns.
  const drawn = size * (source.width / LARGE);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((tilt * Math.PI) / 180);
  if (outlined) ctx.filter = OUTLINE_AT(size);
  ctx.drawImage(source, -drawn / 2, -drawn / 2, drawn, drawn);
  ctx.restore();
}

/** The leaning mark alone, large, cropped to what it draws (its sparkles and their outline). */
function cropped(source: HTMLCanvasElement, outlined: boolean, tilt = BRAND_TILT) {
  const room = Math.round(LARGE * 1.7);
  const { out, ctx } = surface(room, room, null);
  place(ctx, source, { x: room / 2, y: room / 2, size: LARGE, outlined, tilt });
  const { data } = ctx.getImageData(0, 0, room, room);
  let [left, top, right, bottom] = [room, room, 0, 0];
  for (let y = 0; y < room; y++) {
    for (let x = 0; x < room; x++) {
      if ((data[(y * room + x) * 4 + 3] ?? 0) > 8) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  return { out, left, top, width: right - left + 1, height: bottom - top + 1 };
}

/** Draws the cropped mark to fit a box of `box` px, centered on (`x`, `y`). */
function fitInto(
  ctx: CanvasRenderingContext2D,
  mark: ReturnType<typeof cropped>,
  { x, y, box }: { x: number; y: number; box: number },
) {
  const k = box / Math.max(mark.width, mark.height);
  const [w, h] = [mark.width * k, mark.height * k];
  ctx.drawImage(mark.out, mark.left, mark.top, mark.width, mark.height, x - w / 2, y - h / 2, w, h);
}

/** The mark on a square canvas of `px`: on black (the icon) or on nothing. */
function compose(source: HTMLCanvasElement, px: number, square: boolean, outlined: boolean) {
  const { out, ctx } = surface(px, px, square ? "#000000" : null);
  fitInto(ctx, cropped(source, outlined), {
    x: px / 2,
    y: px / 2,
    box: px * (square ? 0.8 : 0.94),
  });
  return out.toDataURL("image/png");
}

/** The small icon (16 to 64 px): the upright sparkle alone, filling more of the black square. */
function composeSmall(source: HTMLCanvasElement, px: number) {
  const { out, ctx } = surface(px, px, "#000000");
  fitInto(ctx, cropped(source, false, 0), { x: px / 2, y: px / 2, box: px * 0.9 });
  return out.toDataURL("image/png");
}

/** The installer's pictures (spec 15.4): the side one with the name, and the header's. */
function installer(source: HTMLCanvasElement, kind: "sidebar" | "header") {
  if (kind === "sidebar") {
    const { out, ctx } = surface(164, 314, "#000000");
    fitInto(ctx, cropped(source, false), { x: 82, y: 140, box: 120 });
    ctx.fillStyle = "#ffffff";
    ctx.font = "600 22px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Botloft", 82, 252);
    return pixels(out);
  }
  const { out, ctx } = surface(150, 57, "#ffffff");
  fitInto(ctx, cropped(source, true), { x: 118, y: 28.5, box: 50 });
  return pixels(out);
}

/** A canvas's pixels for a BMP: its size and its RGBA bytes, base64. */
function pixels(canvas: HTMLCanvasElement) {
  const data = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
  if (!data) throw new Error("no pixels");
  let binary = "";
  for (let at = 0; at < data.length; at += 0x8000) {
    binary += String.fromCharCode(...data.subarray(at, at + 0x8000));
  }
  return { width: canvas.width, height: canvas.height, rgba: btoa(binary) };
}

function Export() {
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const source = () => {
      const canvas = holder.current?.querySelector("[data-large] canvas");
      if (!canvas) throw new Error("the mark is not drawn yet");
      return canvas as HTMLCanvasElement;
    };
    const small = () => {
      const canvas = holder.current?.querySelector("[data-small] canvas");
      if (!canvas) throw new Error("the small mark is not drawn yet");
      return canvas as HTMLCanvasElement;
    };
    (window as unknown as { botloftBrand: unknown }).botloftBrand = {
      /** The app icon: the mark on the black square. */
      icon: (px = 1024) => compose(source(), px, true, false),
      /** The small icon, 16 to 64 px: upright, without the floating sparkle. */
      small: (px: number) => composeSmall(small(), px),
      /** The mark alone, on nothing; `light` outlines it for a light surface. */
      mark: (px = 1024, light = false) => compose(source(), px, false, light),
      /** The installer's side picture or its header's, as pixels. */
      installer: (kind: "sidebar" | "header") => installer(source(), kind),
    };
  }, []);
  return (
    <div ref={holder} style={{ position: "absolute", left: 0, top: 0 }}>
      <div data-large>
        <ToyAvatar
          maker
          shape="flame"
          outline={MAKER_OUTLINE}
          light={MAKER_LIGHT}
          color={MAKER_TOY_COLOR}
          size={LARGE}
          mood="awake"
          still
          pose={BRAND_EYES}
          theme="dark"
        />
      </div>
      <div data-small>
        <ToyAvatar
          maker
          shape="flame"
          outline={MAKER_SMALL_OUTLINE}
          light={MAKER_LIGHT}
          color={MAKER_TOY_COLOR}
          size={LARGE}
          mood="awake"
          still
          theme="dark"
        />
      </div>
    </div>
  );
}

export function BrandLab() {
  if (new URLSearchParams(window.location.search).has("export")) return <Export />;
  return (
    <main
      style={{
        padding: 32,
        display: "grid",
        alignContent: "start",
        gap: 24,
        background: "#2a2a2e",
        color: "#f4f4f5",
        minHeight: "100vh",
        fontFamily: "system-ui",
      }}
    >
      <h2 style={{ fontSize: 15, margin: 0 }}>a marca do Botloft · o Criador no meio do pulo</h2>
      <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
        {(["dark", "light"] as const).map((theme) => (
          <Tile key={theme} theme={theme} size={128}>
            <BrandMark size={96} theme={theme} />
          </Tile>
        ))}
        {(["dark", "light"] as const).map((theme) => (
          <span key={`${theme}-small`} style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {[64, 48, 32, 16].map((size) => (
              <Tile key={size} theme={theme} size={Math.round(size * 1.25)}>
                <BrandMark size={size} theme={theme} />
              </Tile>
            ))}
          </span>
        ))}
        <Tile theme="dark" size={128}>
          <BrandMark size={96} live />
        </Tile>
      </div>
    </main>
  );
}
