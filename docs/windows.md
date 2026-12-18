# Windows support

Paradev is developed on macOS and ships macOS and Linux builds. Windows is a
supported **development** platform for the web, API, CLI, and test surface; the
desktop app is not released for Windows.

## Support matrix

| Component | Native Windows | WSL2 |
|:--|:--|:--|
| `bun install` + `postinstall` | Yes | Yes |
| `apps/web`, `apps/api`, `apps/marketing`, `apps/docs` | Yes | Yes |
| `apps/relay`, `apps/gate`, `apps/realtime` (wrangler) | Yes | Yes |
| Tests, typecheck, lint, `check:windows` | Yes | Yes |
| CLI, SDK, MCP server | Yes | Yes |
| Desktop app (`apps/desktop`) | Not supported | Partial (WSLg) |
| Desktop installer | Not released | n/a |
| Native module rebuild | With VS C++ Build Tools | With `build-essential` |
| Local Postgres/Redis stack | Docker Desktop | Docker |

## Prerequisites (native Windows)

- [Bun](https://bun.sh) 1.4.3+ (`bun --version`)
- Node.js 22+ (the Next.js dev servers run on Node)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) for the local
  Postgres + Redis stack
- Git for Windows, and `jq` only if you run the shell setup script
- **Git long paths enabled.** The desktop route tree nests deeper than Windows'
  260-character `MAX_PATH`, so a clone fails without it:

  ```powershell
  git config --global core.longpaths true
  ```

- Optional: Visual Studio Build Tools with the C++ workload, needed to rebuild
  `better-sqlite3`, `node-pty`, and `@parcel/watcher` against Electron

## Run it

```powershell
bun install
bun run dev
```

`bun run dev` starts `apps/api`, `apps/web`, `apps/desktop`, and `apps/relay`.
On Windows the desktop app is not expected to start; use
`bun run dev:web` or filter the apps you need:

```powershell
bunx turbo run dev --filter=@superset/api --filter=@superset/web
```

The dev servers read the monorepo root `.env` through
`scripts/dev-server.ts`, so no POSIX shell is involved.

### Database

The local stack lives in `docker-compose.yml` and is normally started by
`.paradev/setup.local.sh`, which is bash-only. On native Windows, start the
services yourself and write `.env`:

```powershell
docker compose up -d
Copy-Item .env.local.example .env
bun run db:migrate
bun run db:seed-dev
```

Sign in with `admin@local.test` / `supersetdev` in development.

## Native module rebuild

`postinstall` skips the Electron native rebuild on Windows because it needs
MSVC. Most contributors do not need it. To run it:

```powershell
$env:SUPERSET_FORCE_NATIVE_REBUILD = "1"
bun run --filter=@superset/desktop install:deps
```

## Building the Windows installer locally (experimental)

`.github/workflows/build-desktop-windows.yml` is the supported path. Locally,
`bun run --filter=@superset/desktop package -- --win` needs Visual Studio C++
Build Tools (the Electron ABI rebuild) **and** Windows Developer Mode:
electron-builder's `winCodeSign` archive contains macOS symlinks, and Windows
refuses to create them without that privilege.

To smoke-test the packaging pipeline without either:

```powershell
bun run --cwd apps/desktop copy:native-modules
.\node_modules\.bin\electron-builder.exe --config electron-builder.ts `
  --publish never --win "-c.npmRebuild=false" "-c.win.signAndEditExecutable=false"
```

That produces `apps/desktop/release/Paradev-<version>-x64.exe` and `latest.yml`,
but the native modules are built for Node, not Electron, so the app will not run.

## Known gaps

- **Desktop app.** Electron main runs native modules (`better-sqlite3`,
  `node-pty`, `@parcel/watcher`, `native-keymap`) that need an MSVC build, and
  there is no Windows release or signing pipeline. The installer config exists
  in `apps/desktop/electron-builder.ts` but is not exercised.
- **pty-daemon.** The transport is named-pipe aware (`packages/pty-daemon/src/socket-path.ts`)
  and process-tree killing uses `taskkill` (`packages/pty-daemon/src/process-tree.ts`),
  but the desktop terminal stack around it has not been run end to end on Windows.
- **Setup scripts.** `.paradev/setup.local.sh` and the `apps/mobile`,
  `apps/review-host`, and `packages/sandbox` scripts are POSIX-only and run under
  WSL or CI. `dev:realtime` and `release:canary` are TypeScript and run anywhere.
- **Desktop installer.** `.github/workflows/build-desktop-windows.yml` builds one on
  `windows-latest` (manual dispatch only). It has not completed a successful run yet.
- **Packaged tooling.** `packages/macos-process-metrics` is a macOS-only addon;
  the desktop loads it in a `try`/`require` and degrades elsewhere.

## Verifying your setup

```powershell
bun install                                  # postinstall is TypeScript, no bash
bun run check:toolchain                      # Bun, Node, Docker, MSVC
bun run check:windows                        # no shell-only package scripts
bun test scripts/dev-server.test.ts          # dev-server env/argv logic
bun test packages/pty-daemon/src/socket-path.test.ts
bun run typecheck                            # per-package tsc
```

`check:windows` scans every `package.json` script plus `scripts/**/*.ts` for
POSIX shell wrappers and fails CI on a regression. Every `package.json` script is
shell-free; a new `sh -c` or `.sh` invocation fails the guard.

## Recommended WSL2 route

For the full stack, including the desktop app:

```powershell
wsl -d Ubuntu
```

```bash
# inside WSL2, with Docker installed
git clone https://github.com/paradevai/paradev.git ~/paradev
cd ~/paradev
./.paradev/setup.local.sh
bun run dev
```

Clone inside the Linux filesystem, not on `/mnt/c` or `/mnt/e`: the working
tree is large and the 9p bridge is slow. WSLg displays the Electron window on
Windows 11.
