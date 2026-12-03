// A document's pictures for its saved page (spec 48.6): read from the bot's
// files and put inside the page as data, a big photo made smaller first, so
// the page stays light and prints fast. One that cannot be read is left
// out, and the page says it is gone.

import type { BotloftApi } from "../../lib/api";
import type { CardItem, ChatItem } from "../../lib/protocol.gen";
import { readPicture } from "../cards/useImageReader";

/** Longest side of a picture on a saved page, in pixels. */
const SIDE_MAX = 1600;

/** A PNG, JPEG or WebP over SIDE_MAX, as a smaller JPEG; anything else as it is. */
async function smaller(src: string): Promise<string> {
  if (!/^data:image\/(png|jpeg|webp);/.test(src)) {
    return src;
  }
  try {
    const image = new Image();
    image.src = src;
    await image.decode();
    const scale = SIDE_MAX / Math.max(image.naturalWidth, image.naturalHeight);
    if (!(scale < 1)) {
      return src;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) {
      return src;
    }
    // A JPEG has no transparency: the page is white.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } catch {
    return src;
  }
}

/** The pictures of `card`, as data URLs by path. */
export async function pagePictures(
  api: BotloftApi,
  item: ChatItem,
  card: CardItem,
): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  await Promise.all(
    card.blocks.map(async (block) => {
      if (block.type !== "image" || !block.file) {
        return;
      }
      try {
        found[block.path] = await smaller(await readPicture(api, item.botId, block.path));
      } catch {
        // Left out: the page says the picture is gone.
      }
    }),
  );
  return found;
}
