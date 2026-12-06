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
  `VERCEL_SANDBOX_PROJECT_ID` for the dev project `sandboxes-development`.
  Set them on the cloud environment: `.paradev/setup.cloud.sh` writes them into
  the `.env` of a workspace on its first boot. A workspace made before they were
  set keeps the template's fakes, and Vercel refuses a create with those.
- The model key is `E2E_ANTHROPIC_API_KEY` on the cloud environment. A plain
  `ANTHROPIC_API_KEY` never reaches a box, because cloud workspaces drop it
  (`CLOUD_WORKSPACE_IGNORED_ENV_NAMES`), and agent CLIs do not read the
  `E2E_` name.
- The dev stack runs in tmux window `paradev:stack` (`.paradev/dev-stack.cloud.sh`),
  because the script restarts the API there.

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
| through the tunnel, a request with a junk box credential gets 403 | a public URL onto a dev API that signs in with known credentials |

Quick tunnels are rate limited (`429` from `trycloudflare.com`). Wait a few
minutes; do not loop the script.

## The journey

Drive the dev desktop as `.agents/skills/cdp-verification/SKILL.md` says.

1. The model key reaches the box only through its firewall, as in production.
   In the dev desktop's agent settings, sign the dev account's Claude in with
   the value of `E2E_ANTHROPIC_API_KEY`, and do not print it. The test box then
   gets a placeholder (`lib/sandbox/credentials.ts`). Do not put a model key in
   the dev environment's variables, because those reach the test box as plain
   values.
2. Create a cloud workspace named `e2e-dev-<something>` and send a first prompt.
3. Record the time of each milestone, measured from the send: the message is on
   screen, the box is ready (row `awake`), the agent is working, the first words
   of the reply appear.
4. Archive every `e2e-dev-*` workspace and remove the API key sign-in before you
   stop the script.

If the script dies without its exit handler (`kill -9`), run
`pkill -x cloudflared` and stop the gate's `wrangler dev`. The orphaned tunnel
forwards to a closed port. The `SANDBOX_API_URL` line stays in `.env` until the
next run removes it.
