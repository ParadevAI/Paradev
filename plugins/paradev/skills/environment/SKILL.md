---
name: environment
description: Set up a Paradev (formerly Superset) cloud environment end to end from this machine - work out what the repositories need, set the environment's variables, boot a cloud box on it, get the project running there, store the environment's config.toml, and build or save it until new cloud workspaces start ready. Use when the user asks to set up, onboard, or finish a cloud environment, or when a setup session hands you an environment ID.
argument-hint: environment ID, or the repositories to set up
allowed-tools: Bash(superset:*) Bash(paradev:*) Bash(setsid:*)
---

# Cloud environment setup

If `paradev` is not found, run the same command as `superset`, or update the CLI.

Use the Paradev MCP tools when they are in your tool list (a chat host such as Claude.ai or ChatGPT with the Paradev connector), and the `paradev` CLI otherwise. With the MCP tools, step 4 is `workspaces_create` with `environment`, `name` and `machineSize: "large"`, then `workspaces_list` until the workspace's `status` is `awake`, then `terminals_create` with `workspaceId` and `command`, `terminals_read`, and `terminals_send`. Every `environments`, `connections` and `integrations` command, `terminals wait` and `workspaces get` are local-only: they need the paradev CLI, on this machine or inside a cloud box.

Goal: a cloud environment that new cloud workspaces boot straight into, with dependencies installed, variables set, and services starting on boot. Usually you run on the user's machine with their Paradev login and build the environment by driving a cloud box from there. If you are already inside a cloud box on the environment, read "Inside a cloud box" first: several steps work differently there.

The environment is done only when it has a snapshot: a build, or a box saved into it. Work that stays in one box is lost for the next workspace. Until there is a snapshot, the desktop shows Set up Environment to the environment's creator in a chat that has no messages, and `paradev environments list --json` shows its `sourceKind` as `image`. Never call the environment set up or ready before that.

Terms you will use with the user:

- **Environment**: what a cloud workspace boots from. It has repositories (the first is primary), variables, a region, and a visibility.
- **Box**: one cloud workspace running on the environment.
- **Config**: the environment's own `config.toml`, stored on Paradev. It is what builds and boxes run in the cloud. While an environment has none, they read the primary repository's own `.paradev/config.toml` instead. `paradev environments update --config` sets it.
- **Build**: runs the config's `[install]` on a fresh box and saves the result as the snapshot new workspaces start from. `paradev environments rebuild` starts one.
- **Save**: copies a running box into the environment as its snapshot, with everything installed in it. `paradev environments replace` does it.

## Work in the background

A setup can take half an hour or more. Most of that time is installs, builds and checks, and the user does not have to watch them. Paradev notifies the user each time you ask a question and each time your turn ends, so they can do other work until then.

If you did not tell the user this yet, tell them before the first command, in a few lines:

- what they get: an environment where each new cloud workspace starts with the dependencies installed and the dev server running;
- that you do this in the background, and that it can take half an hour or more;
- that they can work in another workspace, and that Paradev notifies them when you have a question or when the environment is ready.

For example:

```markdown
I'll set up your cloud environment in the background. When it is done, each new cloud workspace starts with the dependencies installed and the dev server running. This can take half an hour or more, and you don't have to stay here: work in another workspace, and Paradev will notify you if I have a question and when the environment is ready.
```

In a chat host there is no Paradev notification. Tell the user that they can leave and come back, not that Paradev notifies them.

Then work so that this stays true:

- Ask what steps 0 to 3 need from the user early and in one message, while the user is still there.
- After that, ask only when you cannot continue without the answer: a secret value, or a decision the code does not make for you. Do all the work that does not need the answer first, then put every open question in one message.
- Do not end your turn to report progress: it notifies the user for nothing. When the project first runs in the box, write one line that says what runs and on which port, and continue.

## Inside a cloud box

A setup session often starts you in a box on the environment; its prompt says so. There the `paradev` CLI acts for the box's owner. Follow the steps below with these changes:

- Steps 0 and 1: skip them. GitHub access already works in the box, and you were given the environment.
- Step 2: skip extra repositories. The environment's repositories can't change, and `paradev environments repos` does not work in a box.
- Step 3: you can't set variables. List the keys the code needs and where it reads them, and ask the user to add them under Variables on the environment's page (Settings, Environments).
- Step 4: don't create another box. Work in this one with your own terminal. Store the config with `paradev environments update` as usual.
- Step 5: don't rebuild. A build starts from a bare box and runs only `[install]`, so on a first setup it loses the work you did here. Save this box instead, as the last action of your turn (see "Save this box").
- Step 6: do items 1 to 3 before the save. **Never archive this box: it is the one you are running in.** Skip items 4 and 5. Start the save, then send the final message of item 6.

### Save this box

`paradev environments replace` copies this box into the environment you were given and keeps its ID, name and variables. Do not use `paradev environments save`: it makes a new environment, and the one you were given stays without a snapshot. If the environment's `sourceKind` is already `fork`, it has a snapshot: ask the user before you replace it.

The save keeps the checkout, the home directory and system packages. It drops `/workspace/.env`, `~/.gitconfig`, agent sign-ins, Claude chat history and shell history. Other files in home are kept, such as tool logins you made with your own commands: remove those first. Put system packages (`apt`) in `[install]` too: the next build starts from a bare box.

The save stops this box for about a minute, then starts it again. Everything running in it stops, your turn too. So:

1. Finish all other work. Write down the environment's `sourceRef` from `paradev environments list --json`: the save changes it.
2. Start the save in the background with a delay. It checks the `sourceRef` again just before it saves, and stops if the snapshot changed since you looked:

   ```bash
   mkdir -p ~/.cache && E=<environment-id> R=<sourceRef you wrote down> setsid nohup sh -c 'sleep 60; now=$(paradev environments list --json | jq -r --arg e "$E" ".[] | select(.id == \$e) | .sourceRef"); [ "$now" = "$R" ] || { echo "Not saved: the snapshot changed from $R to $now. Ask the user before you replace it."; exit 1; }; paradev environments replace "$E" --workspace "$PARADEV_SANDBOX_WORKSPACE_ID" --yes' >~/.cache/paradev-environment-save.log 2>&1 </dev/null &
   ```

3. Send the final message at once. Keep it short, tell the user to wait for the restart before they reply, and to reply anyway if this workspace has not restarted after 3 minutes. Run no more commands.

When the user comes back, check that the save worked: in `paradev environments list --json` the environment's `sourceRef` differs from the one you wrote down, and its `sourceKind` is `fork`. The server can still be saving for up to 5 minutes after the box restarts, so if the `sourceRef` did not change, check again every 30 seconds for 5 minutes. Only then is the save failed: read `~/.cache/paradev-environment-save.log`. It is empty after a save that worked, and after one that failed on the server once it stopped the box. Save again, and tell the user if it fails again. Then delete the log.

If the box never restarted, the save can still have worked: the server saves even when it cannot start the box again. Do the same check.

## What a box already has

Do not install or upgrade these:

- Node 24, Bun, Python 3 (pip, pipx, venv), a JDK, build-essential, clang, git, git-lfs, `gh`, and Docker with Compose. They come with the image, and a build keeps the versions it was built with.
- Chrome, Claude Code, Codex and the `paradev` CLI. Every boot updates them to the platform's current release, so a build does not freeze their versions.
- A Linux desktop (XFCE over VNC, Xvfb), ffmpeg and ImageMagick.
- GitHub access for git and `gh`. Do not run `gh auth login` or put a token in the box.

There is no macOS: no Xcode, iOS simulator or Safari. If the project needs one, tell the user. Install only what the project needs, and do it through the environment's config so every build repeats it.

## 0. Connect GitHub

Boxes check out repositories through the organization's Paradev GitHub App. Run `paradev integrations github status`. If the App is not installed, run `paradev integrations github connect` and ask the user to finish the install in the browser. It needs the Pro plan and a GitHub account that can install apps on the repositories' owner.

`paradev environments repos` lists the repositories the App can see; only these are valid for `--repo`. If a repository the project needs is missing, ask the user to add it to the App's repository access in GitHub, or to ask whoever manages that installation.

Then run `paradev connections github status`. Without a personal connection, boxes push and open pull requests as the App. Offer `paradev connections github connect` so they act as the user instead.

## 1. Find the environment

If you were given an environment ID, run `paradev environments list --json` and confirm it exists. Otherwise, look there for a personal environment on the same repositories from an earlier session and offer to continue it. Create one only if there is none:

```bash
paradev environments create --name <name> --repo <owner/name> [--repo ...] --scope personal
```

A new environment is named after its primary repository until you rename it in step 6.

## 2. Intake

Read each repository before asking anything. Use the local clone when there is one (`paradev projects list`), otherwise the GitHub API. Check:

- the README, package manifests and lockfiles (they decide the package manager and install command);
- CI config (it is the most honest list of what a working build needs);
- `.env.example` and the repository's config folder (`.paradev/`, or `.superset/` in repos set up before the rename): a `config.toml` there is a good start for the environment's config, and the cloud reads it only while the environment has no config of its own;
- services the project expects, such as Postgres, Redis or Docker Compose.

Then ask only what you could not infer: missing secret values and extra repositories. Check extra repositories against `paradev environments repos` as in step 0.

**Confirm the repository list with the user before the first build or save in step 5.** An environment's repositories can't change after it is created; other repositories need a new environment.

## 3. Variables

Ask the user before you read any local `.env*` file, and name the files you would read. Only with a yes, read them and list the keys you would set, never the values, and set only the keys the user confirms:

```bash
printf %s "$VALUE" | paradev environments secrets set --environment <environment-id> KEY
paradev environments secrets set --environment <environment-id> --env-file path/to/.env
```

Use `--env-file` only when the user confirms every key in that file. If the user says no, ask for each value the code needs instead.

Never pass a value with `--body`: it ends up in the process list and the shell history. Reserved keys (`SUPERSET_*`, `HOST_SERVICE_*`, `PATH`, `HOME`, `PORT` and similar) and agent credentials are skipped; tell the user if one they need is skipped. For each value you could not find, say which variable is missing and where the code reads it, then carry on without it.

## 4. Boot a box and get it running

```bash
paradev workspaces create --environment <environment-id> --name "Set up <name>" --machine-size large
```

Always pass `--machine-size large`. The default size runs out of memory on many production builds and makes every install and lint slow.

The command returns while the box is still starting. Poll `paradev workspaces get <workspace-id> --json` until `status` is `awake` (`ready` from a CLI older than 2.0.10); stop and report if it is `failed`. Then work inside the box through terminals:

```bash
paradev terminals create --workspace <workspace-id> --command "<cmd>"
paradev terminals wait --workspace <workspace-id> --terminal <terminal-id> --match "<regex>"
paradev terminals read --workspace <workspace-id> --terminal <terminal-id> --max-lines 200
paradev terminals send --workspace <workspace-id> --terminal <terminal-id> --text "<input>"
```

Install toolchains and dependencies, start the services, and check that the project builds and its tests or dev server run.

Write what worked into a `config.toml` on this machine, starting from the repository's own file when it has one; the paradev:setup skill describes the format and converts an old `config.json`. In the cloud:

- `[install]` runs when the environment's image is built: workspace-independent installs go there.
- `[setup]`, with `[setup.cloud]` for cloud-only steps, runs on every boot and resume, so it must be safe to run again.
- On boot, a box runs a `run` list as one line: its commands joined with ` && `, in one shell, from the table's `cwd` (the repository root when it sets none). So a `cd` stays for the commands after it, a `||` applies to all the commands before it and can hide their failure, and a command that ends with a line break stops the list with a syntax error. Write each command on one line. Put a `cd` and the commands that need it in one entry, such as `(cd apps/web && npm install)`, put a command that has a `||` in `( ... )`, and move longer logic to a script that the command calls.
- Only the first `[terminals.<name>]` with `default = true` starts on boot, after `setup`. If the project has more than one process, start them all from that terminal.
- `[ports.<name>]` with `preview = true` get a preview URL.
- `[mcp] allow = ["linear@superset"]` limits cloud agents to the plugins it lists, as `name@marketplace`. Without it they get every plugin their creator has; `[mcp] enabled = false` gives them none. `[mcp]` belongs in the environment's config only: older Paradev versions refuse a repository file that has it.

Before you store it, run the `run` list that a cloud box uses for `[setup]` the way the box does: the list in `[setup.cloud]` when it has one, the list in `[setup]` if not. Join its commands with ` && ` and run that one line with `bash -c` from the directory that the box uses: the table's `cwd`, or the repository root when it sets none. Do it first without the files, containers and data your session made, then a second time on top of the first.

Show the user the file, then store it as the environment's config:

```bash
paradev environments update <environment-id> --config path/to/config.toml
```

The server refuses a file that does not parse and says why. New workspaces and the next build use the stored config; a running box picks it up when it restarts.

## 5. Build

When the config's `[install]` works on the box, build the environment from it:

```bash
paradev environments rebuild <environment-id> --wait
```

A build checks out the repositories on a fresh box, runs `[install]`, and saves the result as the snapshot new workspaces start from. It exits 1 with the error when the build fails; read the full history with `paradev environments builds <environment-id>`, fix the config, store it again, and rebuild. Builds come with the Team and Ultra plans. If the server refuses for the plan, save the setup box instead, before step 6 archives it: `paradev environments replace <environment-id> --workspace <workspace-id> --yes`. A save is not limited by plan. If the environment's `sourceKind` is already `fork`, ask the user before you replace its snapshot, and replace it right after you check. Rebuild after each change to `[install]` rather than once at the end, so a later failure loses little.

## 6. Finish

Items 1 to 3 are questions. Ask them in one message: the user gets a notification for each message that waits for them.

1. Name it. Propose a short name from what you learned (what the project is, not the repository slug alone), ask the user to confirm or change it, then run `paradev environments update <environment-id> --name "<name>"`.
2. Ask whether to keep the environment private (only the user) or share it with the organization. To share it: `paradev environments update <environment-id> --scope organization`. To keep it private: `paradev environments update <environment-id> --scope personal` (an environment you were given may already be shared).
3. The environment's config drives only the cloud. Offer to commit the same file, without its `[mcp]` table, as the repository's `.paradev/config.toml` so local workspaces get it too, and ask before pushing.
4. Archive the setup box: `paradev workspaces archive <workspace-id>`.
5. Start a fresh workspace from the environment, to show it comes up ready: `paradev workspaces create --environment <environment-id> --name "<name>"`. Poll until it is `awake` (or `ready`; stop and report if it is `failed`), then check that `setup` finished and the default terminal runs. Get its `webUrl` from `paradev workspaces get <new-workspace-id> --json`, which opens it in the desktop app; the final message links it.
6. End with a final message in this structure, and nothing after it. Keep each section short. Write "none" for an empty section; do not drop it.

```markdown
## <environment name> is ready

**Try it:** [<new workspace name>](<webUrl of the workspace from step 5>), started fresh from this environment.
**Environment:** [<environment name>](<the environment link you were given>) · <private | shared with the organization>
**Recommended box size:** `<small | medium | large | xlarge>`, because <why, from how the build, tests and services ran on the setup box>. Pick it in the new-workspace screen; it is not the default.

### What a new workspace gets
- Installed: <toolchains and dependencies>
- On boot: <what `[setup]` runs> · terminal: <the default terminal> · preview: <ports>

### Variables
- Set: <names only, never values>
- Missing: <name> (read in <file>), to be provided by <who>

### Still to do
- <a failed build and its error, or "none">
- <anything that failed or that you skipped, and why>

More workspaces: new-workspace screen → Cloud → <project> → <environment name>.
```

   If the fresh workspace from step 5 failed, write **Try it:** as the failure and its cause, not a link.

   Inside a cloud box, the heading is `## <environment name> is saving`. Write **Try it:** as: this workspace restarts in about a minute; wait for that before you reply here (if it has not restarted after 3 minutes, reply anyway), then start a new workspace on the environment. Under **Still to do**, say that Set up Environment goes away when the save finishes.

   If the environment has no snapshot (no build worked and you did not save), the heading is `## <environment name> is not finished`, and **Still to do** opens with what the user must do to get a snapshot.

If you stop early, say where things stand and what the next session should do first; the environment, its config and its latest build are all it needs to continue.
