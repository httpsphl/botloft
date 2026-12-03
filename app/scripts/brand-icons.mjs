// Makes Botloft's icon files from its mark (spec 44.8): the mark is drawn
// by the app itself (the lab's export page, dev/BrandLab.tsx) in a window
// of Edge with none on screen, read back over the DevTools protocol, and
// turned into the files:
//   app-icon.png             the icon, 1024 px, the mark on the black square
//   brand-mark.png           the mark alone, 1024 px, on nothing
//   src-tauri/icons/*        every icon, from app-icon.png (`tauri icon`;
//                            the android and ios folders it makes go away),
//                            but those of 64 px and under, icon.ico's small
//                            layers included, from the upright small mark
//   src-tauri/windows/*.bmp  the installer's side picture and header
//   public-phone/*.png       the phone's and the site's icons (180, 192, 512)
//   botloft-cloud/assets/mark.png  the mark, 256 px, outlined, for the account
//                            server's pages and e-mails (light and dark), and
//                            docs/assets/mark.png, the same, for the README
//   public-site/og*.png      the site's link preview in each language, from
//                            the lab's card (dev/OgCard.tsx)
// Run it with `pnpm dev` serving the app: node scripts/brand-icons.mjs

import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 9466;
const PAGE = "http://localhost:1420/?lab&brand&export";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The page's DevTools address, once Edge answers. */
async function pageSocket() {
  for (let tries = 0; tries < 60; tries++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = list.find((entry) => entry.type === "page" && entry.url.startsWith(PAGE));
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // Not up yet.
    }
    await pause(500);
  }
  throw new Error("Edge did not open the page");
}

/** Sends DevTools commands to the page: `send` any, `evaluate` an expression for its value. */
function devtools(socket) {
  let id = 0;
  const waiting = new Map();
  socket.addEventListener("message", (event) => {
    const reply = JSON.parse(event.data);
    waiting.get(reply.id)?.(reply);
    waiting.delete(reply.id);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      id += 1;
      waiting.set(id, (reply) =>
        reply.error ? reject(new Error(reply.error.message)) : resolve(reply.result),
      );
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result?.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result?.result?.value;
  };
  return { send, evaluate };
}

/** A 24-bit BMP, bottom-up, from RGBA pixels on an opaque picture. */
function bmp({ width, height, rgba }) {
  const pixels = Buffer.from(rgba, "base64");
  const row = Math.ceil((width * 3) / 4) * 4;
  const out = Buffer.alloc(54 + row * height);
  out.write("BM", 0, "ascii");
  out.writeUInt32LE(out.length, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18);
  out.writeInt32LE(height, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  out.writeUInt32LE(row * height, 34);
  for (let y = 0; y < height; y++) {
    const line = 54 + (height - 1 - y) * row;
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      out[line + x * 3] = pixels[from + 2];
      out[line + x * 3 + 1] = pixels[from + 1];
      out[line + x * 3 + 2] = pixels[from];
    }
  }
  return out;
}

/** An ICO of PNG layers, each `[px, bytes]`, smallest first. */
function ico(layers) {
  const head = Buffer.alloc(6 + 16 * layers.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(layers.length, 4);
  let offset = head.length;
  layers.forEach(([px, png], i) => {
    const at = 6 + 16 * i;
    head[at] = px >= 256 ? 0 : px;
    head[at + 1] = px >= 256 ? 0 : px;
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...layers.map(([, png]) => png)]);
}

const fromDataUrl = (url) => Buffer.from(url.slice(url.indexOf(",") + 1), "base64");

/** The icon at each size the small files take, by px. */
const small = new Map();
const profile = mkdtempSync(join(tmpdir(), "botloft-brand-"));
const edge = spawn(EDGE, [
  "--headless=new",
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  "--force-device-scale-factor=1",
  "--window-size=1600,1600",
  PAGE,
]);
try {
  const socket = new WebSocket(await pageSocket());
  await new Promise((resolve) => socket.addEventListener("open", resolve));
  const { send, evaluate } = devtools(socket);
  for (let tries = 0; !(await evaluate("Boolean(window.botloftBrand)")); tries++) {
    if (tries > 60) throw new Error("the lab's export page did not load");
    await pause(500);
  }
  // The plush is baked when the page is idle: give it a moment.
  await pause(5000);
  writeFileSync(join(app, "app-icon.png"), fromDataUrl(await evaluate("botloftBrand.icon(1024)")));
  writeFileSync(
    join(app, "brand-mark.png"),
    fromDataUrl(await evaluate("botloftBrand.mark(1024)")),
  );
  for (const [name, px] of [
    ["apple-touch-icon.png", 180],
    ["icon-192.png", 192],
    ["icon-512.png", 512],
  ]) {
    const icon = fromDataUrl(await evaluate(`botloftBrand.icon(${px})`));
    writeFileSync(join(app, "public-phone", name), icon);
  }
  for (const px of [16, 24, 30, 32, 44, 48, 64, 128, 256]) {
    const kind = px <= 64 ? "small" : "icon";
    small.set(px, fromDataUrl(await evaluate(`botloftBrand.${kind}(${px})`)));
  }
  const outlined = fromDataUrl(await evaluate("botloftBrand.mark(256, true)"));
  writeFileSync(join(app, "..", "crates", "botloft-cloud", "assets", "mark.png"), outlined);
  writeFileSync(join(app, "..", "docs", "assets", "mark.png"), outlined);
  for (const kind of ["sidebar", "header"]) {
    const picture = await evaluate(`botloftBrand.installer("${kind}")`);
    writeFileSync(join(app, "src-tauri", "windows", `installer-${kind}.bmp`), bmp(picture));
  }
  // The site's link preview, a picture of the lab's card in each language.
  for (const locale of ["en", "pt-BR", "es"]) {
    await send("Page.navigate", { url: `http://localhost:1420/?lab&og=${locale}` });
    for (
      let tries = 0;
      !(await evaluate("Boolean(document.querySelector('[data-og] canvas'))"));
      tries++
    ) {
      if (tries > 60) throw new Error(`the ${locale} card did not load`);
      await pause(500);
    }
    // The toys' plush is baked when the page is idle.
    await pause(4000);
    const shot = await send("Page.captureScreenshot", {
      format: "png",
      clip: { x: 0, y: 0, width: 1200, height: 630, scale: 1 },
    });
    const name = locale === "en" ? "og.png" : `og-${locale}.png`;
    writeFileSync(join(app, "public-site", name), Buffer.from(shot.data, "base64"));
  }
  socket.close();
} finally {
  edge.kill();
  await pause(500);
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}

execFileSync("pnpm", ["tauri", "icon", "app-icon.png"], {
  cwd: app,
  stdio: "inherit",
  shell: true,
});
for (const folder of ["android", "ios"]) {
  rmSync(join(app, "src-tauri", "icons", folder), { recursive: true, force: true });
}
// The small files, from the upright mark that reads at their size.
const icons = join(app, "src-tauri", "icons");
for (const [name, px] of [
  ["32x32.png", 32],
  ["64x64.png", 64],
  ["Square30x30Logo.png", 30],
  ["Square44x44Logo.png", 44],
]) {
  writeFileSync(join(icons, name), small.get(px));
}
writeFileSync(
  join(icons, "icon.ico"),
  ico([16, 24, 32, 48, 64, 128, 256].map((px) => [px, small.get(px)])),
);
console.log("made the icon files from Botloft's mark");
