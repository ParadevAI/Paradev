---
name: cloud-e2e-dev
description: Check Local Admin sign-in and cloud access, then run the dev desktop against a real development sandbox. Use to verify workspace creation, wake, sharing or environment restrictions, or diagnose a failed cloud test setup.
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

The box runs the released host-service bundle. This checks API, gate and
desktop changes. A host-service change needs a published bundle.

## Check the dev account first

Use the repository root. Start the dev API with this worktree’s `.env`.
Check that `NEXT_PUBLIC_API_URL` points to its localhost port and that
`AUTUMN_SECRET_KEY` is a sandbox key (`am_sk_test_`). Never print secrets.
Run this before signing out of the desktop or preparing a sandbox image.

```bash
bun scripts/cloud-e2e-dev.ts --check-access
```

This checks that both database URLs match the worktree’s unprotected,
non-default Neon branch by name and `NEON_BRANCH_ID`. It signs in as Local
Admin, verifies the API session exists on that branch and calls
`environment.list` for the active organization. A successful empty list
is sufficient for the API check. The runner also verifies the active
organization’s `cloud_access` flag directly with Autumn Sandbox so a cached
billing result cannot make this check pass. It creates a dev session but no GitHub fixtures, environment,
box, tunnel or billing records. The full run repeats this check even if
`e2e-dev-env` already exists.

- **Sign-in returns 401.** On this worktree's isolated branch, seed the dev
  account if missing. An existing user can have no sign-in method after a
  database copy. The repair only adds the standard dev login to an active
  Local Admin user with no linked accounts. It never resets passwords.
  Keep personal accounts out of the test.

  ```bash
  bun scripts/cloud-e2e-dev.ts --check-database &&
    (set -a && . ./.env && set +a && bun run db:seed-dev)
  bun scripts/cloud-e2e-dev.ts --check-access
  ```

  If sign-in still returns 401, use the repair only on a disposable
  branch dedicated to the workspace. The cloud setup names it
  `cloud-<SUPERSET_SANDBOX_WORKSPACE_ID>`. Local repair requires a branch
  provisioned as `dev-<SUPERSET_WORKSPACE_ID>` with the full workspace UUID.
  Two checkouts can share a display name and the same Neon branch. On a
  name-only branch, stop here and use a dedicated workspace for repair.
  Never relabel a shared branch. The dev password is shared. Keep the API local.

  ```bash
  NODE_ENV=development bun scripts/cloud-e2e-dev.ts --repair-dev-login
  bun scripts/cloud-e2e-dev.ts --check-access
  ```

  If sign-in still fails, stop and report the status.

- **No active organization or a 403 from `environment.list`.** Confirm
  Local Admin belongs to the intended dev organization and select it in
  the desktop. Use the organization ID from the check. The local Pro row
  from `db:seed-dev` does not grant cloud access. The API checks the
  Autumn customer's `cloud_access` flag. Use `customers.get` with the
  sandbox key and the organization ID as `customer_id`. A 404 means the
  sandbox customer is missing. A customer without the flag lacks access.
  Check `features.get` for `cloud_access` in the sandbox catalog before
  provisioning. The Team plan can grant `pro_access` without cloud access.
  A missing feature needs a sandbox catalog owner. Do not change shared
  plans. If the flag is present, check the API configuration and cache
  before considering any plan change.
- **Missing sandbox access.** Prefer an already enabled dev organization.
  If one needs provisioning, follow [Autumn](../autumn/SKILL.md) with the
  test key only. Get approval before creating a missing sandbox customer.
  Preview any plan change, show the amount due today and the date and
  amount of the first charge (or that there is none), and get approval
  before applying it. Verify the flag with `customers.get`, then rerun
  `--check-access`. If access remains unavailable, report the blocker.
  Confirm cleanup access first. A sandbox key can create a customer but
  lack `billing:write` or `customers:write`. Use the authorized Autumn
  Sandbox dashboard if needed. Remove only temporary records from this
  run, including any sandbox Stripe customer created by this run, and verify deletion.
  Never change production billing, edit the billing cache or bypass the
  cloud guard.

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
  registry (else `Image not found`). A workspace boots the newest release
  in `sandbox_bundles`, even if the environment pins an older bundle.
  Use the SHA and region from the missing drive error. Changing the
  environment's `bundle_sha` cannot fix a missing drive.

  ```bash
  bun scripts/cloud-e2e-dev.ts --check-database &&
    (set -a && . ./.env && set +a && bun run --cwd packages/sandbox dev-agent-tools <sha> <region>)
  ```

  If the branch has no released bundle, first record a published SHA
  from the sandbox workflow's Production release log with
  `bun run --cwd packages/sandbox record-bundle <sha>` in the same
  verified dev environment. Then run the check again. The drive builder
  uses the released CDN bundle and refuses production's project ID.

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
| `DATABASE_URL` and `DATABASE_URL_UNPOOLED` match this worktree’s unprotected Neon branch | the dev API writing to the production database |
| the production gate answers 401 to a ticket signed with the local `SANDBOX_GATE_SECRET` | tickets and box credentials that production accepts |
| Vercel resolves `VERCEL_SANDBOX_PROJECT_ID` (an id or a name) to a project that is not production's `sandboxes` | the dev API creating, stopping or deleting boxes in production |
| Vercel returns that project for `VERCEL_SANDBOX_TOKEN` and `VERCEL_SANDBOX_TEAM_ID` | a session that fails only at the first create, on a token that is not real (a value pasted from the wrong clipboard is not one of the template fakes) |
| the dev project has the latest release's agent-tools drive in the environment's region | a session whose every create fails with `Drive not found` |
| through the tunnel, a request with a junk box credential gets 403 | a public URL onto a dev API that signs in with known credentials |

Before the gate starts, the script uses the verified session to record
the GitHub installation
`e2e-dev-installation` and the public repository `octocat/Hello-World`, then
creates the environment `e2e-dev-env` through `environment.create`. A public
repository clones without an installation token, so no person's GitHub is
needed. Verify the desktop’s active organization matches the script’s
organization with the CDP skill before creating a workspace.

Quick tunnels are rate limited (`429` from `trycloudflare.com`). Wait a few
minutes; do not loop the script.

## The journey

Drive the dev desktop as `.agents/skills/cdp-verification/SKILL.md` says.

1. Create a cloud workspace named `e2e-dev-<something>` and send a first prompt.
2. Record the time of three milestones, measured from the send: the message is
   on screen, the box is ready (row `awake`), the agent is working. If the desktop
   asks for an agent account, cancel and check that the prompt stays
   in the composer. Do not connect a personal account. For checks that
   only need a workspace, create an idle one with `cloudWorkspace.create`
   on the local dev API, omitting `agent` and `prompt`. Report the agent
   launch as untested.
3. For sharing tests, replace the example with a fresh `@local.test` address.
   Reusing an address resets that dev member’s password.

   ```bash
   bun scripts/cloud-e2e-dev.ts --check-database &&
     (set -a && . ./.env && set +a && bun run db:seed-dev viewer-123@local.test)
   ```

   Confirm both sessions have distinct user IDs in the same organization. If Local Admin
   belongs to several organizations, the seed may select a different one.
   Verify membership before testing. Share the test workspace with the
   viewer and check the same action as each user.
   For environment restrictions, set the policy on a dedicated test
   environment and verify the running box has picked it up.
4. Archive the `e2e-dev-*` workspaces created by this run before stopping
   the script. Leave other sessions' workspaces alone.

Expected in a dev box, not failures:

- "Failed to load branches": this box's `gh` has no GitHub sign-in.
- About 9 s from send to create: the billing cache at the fake `KV_REST_API_URL` retries.
- About 33 host-services: one per organization of the dev account.

If the script dies without its exit handler (`kill -9`), run
`pkill -x cloudflared` and stop the gate's `wrangler dev`. The orphaned tunnel
forwards to a closed port. The `SANDBOX_API_URL` line stays in `.env` until the
next run removes it.
