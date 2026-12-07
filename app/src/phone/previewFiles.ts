// The files of the chat scene (spec 28.14): a brief the owner sent, and a
// chart and a draft an agent shared, kept on the made-up computer.

import type { PhoneChatFile } from "../lib/protocol.gen";
import type { FakePhone } from "./fake";
import { fileKey } from "./files";

export const brief: PhoneChatFile = {
  file: { kind: "attachment", attachmentId: "att_brief" },
  name: "brief.pdf",
  mediaType: "application/pdf",
  size: 182_000,
};

export const chart: PhoneChatFile = {
  file: { kind: "bot_file", botId: "bot_2", path: "out/alcance.png" },
  name: "alcance.png",
  mediaType: "image/png",
  size: 64_000,
};

export const draft: PhoneChatFile = {
  file: { kind: "bot_file", botId: "bot_2", path: "out/post.docx" },
  name: "post.docx",
  mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  size: 24_000,
};

/** A bar chart on a canvas; none in a test's DOM, which has no canvas. */
function drawChart(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === "undefined" || navigator.userAgent.includes("jsdom")) {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d");
  if (!pen) {
    return null;
  }
  pen.fillStyle = "#fff8f4";
  pen.fillRect(0, 0, width, height);
  const bars = [0.35, 0.5, 0.42, 0.7, 0.9];
  const step = width / (bars.length * 2 + 1);
  bars.forEach((value, index) => {
    const tall = value * height * 0.8;
    pen.fillStyle = index === bars.length - 1 ? "#FF7A59" : "#F2C1AE";
    pen.fillRect(step * (index * 2 + 1), height * 0.92 - tall, step, tall);
  });
  return canvas;
}

/** Puts the scene's files on the made-up computer. */
export async function seedFiles(phone: FakePhone): Promise<void> {
  if (typeof URL.createObjectURL === "function" && !navigator.userAgent.includes("jsdom")) {
    // Real addresses, so the opened picture shows.
    phone.fileUrls = {
      make: (blob) => URL.createObjectURL(blob),
      drop: (url) => URL.revokeObjectURL(url),
    };
  }
  const whole = drawChart(640, 400);
  const blob = whole && (await new Promise<Blob | null>((done) => whole.toBlob(done, "image/png")));
  const small = drawChart(320, 200);
  phone.computerFiles[fileKey(chart.file)] = {
    ...(small ? { thumb: small.toDataURL("image/jpeg", 0.7) } : {}),
    ...(blob ? { blob } : {}),
  };
  phone.computerFiles[fileKey(brief.file)] = {
    blob: new Blob(["%PDF-1.4\n"], { type: brief.mediaType }),
  };
  phone.computerFiles[fileKey(draft.file)] = {
    blob: new Blob(["post"], { type: draft.mediaType }),
  };
}
