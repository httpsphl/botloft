// Release steps for .github/workflows/release.yml (spec 15.5, 15.7).
//
//   node app/scripts/release.mjs check            the tag matches the workspace version
//   node app/scripts/release.mjs news             what this version brings is written, for
//                                                 the app to tell the owner (spec 15.8)
//   node app/scripts/release.mjs stage <system>   this system's release files, with their
//                                                 final names, in target/release/bundle/release,
//                                                 and <system>.json saying what they are
//   node app/scripts/release.mjs publish <run>    on the owner's computer: a draft release in
//                                                 the public repository with what every system
//                                                 of workflow run <run> staged, and latest.json
//
// Each system builds on its own runner: windows, linux and macos. Windows
// carries the setup window people download (`-setup.exe`, from `pnpm
// bundle:setup`) and the NSIS installer the in-app updater runs
// (`-update.exe`). Linux carries an AppImage and a .deb; macOS a .dmg and
// the .app.tar.gz the updater installs. Each updater file comes with its
// signature. latest.json, the feed the updater reads from the latest
// published release, names one file per system and installer; a draft is
// invisible to it until the owner publishes the release.
//
// The source repository is private; the releases live in a public one with
// no source (spec 15.5). The workflow keeps the staged files as artifacts of
// its run, and `publish` takes them from there with the owner's own GitHub
// sign-in, so no token of the public repository sits in the private one. The
// draft's notes open with the SHA-256 of every download.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { root, workspaceVersion } from "./workspace.mjs";

const tag = process.env.GITHUB_REF_NAME ?? "";
/** Where people download Botloft and the updater looks: no source in it. */
const RELEASES = process.env.BOTLOFT_RELEASES_REPO ?? "httpsphl/botloft";
/** The private repository whose workflow builds the files. */
const SOURCE = process.env.BOTLOFT_SOURCE_REPO ?? "httpsphl/botloft-source";
const bundle = join(process.env.CARGO_TARGET_DIR ?? join(root, "target"), "release", "bundle");
const staged = join(bundle, "release");
const SYSTEMS = ["windows", "linux", "macos", "server-x86_64", "server-aarch64"];

function check() {
  const version = workspaceVersion();
  if (tag !== `v${version}`) {
    throw new Error(`tag ${tag || "(none)"} does not match the workspace version ${version}`);
  }
  console.log(`releasing ${version}`);
}

/**
 * What `version` brings, in each language, for the feed: the app shows it
 * before the update and tells it in full after. Node reads these files as
 * they are; they only hold text.
 */
async function newsOf(version) {
  const news = {};
  for (const locale of ["en", "pt-BR", "es"]) {
    const { releases } = await import(`../src/i18n/${locale}/releases.ts`);
    if (!releases[version]) {
      throw new Error(`write what ${version} brings in app/src/i18n/${locale}/releases.ts`);
    }
    news[locale] = Object.values(releases[version]);
  }
  return news;
}

/** The one file in `bundle/<dir>` whose name ends with `suffix`. */
function built(dir, suffix) {
  const found = readdirSync(join(bundle, dir)).filter((name) => name.endsWith(suffix));
  if (found.length !== 1) {
    throw new Error(`expected one *${suffix} in bundle/${dir}, found ${found.length}`);
  }
  return join(bundle, dir, found[0]);
}

/** What each system ships: [final name, built file, updater key or null]. */
function outputs(system, version) {
  if (system === "windows") {
    const exe = `Botloft_${version}_x64-setup.exe`;
    return [
      [`Botloft_${version}_x64-setup.exe`, join(bundle, "setup", exe), null],
      [`Botloft_${version}_x64-update.exe`, join(bundle, "nsis", exe), "windows-x86_64"],
    ];
  }
  if (system === "linux") {
    return [
      [
        `Botloft_${version}_amd64.AppImage`,
        built("appimage", ".AppImage"),
        "linux-x86_64-appimage",
      ],
      [`Botloft_${version}_amd64.deb`, built("deb", ".deb"), "linux-x86_64-deb"],
    ];
  }
  // The daemon alone for a Linux server, with its SHA-256 for the installer
  // to check and the updater's signature for `botloftd update`, and the
  // installer itself once (spec 42.3, 42.11).
  if (system.startsWith("server-")) {
    const arch = system.slice("server-".length);
    const archive = `botloftd-linux-${arch}.tar.gz`;
    const files = [[archive, join(bundle, "server", archive), null, { sha256: true, sig: true }]];
    if (arch === "x86_64") {
      files.push(["install.sh", join(root, "deploy", "server", "install.sh"), null]);
    }
    return files;
  }
  if (system === "macos") {
    const arch = process.arch === "arm64" ? "aarch64" : "x86_64";
    return [
      [`Botloft_${version}_${arch}.dmg`, built("dmg", ".dmg"), null],
      [`Botloft_${version}_${arch}.app.tar.gz`, built("macos", ".app.tar.gz"), `darwin-${arch}`],
    ];
  }
  throw new Error(`usage: release.mjs stage ${SYSTEMS.join("|")}`);
}

/**
 * Copies this system's files under their final names, with the updater's
 * signatures, and writes <system>.json for `publish`.
 */
function stage(system) {
  const version = workspaceVersion();
  mkdirSync(staged, { recursive: true });
  const manifest = { files: [], updater: {} };
  for (const [name, from, key, extra] of outputs(system, version)) {
    copyFileSync(from, join(staged, name));
    manifest.files.push(name);
    if (extra?.sha256) {
      writeFileSync(join(staged, `${name}.sha256`), `${sha256(join(staged, name))}  ${name}\n`);
      manifest.files.push(`${name}.sha256`);
    }
    // Signed when the release has the updater's key (spec 42.11).
    if (extra?.sig && existsSync(`${from}.sig`)) {
      copyFileSync(`${from}.sig`, join(staged, `${name}.sig`));
      manifest.files.push(`${name}.sig`);
    }
    if (key) {
      copyFileSync(`${from}.sig`, join(staged, `${name}.sig`));
      manifest.files.push(`${name}.sig`);
      const signature = readFileSync(`${from}.sig`, "utf8").trim();
      manifest.updater[key] = { file: name, signature };
    }
  }
  writeFileSync(join(staged, `${system}.json`), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`staged ${system} in ${staged}`);
  for (const name of manifest.files.filter(isDownload)) {
    console.log(`  ${sha256(join(staged, name))}  ${name}`);
  }
}

/** A file people download, not a signature or a checksum beside one. */
function isDownload(name) {
  return !name.endsWith(".sig") && !name.endsWith(".sha256");
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** The manifests every system staged, in a fixed order. */
function manifests() {
  return SYSTEMS.filter((system) => existsSync(join(staged, `${system}.json`))).map((system) => ({
    system,
    ...JSON.parse(readFileSync(join(staged, `${system}.json`), "utf8")),
  }));
}

/** The start of the release notes: how to check a download, and how to install off Windows. */
function notes(all) {
  const downloads = all.flatMap(({ files }) => files.filter(isDownload));
  const rows = downloads
    .map((name) => `| \`${name}\` | \`${sha256(join(staged, name))}\` |`)
    .join("\n");
  return `### Verify your download

| File | SHA-256 |
|---|---|
${rows}

How releases are made, how to check a download and what Botloft changes on your computer: [Code signing policy](https://github.com/${RELEASES}/blob/main/docs/code-signing-policy.md).

### Linux and macOS (preview)

Not tried on many computers yet: please [open an issue](https://github.com/${RELEASES}/issues/new/choose) for anything that does not work.

- **Linux:** the \`.deb\` for Debian and Ubuntu, or the \`.AppImage\` for any other distribution (make it executable first).
- **macOS (Apple Silicon):** Apple has not notarized the app yet. Open the \`.dmg\`, drag Botloft to Applications and open it once; then allow it in System Settings → Privacy & Security → Open Anyway.
${serverNotes(downloads)}`;
}

/** How to put Botloft on a Linux server, when this release has it (spec 42.3). */
function serverNotes(downloads) {
  if (!downloads.includes("install.sh")) {
    return "";
  }
  return `
### On a Linux server (preview)

Botloft can run on your own Linux server (x86_64 or arm64), with nobody at its screen. As root, or with sudo:

\`\`\`
curl -fsSL https://github.com/${RELEASES}/releases/latest/download/install.sh | sh
\`\`\`

It installs Botloft as a service, with a user of its own, and Claude Code for the agents, then says how to sign in to Claude and to connect the app (\`sudo botloftd pair\`).

With Docker instead, the image \`ghcr.io/${RELEASES}\` has Botloft, Claude Code and Chromium (\`:slim\` without a browser); see [Botloft in Docker](https://github.com/${RELEASES}/blob/main/docs/docker.md).
`;
}

/**
 * Puts the files every system of workflow run `run` staged into `staged`:
 * `gh run download` makes one folder per artifact.
 */
function download(run) {
  if (!/^\d+$/.test(run ?? "")) {
    throw new Error("usage: release.mjs publish <workflow run id>");
  }
  const from = join(bundle, "artifacts");
  rmSync(from, { recursive: true, force: true });
  rmSync(staged, { recursive: true, force: true });
  mkdirSync(staged, { recursive: true });
  execFileSync(
    "gh",
    ["run", "download", run, "--repo", SOURCE, "--pattern", "release-*", "--dir", from],
    { stdio: "inherit" },
  );
  for (const artifact of readdirSync(from)) {
    for (const name of readdirSync(join(from, artifact))) {
      copyFileSync(join(from, artifact, name), join(staged, name));
    }
  }
}

async function publish(run) {
  download(run);
  const version = workspaceVersion();
  const releaseTag = `v${version}`;
  const all = manifests();
  const absent = SYSTEMS.filter((system) => !all.some((found) => found.system === system));
  if (absent.length > 0) {
    throw new Error(`run ${run} staged nothing for ${absent.join(", ")}`);
  }
  const platforms = {};
  for (const { updater } of all) {
    for (const [key, { file, signature }] of Object.entries(updater)) {
      if (!file.includes(`_${version}_`)) {
        throw new Error(`${file} is not version ${version}: check out the release's commit`);
      }
      platforms[key] = {
        signature,
        url: `https://github.com/${RELEASES}/releases/download/${releaseTag}/${file}`,
      };
    }
  }
  const feed = {
    version,
    notes: "",
    // Not one of the updater's own fields: the app reads it from the raw feed.
    news: await newsOf(version),
    pub_date: new Date().toISOString(),
    platforms,
  };
  writeFileSync(join(staged, "latest.json"), `${JSON.stringify(feed, null, 2)}\n`);
  const files = [...all.flatMap(({ files }) => files), "latest.json"].map((name) =>
    join(staged, name),
  );
  const missing = files.filter((file) => !existsSync(file));
  if (missing.length > 0) {
    throw new Error(`staged files are missing:\n  ${missing.join("\n  ")}`);
  }
  console.log(
    `drafting ${releaseTag} in ${RELEASES} with ${all.map(({ system }) => system).join(", ")}`,
  );
  // The public repository's own `main` gets the tag when the owner publishes
  // the draft; its notes say nothing of the private pull requests.
  execFileSync(
    "gh",
    [
      "release",
      "create",
      releaseTag,
      ...files,
      "--repo",
      RELEASES,
      "--target",
      "main",
      "--draft",
      "--title",
      `Botloft ${version}`,
      "--notes",
      notes(all),
    ],
    { stdio: "inherit" },
  );
}

const [step, arg] = process.argv.slice(2);
if (step === "check") {
  check();
} else if (step === "news") {
  const { en } = await newsOf(workspaceVersion());
  console.log(en.map(({ title }) => `- ${title}`).join("\n"));
} else if (step === "stage") {
  stage(arg);
} else if (step === "publish") {
  await publish(arg);
} else {
  throw new Error("usage: release.mjs check|news|stage <system>|publish <workflow run id>");
}
