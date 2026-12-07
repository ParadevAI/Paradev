# Adding an environment variable

Five places. Miss one and it fails silently, or far from the change.

## 1. Set the secret

```bash
gh secret set MY_VAR -R paradevai/paradev --body "value"
```

Always a secret, never a repo variable, even for something as unsecret as a
bucket name — one mechanism means one place to look when a value goes missing.

Add `--env Production` / `--env Preview` only when the two need different
values. Without it, both environments get the same one. Scoping works because
every deploy job declares `environment: production` / `preview`; a job that
does not will read an environment secret as empty. It is also why a one-off
script that needs a production secret has to run as a workflow; see
`docs/deploy-workflows.md`.

Give both environments the **same name** and different values. A separate
`MY_VAR_DEV` variable is easy to reference in a workflow and forget to create,
and it fails as an empty string at boot rather than as a missing key.

## 2. Add it to the schema

`packages/trpc/src/env.ts`, or the app's own `src/env.ts`.

```ts
MY_VAR: z.string().min(1),
```

Required by default — a deployment missing it should fail at boot, not on the
first request that reads it. `.optional()` is for a variable with a real
fallback, or one a whole runtime genuinely lacks (desktop, mobile, CLI). Never
pair `.optional()` with an `if (!env.X) throw`: that is required in disguise.

## 3. Both templates

- `.env.example` — empty value, documents what production needs.
- `.env.local.example` — fake working value (`fake-r2-access-key-id`,
  `superset-private-dev`). Local should boot with no real credentials.

The fake value must satisfy the schema: a URL for `z.string().url()`, 32+
characters for `.min(32)`. Setup copies it into any worktree `.env` that lacks
the key (see 4), and then loads both schemas against the result, so a value
that fails validation fails setup.

Leave the value **empty** only for a key that should stay unset locally
(`CLOUDFLARE_BROWSER_RENDERING_TOKEN`, the APNs keys). Setup never seeds an
empty value.

## 4. The root `.env`

`setup.local.sh` seeds `.env` from `.env.local.example` only if `.env` does not
exist, and `setup.sh` copies the **root checkout's** `.env` into every new
worktree. Either way, setup then appends every key that has a value in
`.env.local.example` but none in the worktree's `.env`, right after it writes
the port block, and re-running setup without `--force` fills the gaps in an
existing worktree. Existing values are never overwritten; an empty `KEY=`
counts as missing.

So a worktree boots with the fake value until the root `.env`
(`~/code/superset/.env`) carries a real one. Add the key there when the feature
needs the real service locally, and tell the team to do the same.

## 5. Both deploy workflows

Two edits each, in `deploy-production.yml` and `deploy-preview.yml`. With only
the first, the value reaches the runner and never reaches the app.

```yaml
MY_VAR: ${{ secrets.MY_VAR }}     # the job's env: block
```
```yaml
--env MY_VAR=$MY_VAR \            # the deploy command's passthrough
```

Both reference `${{ secrets.MY_VAR }}`; the environment picks the value.

A reusable workflow (`on: workflow_call`, e.g. `build-cli.yml`) inherits `vars`
automatically but **not** `secrets` — the caller must pass `secrets: inherit`,
or the value arrives empty.

## Checklist

- [ ] `gh secret set`
- [ ] Schema, required unless it has a real fallback
- [ ] `.env.example` empty, `.env.local.example` fake and schema-valid
- [ ] Root `.env` when the feature needs the real value locally, and the team told
- [ ] `deploy-production.yml`: `env:` block **and** `--env`
- [ ] `deploy-preview.yml`: same two

## Desktop upload origins at build time

`S3_PRESIGN_ENDPOINT` optionally adds the origin used by signed storage uploads
to the desktop's `connect-src` policy. `S3_ENDPOINT` is the fallback when a
separate upload endpoint is not configured. Both accept HTTP(S) URLs without
credentials; only their origin is included. Leaving both unset retains the
existing policy. Turbo hashes and forwards both values to build tasks.

These are desktop build inputs, validated by the HTML transform, rather than
API deployment secrets. Set them in the build environment or root `.env` when
building a client for a storage endpoint outside the existing allowlist.

## Launcher-owned runtime values

`SUPERSET_HOST_INSTALL_SOURCE` is set by the desktop coordinator (`desktop`) or standalone CLI spawner (`cli`) on the host child process. A checkout may set `dev`; absent/unrecognized values report `unknown`. This is install provenance, not an API deployment setting: do not put it in shared `.env` templates or deployment secrets. The host ignores login-shell values for this key. In-place updates additionally require a standalone entrypoint and a valid install layout.

`SUPERSET_AGENT_LAUNCH_ID` is set by the outer agent wrapper to a process-and-start-time identifier. Hook children inherit it so a new launch in the same terminal cannot inherit the previous login attribution. It is runtime metadata, not a deployment secret or user setting; it does not belong in `.env` templates or deploy workflows.

`SUPERSET_ACCOUNT_ATTRIBUTION_TOKEN` is issued by the host for each new terminal and authorizes only that terminal’s login-attribution hook metadata. It is not the host authentication token. Tokens expire when the host process restarts; open a new terminal to restore verified login attribution. The host injects it at PTY creation, so it does not belong in deployment configuration.

`SUPERSET_HOST_AUTO_UPDATE` is a standalone host runtime preference, set to `true` by `superset start --auto-update` and `false` otherwise. Direct service launchers may set it explicitly. It defaults to `false`, is excluded from login-shell imports, and is inherited by update/rollback successors. Like install provenance, it does not belong in deployment secrets or shared environment templates.

`SUPERSET_SANDBOX_AGENT_AUTOMATION_RUN_ID` is an internal first-boot variable. Cloud automation dispatch sets it when it starts a workspace, and host-service sends it back with the launch report so the run is correlated without guessing which row created the box. A manual cloud launch must not set it. It is not a deployment secret: do not add it to `.env` templates, the API env schema, or deploy workflows.

`SUPERSET_SANDBOX_AGENT_TERMINAL_ID` is an internal first-boot variable. The desktop's create flow chooses the id, the API passes it with the launch, and host-service starts the agent's chat or terminal under it so the desktop can open that pane by the exact id. It is not a deployment secret: do not add it to `.env` templates, the API env schema, or deploy workflows.

`SUPERSET_SANDBOX_AGENT_SESSION_ID` is an internal first-boot variable. The creating client may choose it, the API passes it with the launch, and host-service creates the launch's chat session under it when the id is free, so the client can open that chat by the exact id. It is not a deployment secret: do not add it to `.env` templates, the API env schema, or deploy workflows.

## Browser OAuth origin

`BROWSER_API_URL` is an optional server setting in API, auth, and tRPC. It falls
back to `NEXT_PUBLIC_API_URL`, including when a deploy passes an empty secret.
Leave it unset in the existing stack and local development. It selects auth's
base URL, integration OAuth redirect URIs, state-cookie transport, and browser
account-link URLs. OAuth token exchanges must send that same redirect URI.
`NEXT_PUBLIC_API_URL` remains the JWT audience, canonical MCP resource, JWKS
origin for verifiers, and server job/callback origin. It is also the JWT issuer,
except when `BROWSER_API_URL` is its own-domain twin: then that deployment
signs session JWTs and OAuth tokens as `BROWSER_API_URL`, because every
verifier accepts both twins. Any other value, such as a stage or preview host,
keeps `NEXT_PUBLIC_API_URL` as the issuer. Connector client metadata is on the
browser base URL, so a connector's client ID and its callback are on one host.

The API and web preview workflows pass the optional setting through. Production
workflow wiring is deferred to the separate-deployment change, so this preparation
does not trigger infrastructure redeploys through workflow path filters. No secret
or local `.env` change is needed for the existing stack. The web client's public API URL remains its own
`NEXT_PUBLIC_API_URL`; `BROWSER_API_URL` is not bundled into browser code.

OAuth/OIDC discovery advertises that issuer, and protocol
endpoints (authorize, token, JWKS, registration, introspection, revocation,
userinfo, logout) on the deployment's browser base URL. With no override these
are unchanged. The MCP resource, in root and plugin discovery, is `/mcp` on the
request host when that host is `NEXT_PUBLIC_API_URL` or its own-domain twin (the
audiences the OAuth server mints), and `${NEXT_PUBLIC_API_URL}/mcp` for any other
host. Discovery URLs use the request host.
Connector client metadata lists only the callback on its own origin: Firecrawl
and Resend reject a document whose redirect URIs are on another host than its
client ID. Grants issued to the client ID on the other own domain keep
refreshing as it. Existing dynamic-client grants look up their original client
across those callback twins, scoped to the same issuer and connector; new grants
still select registrations for the current callback only.

## Sandbox callback origin

`SANDBOX_API_URL` is optional in tRPC and falls back to `NEXT_PUBLIC_API_URL`.
It is the API origin a cloud workspace's box calls, and the host its firewall
adds the box credential for. Deployments leave it unset, so it is in no deploy
workflow. A dev API on `localhost` cannot be reached from a box, so
`scripts/cloud-e2e-dev.ts` sets it to a tunnel while it runs and removes it on
exit; do not set it by hand.

The script also needs the dev sandbox project's `VERCEL_SANDBOX_TOKEN`,
`VERCEL_SANDBOX_TEAM_ID` and `VERCEL_SANDBOX_PROJECT_ID` in the dev box's
`.env`. A cloud environment cannot carry those names, because the
`VERCEL_SANDBOX_` prefix is reserved (`packages/shared/src/environment-secrets.ts`).
Set them on the environment as `E2E_VERCEL_SANDBOX_*`, and
`.paradev/setup.cloud.sh` writes them into `.env` without the prefix on the
workspace's first boot.

## Domain move opt-in

`DOMAIN_MOVE_ENABLED` is optional in API and web, and only literal `true` enables
the routing flag lookup. Every other value defaults to the existing behavior,
without a rollout cookie or added remote lookup. It is server-only and included
in Turbo's env inputs and API/web preview/manual build/runtime passthrough.
The web proxy reads this optional string directly from `process.env` so its
auth gate does not load the full app environment schema. The API reads its
declared server environment value.
Production API builds and runtime now pass the optional production
`DOMAIN_MOVE_ENABLED` secret, and production web passes the same secret. Each
surface has its own PostHog flag, so they roll out separately: desktop sign-in
reads `web-domain-move` and old-app pages read `web-pages-domain-move`. A
missing `web-pages-domain-move` flag retains the old pages. No secret is set
by merging the wiring. Stage and final artifact preparation explicitly pass
`false`.

## Marketing destination override

The production-only GitHub environment secret `MARKETING_WEB_URL` overrides
`NEXT_PUBLIC_WEB_URL` only in the marketing deploy job. An absent or empty
override retains the shared `NEXT_PUBLIC_WEB_URL` secret. Set the override to
`https://app.paradev.com` when marketing traffic is ready to move; remove it or
set it to `https://app.superset.sh` to roll back, then redeploy marketing.

This is a workflow input, not an application environment variable. The app
still receives its existing schema-validated `NEXT_PUBLIC_WEB_URL` at build
and runtime, so no additional app schema or local environment value is needed.
Do not change the shared `NEXT_PUBLIC_WEB_URL` secret to move marketing: the
legacy API, web, admin, billing and auth returns still depend on it.

## Desktop destination override

The production-only GitHub environment secrets `DESKTOP_API_URL` and
`DESKTOP_WEB_URL` override `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WEB_URL` only
in the desktop build jobs (`build-desktop.yml`, stable and canary). An absent
or empty override retains the shared secret. They take effect in the next
desktop build; released builds do not change. To roll back, remove them and
build again.

Do not change the shared secrets to move desktop: the legacy API uses
`NEXT_PUBLIC_API_URL` as its token issuer and audience.

## Not this: variables a terminal sees

This page is for deploy and server variables. The variables the app sets in
terminals, agents and hooks (`SUPERSET_TERMINAL_ID`, `SUPERSET_WORKSPACE_ID`,
`SUPERSET_HOME_DIR`, …) are listed in `PUBLIC_ENV_NAMES`
(`packages/shared/src/public-env.ts`). Each is set under both `SUPERSET_` and
`PARADEV_` with the same value. Read one with `readPublicEnv`: the `SUPERSET_`
value wins when it is set and not empty, and `PARADEV_` is used only when it is
not. Existing scripts and profiles override the old name, so it must keep
winning. For the same reason, code that clears one of these variables must
unset both names. Never remove the `SUPERSET_` name: released CLIs and the
hook scripts on users' machines read only that one.

For cloud environment variables (`packages/shared/src/environment-secrets.ts`),
the whole `SUPERSET_` prefix is reserved, but only the exact `PARADEV_` names
in `IDENTITY_ENV_NAMES` are. Customers saved other `PARADEV_*` variables (for
example `PARADEV_API_KEY`) before the rename, and those still reach their
boxes. In a cloud workspace the CLI reads only `SUPERSET_API_KEY` and
`SUPERSET_API_URL`, so such a saved variable does not change how it signs in.
