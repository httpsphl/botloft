// THIRD-PARTY-NOTICES.md: every crate and package that goes into what
// Botloft ships, with its license in full (spec 15.5). Botloft's own license
// points at it; the installer carries it, Settings > About and the public
// repository link to it.
//
//   node app/scripts/notices.mjs          writes THIRD-PARTY-NOTICES.md at the root
//   node app/scripts/notices.mjs check    fails when the file is not what the
//                                         dependencies say now (release.yml)
//
// Rust: the normal dependencies of the crates that ship (the daemon, the app
// and the setup window), for every platform. JavaScript: the app's production
// packages, which go into the app, the phone page and the site. Each license
// text is written once, with every package that uses it; for "MIT OR
// Apache-2.0" and the like, the MIT text is the one taken.

import { execFileSync, execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { root } from "./workspace.mjs";

const OUT = join(root, "THIRD-PARTY-NOTICES.md");
/** The standard texts for the packages that ship no license file. */
const STANDARD = [
  `MIT License

Copyright (c) the package's authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`,
  `BSD 3-Clause License

Copyright (c) the package's authors

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`,
];
const SHIPPED = ["botloftd", "botloft-app", "botloft-setup", "botloft-core", "botloft-store"];
const LICENSE_FILE = /^(licen[cs]e|copying|notice|copyright)([-._].*)?$/i;

/**
 * The license texts in a package's folder. When the package offers MIT
 * among others ("MIT OR Apache-2.0", "MIT/Apache-2.0"), only the MIT text
 * and any NOTICE.
 */
function licenseTexts(dir, expression) {
  if (!dir || !existsSync(dir)) {
    return [];
  }
  const found = readdirSync(dir)
    .filter((name) => LICENSE_FILE.test(name) && statSync(join(dir, name)).isFile())
    .sort()
    .map((name) => ({ name, body: text(join(dir, name)) }));
  if (/( OR |\/)/i.test(expression ?? "") && /\bMIT\b/.test(expression)) {
    const mit = found.filter(({ body }) => body.includes("Permission is hereby granted"));
    const notices = found.filter(({ name }) => /notice/i.test(name));
    if (mit.length > 0) {
      return [...mit, ...notices].map(({ body }) => body);
    }
  }
  return found.map(({ body }) => body);
}

function text(path) {
  return readFileSync(path, "utf8").replace(/\r\n/g, "\n").replace(/\s+$/, "");
}

/** Crates reachable from what ships, by normal dependencies. */
function crates() {
  const meta = JSON.parse(
    execFileSync("cargo", ["metadata", "--format-version", "1", "--locked"], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
    }),
  );
  const byId = new Map(meta.packages.map((pkg) => [pkg.id, pkg]));
  const nodes = new Map(meta.resolve.nodes.map((node) => [node.id, node]));
  const ours = new Set(meta.workspace_members);
  const queue = meta.packages.filter((pkg) => SHIPPED.includes(pkg.name)).map((pkg) => pkg.id);
  const seen = new Set(queue);
  while (queue.length > 0) {
    for (const dep of nodes.get(queue.pop())?.deps ?? []) {
      const normal = dep.dep_kinds.some((kind) => kind.kind === null);
      if (normal && !seen.has(dep.pkg)) {
        seen.add(dep.pkg);
        queue.push(dep.pkg);
      }
    }
  }
  return [...seen]
    .filter((id) => !ours.has(id))
    .map((id) => byId.get(id))
    .map((pkg) => {
      const dir = dirname(pkg.manifest_path);
      const texts = licenseTexts(dir, pkg.license);
      if (texts.length === 0 && pkg.license_file) {
        texts.push(text(join(dir, pkg.license_file)));
      }
      return {
        name: `${pkg.name} ${pkg.version}`,
        license: pkg.license ?? "see its license file",
        source: pkg.repository ?? `https://crates.io/crates/${pkg.name}/${pkg.version}`,
        texts,
      };
    });
}

/** The app's production packages. */
function packages() {
  const listed = JSON.parse(
    execSync("pnpm licenses list --prod --json", {
      cwd: join(root, "app"),
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    }),
  );
  return Object.values(listed)
    .flat()
    .flatMap((pkg) =>
      pkg.versions.map((version, i) => ({
        name: `${pkg.name} ${version}`,
        license: pkg.license,
        source: pkg.homepage ?? `https://www.npmjs.com/package/${pkg.name}/v/${version}`,
        texts: licenseTexts(pkg.paths?.[i] ?? pkg.paths?.[0], pkg.license),
      })),
    );
}

function render(all) {
  const groups = new Map();
  const bare = [];
  for (const pkg of all) {
    if (pkg.texts.length === 0) {
      bare.push(pkg);
      continue;
    }
    const body = pkg.texts.join("\n\n---\n\n");
    // The same license text, wrapped or spaced another way, is written once.
    const key = createHash("sha256").update(body.replace(/\s+/g, " ").toLowerCase()).digest("hex");
    const group = groups.get(key) ?? { body, users: [] };
    group.users.push(pkg);
    groups.set(key, group);
  }
  const line = (pkg) => `- ${pkg.name} (${pkg.license}): ${pkg.source}`;
  const byName = (a, b) => a.name.localeCompare(b.name, "en");
  const sections = [...groups.values()]
    .map((group) => ({ ...group, users: group.users.sort(byName) }))
    .sort((a, b) => byName(a.users[0], b.users[0]))
    .map(
      ({ body, users }) =>
        `## ${users[0].name}${users.length > 1 ? ` and ${users.length - 1} more` : ""}\n\n${users
          .map(line)
          .join("\n")}\n\n\`\`\`text\n${body.replace(/```/g, "'''")}\n\`\`\``,
    );
  const without = bare.length
    ? `\n\n## Packages that ship no license file\n\nThese come under the license named, in its standard text below; where they offer MIT, that is the one taken. The copyright belongs to each package's authors.\n\n${bare
        .sort(byName)
        .map(line)
        .join("\n")}\n\n${STANDARD.map((body) => `\`\`\`text\n${body}\n\`\`\``).join("\n\n")}`
    : "";
  return `# Third-party notices

Botloft includes the open source software below. Each part comes under its own license, given here
in full; Botloft's own license does not change them. The source of each part is at the address next
to its name.

${all.length} packages.

${sections.join("\n\n")}${without}
`;
}

const notices = render([...crates(), ...packages()]);
if (process.argv[2] === "check") {
  const now = existsSync(OUT) ? readFileSync(OUT, "utf8").replace(/\r\n/g, "\n") : "";
  if (now !== notices) {
    console.error("THIRD-PARTY-NOTICES.md is out of date: run node app/scripts/notices.mjs");
    process.exit(1);
  }
  console.log("THIRD-PARTY-NOTICES.md is up to date");
} else {
  writeFileSync(OUT, notices);
  console.log(`wrote ${OUT} (${Math.round(notices.length / 1024)} KB)`);
}
