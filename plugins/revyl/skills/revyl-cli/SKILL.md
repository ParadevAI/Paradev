---
name: revyl-cli
description: Use Revyl cloud devices through the revyl CLI when the Revyl MCP tools are not available in this agent (for example Kimi, Vibe, Grok, or another agent that gets skills only). Use when the user asks to run, preview, or check the app on an iPhone, Android phone, simulator, emulator, or device and no revyl MCP tools are listed.
argument-hint: the app, platform, and branch to check
---

# Revyl through the CLI

Use the Revyl MCP tools when they are listed; this skill is the fallback.

## Set up

If `revyl` isn't on `PATH`, install it and add it to this shell's `PATH`:

```bash
curl -fsSL https://revyl.com/install.sh | sh
export PATH="$HOME/.revyl/bin:$PATH"
```

Each shell call starts fresh, so prefix every `revyl` command with `export PATH="$HOME/.revyl/bin:$PATH";` or call `$HOME/.revyl/bin/revyl`.

Check sign-in with `revyl auth status`. If it isn't signed
in, run `revyl auth login` and give the user its approval link; in a cloud
workspace, `REVYL_API_KEY` set as an environment secret signs it in. Never
print or ask for a key.

## Check on a device

Confirm the app, platform, and build once, and say the session uses device
time. Then, from the app directory, resolve the confirmed build and start on
it by ID:

```bash
revyl build list --app <app> --branch "<branch>" --json
revyl device start --platform <ios|android> --build-version-id <build id> --timeout 600 --json --open=false
```

Record `session_id` and open `viewer_url` in a pane next to this terminal:

```bash
paradev browser open --workspace "$SUPERSET_WORKSPACE_ID" --url "<viewer_url>" --target new-tab
```

Act and check with the session ID on every command:

```bash
revyl device instruction "<one step>" --session-id <id> --json
revyl device validation "<what must be true>" --session-id <id> --json
revyl device screenshot --session-id <id> --out shot.png --json
```

Open the screenshot before you describe it. Always finish with
`revyl device stop --session-id <id> --wait --json`, also when a step fails,
and require `"stopped": true`; otherwise run the stop again and report the
session ID. Then report the verdict, the screenshot, and
`revyl device report --session-id <id> --json`.
