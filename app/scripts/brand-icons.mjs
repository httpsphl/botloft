// Makes Botloft's icon files from its mark (spec 44.8): the mark is drawn
// by the app itself (the lab's export page, dev/BrandLab.tsx) in a window
// of Edge with none on screen, read back over the DevTools protocol, and
// turned into the files:
//   app-icon.png             the icon, 1024 px, the mark on the black square
//   brand-mark.png           the mark alone, 1024 px, on nothing
//   src-tauri/icons/*        every icon, from app-icon.png (`tauri icon`;
//                            the android and ios folders it makes go away)
//   src-tauri/windows/*.bmp  the installer's side picture and header
//   public-phone/*.png       the phone's and the site's icons (180, 192, 512)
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

/** Evaluates `expression` in the page, awaiting a promise, and returns its value. */
function evaluator(socket) {
  let id = 0;
  const waiting = new Map();
  socket.addEventListener("message", (event) => {
    const reply = JSON.parse(event.data);
    waiting.get(reply.id)?.(reply);
    waiting.delete(reply.id);
  });
  return (expression) =>
    new Promise((resolve, reject) => {
      id += 1;
      waiting.set(id, (reply) => {
        const result = reply.result;
        if (result?.exceptionDetails) reject(new Error(result.exceptionDetails.text));
        else resolve(result?.result?.value);
      });
      socket.send(
        JSON.stringify({
          id,
          method: "Runtime.evaluate",
          params: { expression, returnByValue: true, awaitPromise: true },
        }),
      );
    });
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

const fromDataUrl = (url) => Buffer.from(url.slice(url.indexOf(",") + 1), "base64");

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
  const evaluate = evaluator(socket);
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
  for (const kind of ["sidebar", "header"]) {
    const picture = await evaluate(`botloftBrand.installer("${kind}")`);
    writeFileSync(join(app, "src-tauri", "windows", `installer-${kind}.bmp`), bmp(picture));
  }
  socket.close();
} finally {
  edge.kill();
  await pause(500);
  rmSync(profile, { recursive: true, force: true });
}

execFileSync("pnpm", ["tauri", "icon", "app-icon.png"], {
  cwd: app,
  stdio: "inherit",
  shell: true,
});
for (const folder of ["android", "ios"]) {
  rmSync(join(app, "src-tauri", "icons", folder), { recursive: true, force: true });
}
console.log("made the icon files from Botloft's mark");
