// A link to a file on this computer in an agent's reply (spec 15.3), which
// Antigravity writes for every file it names:
// `[home.html](file:///C:/work/home.html)`.

/** The path such a link names, as the daemon writes paths; null for others. */
export function fileOf(href: string | undefined): string | null {
  const named = /^file:\/\/(?:localhost)?(\/[^?#]*)/i.exec(href ?? "")?.[1];
  if (named === undefined) {
    return null;
  }
  try {
    const path = decodeURIComponent(named);
    // `/C:/work` is `C:\work`; elsewhere the path is as it is.
    return /^\/[a-z]:\//i.test(path) ? path.slice(1).replaceAll("/", "\\") : path;
  } catch {
    return null;
  }
}
