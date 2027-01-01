# Developing Paradev

This guide is for contributors building Paradev from source. If you just want to use Paradev, [download the macOS app](https://github.com/paradevai/paradev/releases/latest) instead.

## Prerequisites

| Tool | Install |
|:-----|:--------|
| [Bun](https://bun.sh/) v1.4.3+ (pinned in `.bun-version`) | `curl -fsSL https://bun.sh/install \| bash` |
| [Docker](https://docs.docker.com/get-docker/) | Docker Desktop or OrbStack |
| `jq` | `brew install jq` |
| Git 2.20+ and [`gh`](https://cli.github.com/) | `brew install gh` |

macOS is the primary supported platform. Linux (the cloud-sandbox default) and Windows are
secondary; Windows covers a smaller surface — see [Windows](#windows).

## Windows

Two routes, different coverage:

| Route | Covers |
|:-----|:-------|
| Native Windows (PowerShell) | `bun install`, `bun run dev` for the api / web / relay dev servers, pure `bun test` suites, `bun run typecheck`, `bun run check:windows`, `bun run check:toolchain` |
| WSL2 (Ubuntu) | the full stack, including the desktop app, terminal persistence, and native module builds |

Native Windows does not cover desktop packaging (`.github/workflows/build-desktop.yml` builds macOS
and Linux only), the desktop terminal stack end to end (the pty-daemon and terminal-host socket
builders are named-pipe aware — `packages/pty-daemon/src/socket-path.ts` and
`apps/desktop/src/main/lib/terminal-host/socket-path.ts` — but that path has not been run on a real
Windows build), or native module rebuilds (`node-pty`, `better-sqlite3`, `@parcel/watcher`) without
Visual Studio C++ Build Tools. `postinstall` skips those rebuilds on Windows automatically; set
`SUPERSET_FORCE_NATIVE_REBUILD=1` to run them.

### WSL2 (recommended for the full stack)

```powershell
wsl --install -d Ubuntu
```

```bash
sudo apt-get update && sudo apt-get install -y git curl jq
curl -fsSL https://bun.sh/install | bash
git clone https://github.com/paradevai/paradev.git ~/paradev && cd ~/paradev
./.paradev/setup.local.sh
bun run dev
```

Keep the clone in the Linux filesystem (`~/paradev`); a `/mnt/c` path makes installs and file
watching slow.

### Docker Desktop

`./.paradev/setup.local.sh` starts the local Postgres, neon-proxy, Redis, and serverless-redis-http
containers with `docker compose` on the root `docker-compose.yml`. Docker Desktop must be running
with the WSL2 backend, and the distro enabled under Settings → Resources → WSL integration: the
script runs `docker info` and stops if Docker is unreachable.

Setup, gaps, and verification: [`docs/windows.md`](docs/windows.md).

## Run it from a Paradev workspace

```bash
git clone https://github.com/paradevai/paradev.git
```

Add the clone to the installed Paradev app and create a workspace for your
change. Paradev creates that workspace as an isolated git worktree. In the new
workspace terminal, run:

```bash
./.paradev/setup.local.sh
bun run dev
```

Run `setup.local.sh` separately in every new worktree before `bun run dev`. The
setup and workspace-specific app identity allow the development desktop app to
run alongside the installed Paradev app and development apps from other
worktrees.

**You do not need a Neon account, Stripe keys, or any other third-party
credentials.** `.env.local.example` ships fake placeholders that pass env
validation, and `setup.local.sh` runs everything against a local Docker stack.

### What `setup.local.sh` does

1. Copies `.env.local.example` → `.env`
2. Allocates a per-workspace port range so multiple worktrees don't collide
3. Brings up Postgres + neon-proxy + Redis (behind an HTTP shim, for the relay) via `docker compose` (project-scoped to this worktree)
4. Runs `bun install` and `bun run db:migrate`
5. Seeds a `Local Admin` dev account via `bun run db:seed-dev`
6. Writes a gitignored `.paradev/config.local.json` overlay so subsequent worktrees automatically use this setup

Re-run the script any time to refresh the workspace. To tear the local DB stack down:

```bash
./.paradev/teardown.local.sh
```

### Signing in

After `bun run dev`, open the web app and click the **"Sign in as dev"** button on the sign-in page (also available in the desktop sign-in screen). Or use the credentials directly:

- Email: `admin@local.test`
- Password: `supersetdev`

The dev sign-in button and email/password auth are gated on `NODE_ENV=development`. They don't ship in production.

## Manual setup (advanced)

If you need to point at real Neon / third-party services instead of the local Docker stack:

```bash
cp .env.example .env             # fill in real Neon, Stripe, etc. credentials
bun install
bun run dev
```

## Building the desktop app

```bash
bun run build
open apps/desktop/release
```

## Common commands

```bash
bun dev                # Start the api, web, and desktop dev servers
bun run dev:all        # Start every dev server in the monorepo
bun test               # Run tests
bun run lint:fix       # Fix lint + format
bun run typecheck      # Type-check all packages
bun run check:i18n     # Regenerate and audit translation catalogs
bun run build          # Build the desktop app
```

See [`AGENTS.md`](./AGENTS.md) for repo structure, monorepo conventions, and database/migration workflow.

## Troubleshooting

- **Dev desktop exits while the installed app is running**: launch development
  from a Paradev workspace instead of the repository's main checkout, run
  `./.paradev/setup.local.sh` in that worktree, then run `bun run dev` again.
- **Port collision**: `setup.local.sh` allocates a fresh port window per worktree. If you ran the script before this change landed, re-run it to migrate.
- **DB connection errors after pulling main**: re-run `./.paradev/setup.local.sh`; it's idempotent and will apply any new migrations.
- **Stuck Docker stack**: `./.paradev/teardown.local.sh` then re-run setup.

## Contributing

See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for the PR process and code-of-conduct expectations.
