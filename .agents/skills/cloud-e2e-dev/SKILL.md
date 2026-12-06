---
name: cloud-e2e-dev
description: Create a real cloud workspace from this branch's dev API, gate and desktop running in a cloud box, and watch the desktop reach it. Use when a change to cloud workspace create, wake or access must be checked against a real box instead of seeded rows.
---

# Cloud workspace end to end from a cloud box

A box that a dev API creates cannot call that API back on `localhost`.
`scripts/cloud-e2e-dev.ts` fixes that for one session. It checks that nothing
it holds can reach production, starts the gate, and opens a tunnel in front of
the API. The tunnel admits a request only when its
`x-superset-sandbox-credential` is valid for `SANDBOX_GATE_SECRET`, which the
box's firewall adds. The proxy removes `cookie` and `authorization`, so the API
sees the request only as that box. Then the script sets `SANDBOX_API_URL` to
the tunnel and restarts the API. Ctrl-C, SIGTERM or closing the terminal stops
the tunnel and the gate, removes `SANDBOX_API_URL` from `.env`, and restarts the
API again.

The box runs the released host-service bundle, not this branch's. This checks
API, gate and desktop changes. A host-service change needs a published bundle.

## Before the first run

- `cloudflared` on `PATH`, a pinned release:
  `curl -fsSL -o ~/.local/bin/cloudflared https://github.com/cloudflare/cloudflared/releases/download/2026.11.0/cloudflared-linux-amd64 && chmod +x ~/.local/bin/cloudflared`.
- `.env` holds `VERCEL_SANDBOX_TOKEN`, `VERCEL_SANDBOX_TEAM_ID` and
  `VERCEL_SANDBOX_PROJECT_ID` for the dev project `sandboxes-development`. The
  API refuses environment variables named `VERCEL_SANDBOX_*`, so set them on the
  cloud environment as `E2E_VERCEL_SANDBOX_TOKEN`, `E2E_VERCEL_SANDBOX_TEAM_ID`
  and `E2E_VERCEL_SANDBOX_PROJECT_ID`. On a workspace's first boot,
  `.paradev/setup.cloud.sh` writes them into `.env` without the `E2E_` prefix. A
  workspace made before they were set keeps the template's fakes, and Vercel
  refuses a create with those.
- A box made before the values were right does not need a new box. Setting a
  secret on the environment pushes the environment to the running box's
  host-service, and a terminal it opens after that has the new values: a new
  desktop terminal, or
  `superset terminals create --workspace "$SUPERSET_SANDBOX_WORKSPACE_ID"`.
  Shells and tmux windows from before keep the old ones. In such a terminal,
  from the repository root, this rewrites the three lines in place and prints
  no value:

  ```bash
  bun -e '
  const lines = (await Bun.file(".env").text()).split("\n").map((line) => {
    const key = line.match(/^VERCEL_SANDBOX_(TOKEN|TEAM_ID|PROJECT_ID)=/)?.[1];
    if (!key) return line;
    const value = process.env[`E2E_VERCEL_SANDBOX_${key}`] ?? "";
    if (!/^[\w-]+$/.test(value)) throw new Error(`E2E_VERCEL_SANDBOX_${key} is not one value`);
    return `VERCEL_SANDBOX_${key}=${value}`;
  });
  await Bun.write(".env", lines.join("\n"));'
  ```
- The dev project holds the agent-tools drive of the bundle the seeded
  environment boots, `agent-tools-<region>-<bundle sha 12>`. Only a release
  publishes it (`packages/sandbox/src/agent-tools.ts`), into the project it
  releases to, so after a new bundle the dev project has none until someone
  who runs releases publishes it there. Without it every create fails with
  `Drive not found`. Do not publish it from an e2e session.
- The database branch is a copy of production's schema, and setup does not
  migrate it. After a rebase brings new migrations, run `bun run db:migrate`;
  the first check below proves the branch is not production's.
- The dev stack runs in tmux window `paradev:stack` (`.paradev/dev-stack.cloud.sh`),
  because the script restarts the API there.
- The desktop signs in as the dev account, never as a person. Setup copies the
  box owner's auth token, so the desktop opens in their session. In Settings,
  Account, sign out (this ends that session in this box's database branch
  only), then choose "Sign in as Local Admin (dev)". The desktop's dev window
  starts without CDP; to drive it, respawn the window with
  `RENDERER_REMOTE_DEBUG_PORT` set (`tmux respawn-window -k -t paradev:desktop`
  with the command of `.paradev/dev-stack.cloud.sh` and that variable added).

## Run

```bash
PATH="$HOME/.local/bin:$PATH" bun scripts/cloud-e2e-dev.ts
```

Keep it running in its own terminal for the whole session. It stops with the
reason on the first failed check:

| Check | Stops |
|:--|:--|
| `DATABASE_URL` and `DATABASE_URL_UNPOOLED` are not on Neon's default branch | the dev API writing to the production database |
| the production gate answers 401 to a ticket signed with the local `SANDBOX_GATE_SECRET` | tickets and box credentials that production accepts |
| `VERCEL_SANDBOX_PROJECT_ID` is not production's `sandboxes` project | the dev API creating, stopping or deleting boxes in production |
| Vercel returns that project for `VERCEL_SANDBOX_TOKEN` and `VERCEL_SANDBOX_TEAM_ID` | a session that fails only at the first create, on a token that is not real (a value pasted from the wrong clipboard is not one of the template fakes) |
| the dev project has the seeded environment's agent-tools drive | a session whose every create fails with `Drive not found` |
| through the tunnel, a request with a junk box credential gets 403 | a public URL onto a dev API that signs in with known credentials |

After the checks, and before the gate starts, the script gives the dev account
an environment to create from. It signs in to the local API as the dev account
and, in that session's active organization, records the GitHub installation
`e2e-dev-installation` and the public repository `octocat/Hello-World`, then
creates the environment `e2e-dev-env` through `environment.create`. A public
repository clones without an installation token, so no person's GitHub is
needed. A second run changes nothing. The desktop must show the organization the
script names; switch to it in the organization menu if it does not.

Quick tunnels are rate limited (`429` from `trycloudflare.com`). Wait a few
minutes; do not loop the script.

## The journey

Drive the dev desktop as `.agents/skills/cdp-verification/SKILL.md` says.

1. Create a cloud workspace named `e2e-dev-<something>` and send a first prompt.
2. Record the time of three milestones, measured from the send: the message is
   on screen, the box is ready (row `awake`), the agent is working. The test box
   has no model key, so the agent's turn can fail after it starts.
3. Archive every `e2e-dev-*` workspace before you stop the script.

Expected in a dev box, not failures:

- "Failed to load branches" in the composer. The desktop reads a cloud
  repository's branches through this box's `gh`, which has no GitHub sign-in.
  The create uses the repository's default branch.
- Send takes about 9 s before the create reaches the API. The desktop waits
  for `environment.list`, whose cloud access check reads the billing cache, and
  `KV_REST_API_URL` is the template's fake host. `@upstash/redis` retries a
  failed read 5 times (about 4.3 s), and the check reads twice.
- About 33 host-services: the desktop starts one per organization of the dev
  account, which the production copy gives many probe organizations.

If the script dies without its exit handler (`kill -9`), run
`pkill -x cloudflared` and stop the gate's `wrangler dev`. The orphaned tunnel
forwards to a closed port. The `SANDBOX_API_URL` line stays in `.env` until the
next run removes it.
