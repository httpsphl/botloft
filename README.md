# Botloft (source)

The private source of Botloft. Botloft is closed source: nothing in this repository is published.

- **The public repository** is [httpsphl/botloft](https://github.com/httpsphl/botloft): the
  releases, the page people read, the issues and the security policy. Its pages live in
  [`public-repo/`](public-repo/) and go out with `node app/scripts/public-repo.mjs push`, which
  copies only pages, forms and pictures. Never push this source there: run
  `node app/scripts/public-repo.mjs guard` once per clone, and the `pre-push` hook refuses any
  remote but `httpsphl/botloft-source`.
- **The design** lives in [`docs/spec.md`](docs/spec.md) (in Portuguese); the working rules in
  [`CLAUDE.md`](CLAUDE.md). Section 15.5 of the spec says how releases are made.
- **License:** [LICENSE](LICENSE). Free for personal use; commercial use needs written permission.

## Development

Requirements: Rust stable (the MSVC toolchain on Windows), Node.js 24 and pnpm. On Linux, the app
also needs the desktop libraries Tauri uses (on Ubuntu: `libwebkit2gtk-4.1-dev`,
`libayatana-appindicator3-dev`, `librsvg2-dev`, `libxdo-dev`). Running real agents also needs an
engine installed and signed in: Claude Code (the native `claude` executable), Antigravity (`agy`)
or Codex.

```powershell
# Daemon and libraries
cargo build -p botloftd
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo fmt --all --check

# Desktop app
cd app
pnpm install
pnpm tauri dev
pnpm dev          # the UI alone in a browser, with a fake daemon and sample crews
pnpm dev:site     # the public site, in the same way
pnpm check        # typecheck + Biome + Vitest
pnpm bundle       # this system's packages with the daemon inside: NSIS, .deb and AppImage, or .dmg
```

Set `BOTLOFT_HOME` to an absolute path such as `$PWD\.dev\home` during development so the daemon
never touches a real installation in `%LOCALAPPDATA%\Botloft`.

The test suite runs on GitHub Actions only before a release (`release.yml` calls `ci.yml`) or by
hand, since hosted runners cost money in a private repository: check what you changed before
merging.

```
crates/botloft-core    domain types, IDs, message envelope, protocol types
crates/botloft-store   SQLite storage and migrations
crates/botloftd        the daemon
crates/botloft-cloud   the account server, the phone page and the public site
app/                   Tauri v2 + React desktop app, phone page and public site
deploy/                the server installer, the Docker image and the cloud server
docs/                  specification and ADRs
public-repo/           the pages of the public repository
```
