---
name: browser
description: Drive web pages in Paradev (formerly Superset) panes or use Browser Use for external browsers such as signed-in Chrome. Use when opening URLs, testing web apps, taking screenshots, or checking the console.
argument-hint: URL or what to do in the browser
allowed-tools: Bash(superset:*) Bash(paradev:*) Bash(curl:*)
---

# Paradev Browser Control

If `paradev` is not found, run the same command as `superset`, or update the CLI.

The Paradev MCP tools do not drive browser panes. The `paradev browser` and `panes` steps and Browser Use are local-only: they need the paradev CLI on this machine. A plain HTTP read through your fetch tool, as "Choose a surface" says, needs neither.

Drive web pages through the browser panes inside a Paradev workspace with the
`paradev browser` commands. Each pane uses the user's real, logged-in
session, even when its workspace is in the background. A raw Chrome DevTools Protocol (CDP)
endpoint covers anything the high-level verbs don't.

Keep the user's workspace selected. Never use `--show`, `workspaces open`,
deep links or OS commands to bring a page forward unless the user asks.
`hidden` and `hasFocus() === false` are normal in the background. If the page
stalls or needs focus, [attach CDP](references/pane-cdp.md) to the same pane.

## Choose a surface

- If a plain HTTP request or an API can answer (a public page, docs, a JSON
  endpoint), use `curl` or your fetch tool and skip the browser.
- Default to the in-app pane whenever the page is, or can be, open in a
  workspace pane: previewing a dev server, verifying UI the user is watching,
  clicking through a flow in the app.
- Use Browser Use only when the panes cannot reach the target: a Chrome window
  outside Paradev, a host with no desktop app attached (pane commands error
  clearly there), or work that needs an isolated or cloud browser. Read
  `references/browser-use.md` before using it; it covers install consent,
  attaching, and cleanup.

Browser Use can also drive a pane, and for three kinds of pane task it's the
nicer tool: an open-ended goal to run end to end ("get through this signup"), a
long multi-step flow on a shifting UI, or a recorded walkthrough. If one of
those fits and Browser Use isn't installed, offer it once ("I can hand this to
Browser Use, which drives multi-step flows more cleanly, but it's a one-minute
install. Want that, or should I drive the pane directly?"), then respect the
answer for the rest of the session, and hand a pane to Browser Use only after
the user has said yes (the pane can hold imported logins and its CDP URL
carries a token). Don't offer it for a screenshot, one `eval`, or a plain read;
the pane verbs already cover those.

## Establish the control surface

1. Run `paradev schema 2>/dev/null | jq -re '.commands[] | select(.path==["browser"]) | .commands[].path[1]' || paradev browser --help`
   and require `list`, `open`, `navigate`, `screenshot`, `eval`, `console`, and
   `cdp`. The `--help` fallback covers a CLI older than 1.34.0 (no `schema`) and
   a machine without `jq`. If the verbs are absent, use the [standalone installer](https://docs.paradev.com/cli/getting-started#standalone-install)
   and recheck. The app-bundled CLI (`~/.paradev/bin/superset`) updates only
   with the desktop app, so if it lacks `browser`, updating the app is the fix;
   check `type -a paradev superset` for another install before giving up.
2. Resolve the workspace. Inside a workspace, use `$SUPERSET_WORKSPACE_ID`;
   otherwise `paradev workspaces list --local --json` and pick the target.
   Pass `--host <id>` for a remote host.
3. Panes live in the desktop app. A host with no desktop attached (a standalone
   `paradev start`) has no panes and every command errors clearly; surface
   that rather than retrying.

## Find or open a pane

All browser panes are the same: one browser with the same logins and
extensions, no matter who opened the pane. `list` shows them all, and every verb
works on any of them.

Every pane has a stable `paneId`, scoped to its workspace: pass the same
`--workspace` you opened it under or the operation is rejected.

```bash
paradev browser list --workspace <id> --json
paradev browser open --workspace <id> --url https://example.com --target new-tab --json
paradev browser open --workspace <id> --url http://localhost:3000 --target new-tab --json
```

Drive the existing `paneId` without `panes focus` or `panes sidebar show`.
Use `--target new-tab` for a fresh page.

On older macOS desktop builds, a hidden page can load and respond to
`browser eval` but produce an empty screenshot. If capture fails, check
`[innerWidth, innerHeight]` with `browser eval` in that pane. If both are zero,
report the limitation and suggest updating the desktop app. Only with the
user's permission, bring the existing tab into view and retry the capture.

To show the user a page in the right sidebar beside their work, and when
`paradev panes --help` succeeds (older CLIs lack `panes`), run
`paradev panes open browser --workspace <id> --url <url>`
(`paradev:panes`). It shows up in `browser list`, and the browser verbs work on
it like any other pane.

## Drive with the high-level verbs

```bash
# Point an existing pane at a new URL
paradev browser navigate --workspace <id> --pane <paneId> --url https://…

# Capture a PNG (base64 by default; --out writes a file)
paradev browser screenshot --workspace <id> --pane <paneId> --out shot.png

# Read the pane's captured console output
paradev browser console --workspace <id> --pane <paneId> --max-lines 100

# Evaluate JavaScript in the page and return the result
paradev browser eval --workspace <id> --pane <paneId> \
  --code "document.querySelector('h1')?.textContent"
```

Screenshot to see state, `eval` to read structured data (`.textContent`,
`.value = …`, `element.click()`, `location.href`), `console` to check for page
errors. Prefer these over raw CDP unless you need real input events. An `eval`
expression that throws comes back as a command error, not a value. `open` and
`navigate` accept only `http(s)` and `about:` URLs; bare input like
`localhost:3000` is upgraded, while `file://`, `chrome://`, and `data:` are
rejected with a clear error.

## Import logins from another browser

`import-login` copies a system browser's cookies into the pane so it's signed in
to the sites the user already uses. It imports every cookie that profile has on
disk, not just the one site, into the browser every pane shares, and it
replaces the logins already there for the same sites, so say both when offering and run it only with the user's go-ahead. The desktop app also
asks the user to allow each import. Offering it is how most
users discover it, so reach for it in two cases:

- The user says they're already signed in somewhere ("I'm logged in on
  Chrome", "use my Arc session", "it works in my browser"). Ask once before you
  navigate, and wait for a yes: "Want me to import your logins from
  <browser>? It copies all of that browser's cookies into the Paradev
  browser, not just this site." Naming the browser is not consent to the full
  scope; the yes to this question is.
- A pane hits a login wall for a site the user uses in their own browser:
  suggest importing that login instead of stopping.

Prefer this over attaching Browser Use to their own browser: the work stays in
the pane they can see. The user always picks the source browser; people run
several Chromium browsers (Chrome, Edge, Brave, Arc, Dia, Comet) and only they
know which holds the session. macOS only; it reads the browser's Keychain key
(first run prompts them to allow it) and never modifies the source browser. On
another OS, or for a non-Chromium browser like Safari or Firefox, say it can't
import and leave sign-in to the user.

1. List the installed browsers and let the user choose:
   `paradev browser import-login --workspace <id> --pane <paneId>`
2. Import from their choice, then reload the pane:
   `paradev browser import-login --workspace <id> --pane <paneId> --from Comet`
   followed by `paradev browser navigate …`. `--profile <name>` disambiguates
   a browser with several profiles; an ambiguous `--from` errors and lists them.

Only cookies written to disk can import. Many sites keep auth in session
cookies that live in browser memory, so have the user quit the source browser
first to flush its logins. `imported: 0, keyUnavailable: true` means the
Keychain prompt was denied; ask them to allow it and retry.

## Pane interactions

For clicks, typing, scrolling, or selector waits in a Paradev pane, follow
`references/pane-cdp.md`. Keep the CDP URL secret. Only one session can attach
per pane. Verify the target field is `document.activeElement` before typing
and close the socket when done.
For the user's own browser, follow `references/browser-use.md`.

## Verify

Confirm outcomes from the page itself, not from the fact a command returned:
read back `location.href`, the DOM via `eval`, or a screenshot after each
meaningful step, and check the console for page errors before declaring
success.

When the evidence is the deliverable, a bug report or a before-and-after or a
walkthrough someone else has to read, publish it rather than listing file
paths nobody can open. Put the screenshots in a directory beside an
`index.html` that lays them out, and publish the directory: the images ride
along at their relative paths, so nothing needs inlining.

```bash
paradev pages publish ./evidence/ --workspace <id> --title "Checkout flow: 3 blockers"
```

Read every screenshot before it goes up. A pane is signed in to every site in
the shared browser session, so a capture can hold a session token, an email
address, a customer name, or a dashboard that was never meant to leave the tab. New pages default
to org-wide visibility. Crop or redact what does not belong in the report, pass
`--visibility just_me` when the org does not need it, and confirm with the user
before publishing.

## Safety

- All panes share one session with the user's logins and extensions (password
  managers included), so `eval` and CDP reach every site they are signed in to
  (GitHub, dashboards, …). CDP refuses cookie commands and strips cookie
  headers; `import-login` is the only way to add cookies. Never read cookies
  (`document.cookie` included), filled passwords, tokens, or credentials, exfiltrate session data, or act on authenticated
  sites beyond the task.
- Confirm with the user before a step that submits a form, makes a purchase,
  or takes another consequential action.
- At a login wall, stop and ask unless the user already told you to sign in.
  When they ask, sign in with their password manager, and only after checking
  that the page's origin is the site the user named (`location.origin`); a
  look-alike or unexpected subdomain gets the user's call, not a fill. Click
  its fill suggestion on the field, or its inline menu, and submit. Never type a
  password from anywhere else, never read the filled value back with `eval`,
  and never put it in output or a screenshot. MFA codes stay with the user.
  You may also offer `import-login` (above).
- Never install Browser Use, enable Chrome remote debugging, attach to the
  user's signed-in profile, or start a billed cloud browser without explicit
  consent. If consent is refused, report what you couldn't do rather than
  working around it.
- Pane operations are scoped to the pane's workspace; don't reach panes in
  another workspace.
- Leave state clean. Navigating away from what the user was viewing is itself
  a change, so prefer `--target new-tab` for a scratch surface, and don't close
  their tabs or clear history unless asked.
