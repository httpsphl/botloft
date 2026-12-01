// A picture the owner picks, pastes or drops as a crew's logo (spec 43.4),
// ready for `crews.setLogo`. The daemon decodes and shrinks it; SVG it does
// not read, so the app draws it into a PNG first.

import type { LogoCandidate, LogoImage, LogoTone } from "../../lib/protocol.gen";

/** Words for a logo the daemon or the app refused, by its reason. */
export function logoError(
  reason: string | undefined,
  errors: Record<string, string>,
): string | undefined {
  return reason && Object.hasOwn(errors, reason) ? errors[reason] : undefined;
}

/** What the file picker offers. */
export const LOGO_ACCEPT =
  "image/png,image/jpeg,image/webp,image/gif,image/bmp,image/x-icon,image/vnd.microsoft.icon,image/svg+xml,.ico,.svg";
/** The largest picture the daemon takes. */
export const LOGO_MAX_BYTES = 5 * 1024 * 1024;
/** The longer side an SVG is drawn at. */
const SVG_SIDE = 512;

/** A picture refused before it leaves the app, with the daemon's reasons. */
export class LogoFileError extends Error {
  constructor(readonly reason: "logo_too_big" | "logo_not_a_picture" | "logo_svg") {
    super(reason);
  }
}

export function isSvg(file: Pick<File, "name" | "type">): boolean {
  return file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg");
}

function isPicture(file: Pick<File, "name" | "type">): boolean {
  return file.type.startsWith("image/") || file.name.toLowerCase().endsWith(".ico");
}

function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new LogoFileError("logo_not_a_picture"));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

function loaded(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new LogoFileError("logo_svg"));
    image.src = url;
  });
}

/** An SVG drawn into a PNG, its longer side at 512 px. */
async function drawn(svg: string): Promise<string> {
  const image = await loaded(svg);
  const width = image.naturalWidth || SVG_SIDE;
  const height = image.naturalHeight || SVG_SIDE;
  const scale = SVG_SIDE / Math.max(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    throw new LogoFileError("logo_svg");
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  try {
    return canvas.toDataURL("image/png");
  } catch {
    throw new LogoFileError("logo_svg");
  }
}

/** The file as `crews.setLogo` takes it, with a data URL to show meanwhile. */
export async function logoFromFile(file: File): Promise<{ image: LogoImage; url: string }> {
  if (!isPicture(file)) {
    throw new LogoFileError("logo_not_a_picture");
  }
  if (file.size > LOGO_MAX_BYTES) {
    throw new LogoFileError("logo_too_big");
  }
  const read = await readDataUrl(file);
  const url = isSvg(file) ? await drawn(read) : read;
  const mediaType = url.slice(5, url.indexOf(";")) || file.type || "image/png";
  return { image: { mediaType, data: url.slice(url.indexOf(",") + 1) }, url };
}

/** A picture found on a website, ready like a picked file: SVG drawn first. */
export async function logoFromCandidate(
  candidate: LogoCandidate,
): Promise<{ image: LogoImage; url: string }> {
  const read = `data:${candidate.mediaType};base64,${candidate.data}`;
  if (candidate.mediaType !== "image/svg+xml") {
    return { image: { mediaType: candidate.mediaType, data: candidate.data }, url: read };
  }
  const url = await drawn(read);
  return { image: { mediaType: "image/png", data: url.slice(url.indexOf(",") + 1) }, url };
}

/**
 * About how the daemon will measure the picture's tone (spec 43.2), for the
 * preview before it is saved: solid edges, or dark or light marks.
 * `null` when the picture can't be looked at here.
 */
export async function previewTone(url: string): Promise<LogoTone | null> {
  try {
    const image = await loaded(url);
    const side = 32;
    const canvas = document.createElement("canvas");
    canvas.width = side;
    canvas.height = side;
    const context = canvas.getContext("2d");
    if (!context) {
      return null;
    }
    context.drawImage(image, 0, 0, side, side);
    const { data } = context.getImageData(0, 0, side, side);
    let edge = 0;
    let solid = 0;
    let sum = 0;
    let weight = 0;
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const at = (y * side + x) * 4;
        const alpha = data[at + 3] ?? 0;
        if (x === 0 || y === 0 || x === side - 1 || y === side - 1) {
          edge++;
          solid += alpha >= 250 ? 1 : 0;
        }
        if (alpha > 16) {
          const linear = (value: number) => {
            const channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          };
          const luminance =
            0.2126 * linear(data[at] ?? 0) +
            0.7152 * linear(data[at + 1] ?? 0) +
            0.0722 * linear(data[at + 2] ?? 0);
          sum += luminance * (alpha / 255);
          weight += alpha / 255;
        }
      }
    }
    if (solid * 10 >= edge * 9) {
      return "opaque";
    }
    return weight > 0 && sum / weight < 0.2 ? "dark" : "light";
  } catch {
    return null;
  }
}
