// The public repository, github.com/httpsphl/botloft (spec 15.5): Botloft's
// releases, the page people read, the license and the third-party notices,
// the security policy and the issue forms. No source ever goes there. Its
// pages live in public-repo/ here; the LICENSE, the notices and the README's
// pictures come from the source tree.
//
//   node app/scripts/public-repo.mjs stage <dir>   writes what the public repository holds
//                                                  into <dir>
//   node app/scripts/public-repo.mjs push          clones it into .dev/public-repo, stages
//                                                  into it, commits and pushes
//   node app/scripts/public-repo.mjs guard         installs the pre-push hook that keeps this
//                                                  source out of every repository but
//                                                  httpsphl/botloft-source
//
// `stage` copies only text pages, issue forms and pictures, so source cannot
// leave by this road, and `push` refuses a clone that holds source.

import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { root } from "./workspace.mjs";

const PUBLIC = "httpsphl/botloft";
const SOURCE = "httpsphl/botloft-source";
const ALLOWED = /(^LICENSE$|\.md$|\.yml$|\.png$|\.gif$|\.jpg$|\.svg$)/;
/** Files that only the source tree has: a clone holding one is not the public repository. */
const SOURCE_MARKS = ["Cargo.toml", "crates", "app", "CLAUDE.md"];

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

function copy(from, to) {
  const name = relative(root, from);
  if (!ALLOWED.test(from.split(/[\\/]/).pop())) {
    throw new Error(`${name} is not a page, a form or a picture: it stays private`);
  }
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}

function stage(dir) {
  if (!dir) {
    throw new Error("usage: public-repo.mjs stage <dir>");
  }
  const target = resolve(dir);
  const pages = join(root, "public-repo");
  for (const file of files(pages)) {
    copy(file, join(target, relative(pages, file)));
  }
  copy(join(root, "LICENSE"), join(target, "LICENSE"));
  copy(join(root, "THIRD-PARTY-NOTICES.md"), join(target, "THIRD-PARTY-NOTICES.md"));
  const readme = readFileSync(join(pages, "README.md"), "utf8");
  const pictures = new Set(readme.match(/docs\/assets\/[\w.-]+/g) ?? []);
  for (const picture of pictures) {
    copy(join(root, picture), join(target, picture));
  }
  console.log(`staged the public repository in ${target} (${pictures.size} pictures)`);
}

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function push() {
  const clone = join(root, ".dev", "public-repo");
  if (existsSync(join(clone, ".git"))) {
    git(clone, "fetch", "origin");
    git(clone, "reset", "--hard", "origin/main");
  } else {
    mkdirSync(dirname(clone), { recursive: true });
    execFileSync("gh", ["repo", "clone", PUBLIC, clone], { stdio: "inherit" });
  }
  const url = git(clone, "remote", "get-url", "origin");
  if (!/github\.com[:/]httpsphl\/botloft(\.git)?$/.test(url)) {
    throw new Error(`${clone} points at ${url}, not ${PUBLIC}`);
  }
  const marks = SOURCE_MARKS.filter((name) => existsSync(join(clone, name)));
  if (marks.length > 0) {
    throw new Error(
      `${PUBLIC} holds ${marks.join(", ")}: that is the source, not the public repository`,
    );
  }
  for (const name of readdirSync(clone)) {
    if (name !== ".git") {
      rmSync(join(clone, name), { recursive: true, force: true });
    }
  }
  stage(clone);
  git(clone, "add", "--all");
  if (git(clone, "status", "--porcelain") === "") {
    console.log("the public repository is up to date");
    return;
  }
  git(clone, "commit", "--quiet", "-m", "docs: update the public pages");
  execFileSync("git", ["push", "origin", "HEAD:main"], { cwd: clone, stdio: "inherit" });
}

/** The hook goes in the shared hooks folder, so every worktree has it. */
function guard() {
  const common = resolve(root, git(root, "rev-parse", "--git-common-dir"));
  const hooks = join(common, "hooks");
  mkdirSync(hooks, { recursive: true });
  copyFileSync(join(root, "deploy", "git", "pre-push"), join(hooks, "pre-push"));
  console.log(`pre-push guard installed in ${hooks}: pushes go only to ${SOURCE}`);
}

const [step, arg] = process.argv.slice(2);
if (step === "stage") {
  stage(arg);
} else if (step === "push") {
  push();
} else if (step === "guard") {
  guard();
} else {
  throw new Error("usage: public-repo.mjs stage <dir>|push|guard");
}
