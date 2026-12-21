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

- `cloudflared` on `PATH`. The environment's setup hook
  (`packages/sandbox/src/environments/satya-setup.sh`) installs a pinned
  release. A box from an older snapshot, or from an environment with another
  hook, does not have it:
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
- A box needs two things in the dev project that a release puts only into
  production's: the bundle's agent-tools drive `agent-tools-<region>-<sha 12>`
  (else `Drive not found`) and the image `superset-hostsvc` in the project's
  registry (else `Image not found`). Both are kept between sessions. To boot a
  newer released bundle (the sandbox workflow's "Production release" log prints
  `bundle: <sha> published`), from the repository root, with the organization
  id the script prints:

  ```bash
  set -a && . ./.env && set +a && bun scripts/cloud-e2e-dev.ts --check-database &&
    bun run --cwd packages/sandbox record-bundle <sha> &&
    psql "$DATABASE_URL_UNPOOLED" -c "update environments set bundle_sha = '<sha>' where name = 'e2e-dev-env' and organization_id = '<organization id>'" &&
    bun run --cwd packages/sandbox dev-agent-tools <sha>
  ```

  `--check-database` stops before the writes unless both database URLs are a
  Neon branch that is not production's. `dev-agent-tools` takes the agents from
  the bundle on the CDN, not from this checkout's `assets.json`, which can pin
  others. It refuses any project value that is not a `prj_` id, and production's.

  A box installs the bundle its claim names at boot, so the image needs a
  rebuild only when the Dockerfile in `packages/sandbox/src/image.ts` changes.
  To rebuild it, build `dockerfile()` on the bundle from the CDN
  (`<sha>.tar.gz` unpacked to `bundle/` in the context, step names from its
  `steps.tsv`). Then push it with the `docker buildx build` of `buildImage` to
  `<loginToRegistry()>/superset-hostsvc:latest`, after you check that the
  prefix ends in `sandboxes-development`. In a cloud box, run Docker first
  (`sudo dockerd > /tmp/dockerd.log 2>&1 &`, then
  `sudo chmod 666 /var/run/docker.sock`). The box's firewall terminates TLS to
  github.com with `/usr/local/share/ca-certificates/vercel-proxy-ca.crt`, so
  give that file to the one sha-pinned `gh` download as `--cacert`. Do not add
  it to the image's trust store. It takes 5 to 10 minutes in a cloud box and
  pushes about 1.7 GB. For a few minutes after the push, a create fails with
  `Image is not ready`.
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
| Vercel resolves `VERCEL_SANDBOX_PROJECT_ID` (an id or a name) to a project that is not production's `sandboxes` | the dev API creating, stopping or deleting boxes in production |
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

- "Failed to load branches": this box's `gh` has no GitHub sign-in.
- About 9 s from send to create: the billing cache at the fake `KV_REST_API_URL` retries.
- About 33 host-services: one per organization of the dev account.

If the script dies without its exit handler (`kill -9`), run
`pkill -x cloudflared` and stop the gate's `wrangler dev`. The orphaned tunnel
forwards to a closed port. The `SANDBOX_API_URL` line stays in `.env` until the
next run removes it.
