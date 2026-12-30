---
name: orchestrate
description: Coordinate several coding agents in parallel through Paradev (formerly Superset), each in its own workspace, with follow-ups, progress reads, dependency tracking, and structured results. Use when the user asks to delegate, parallelize, fan out, or split up coding work across agents, workspaces, or hosts, hand work between agents, or monitor workers, including "spin up agents for each of these", "run these in parallel", "what are my workers doing". Not for ordinary single-agent workspace, task, or automation management.
argument-hint: the work to split up and coordinate
allowed-tools: Bash(superset:*) Bash(paradev:*)
---

# Paradev Orchestration

If `paradev` is not found, run the same command as `superset`, or update the CLI.

You coordinate; Paradev carries the sessions. You own the task list, dependencies and completion state.

Use the Paradev MCP tools when they are in your tool list, else the CLI:

| Step | MCP tool | CLI |
| --- | --- | --- |
| Hosts, agents, workspaces | `hosts_list`, `agents_list` (`hostId`), `workspaces_list` | `hosts list`, `agents list`, `workspaces list` |
| Workspace on a host | `workspaces_create` with `hostId`, `projectId`, `name`, `branch` | `workspaces create --host` / `--local` |
| Cloud workspace | `workspaces_create` with `environment`, `name`, `branch` | `workspaces create --environment` |
| Dispatch | `agents_create` with `workspaceId`, `agent`, `prompt` (and `hostId`) | `agents create` |
| Read, send, close | `terminals_read`, `terminals_send`, `terminals_close` | `terminals read/send/close` |
| Answer a blocked chat | `sessions_respond` | `sessions respond` |
| Change a chat's permission mode | `sessions_set_mode` | `sessions set-mode` |
| Run summary | `pages_publish` | `pages publish` |

CLI only: `agents wait`, `terminals send --keys`, `terminals wait`, `terminals attach`, `snapshot`, `panes`, `notifications show`, `hosts add`, `hosts wake`, `workspaces pull-requests`, `workspaces sleep`. With MCP only, poll `terminals_read`.

## Set up

With the CLI (with MCP only, skip steps 1 and 2 and resolve targets with the list tools):

1. `paradev auth whoami --json`.
2. Check the terminal commands exist: `paradev terminals --help` must list `list`, `read`, `send`, `close`. If any are missing, update the desktop app for a bundled CLI. For a [standalone install](https://docs.paradev.com/cli/getting-started#standalone-install), check `"${SUPERSET_HOME:-$HOME/.paradev}/runtime/bin/paradev" terminals --help`. Use that full executable path for every remaining CLI command. If it also lacks the commands, update the standalone installation first. Never substitute other commands.
3. Resolve targets: `paradev hosts list --json`, `paradev agents list --local --json`, `paradev workspaces list --local --json`.

Agent and terminal commands never default `--workspace`; pass `--workspace "$SUPERSET_WORKSPACE_ID" --local` for the current one. Without `--local` or `--host`, commands target the cloud when the account has cloud workspaces. Wake an offline host with `hosts wake <id>`. `paradev hosts add <ssh-target>` turns an SSH machine into a host; it changes that machine, so ask first. Do not use `--agent superset`: it makes a chat session that terminal commands cannot drive.

Prefer the same project as the current workspace unless stated otherwise: use another project, or a project-less `--session`, only when the user says so. With the CLI, leave `--project` out: `ws create --local` uses the current workspace's project. With MCP, `workspaces_create` on a host needs `projectId` or `session: true`: take `projectId` from the current workspace's row in `workspaces_list` with `hostId` (CLI: `paradev ws get --local --json | jq -r .projectId`), and ask the user when you cannot tell which workspace you are in. A project-less one is `ws create --local --session` (MCP: `session: true`).

## Plan

Keep a table in your context: task, dependencies, workspace, host, `kind` and `sessionId` (a terminal ID, or a chat session ID for a chat), status (`pending`, `ready`, `running`, `completed`, `blocked`, `failed`), result. Paradev tasks are issue-tracker records; do not create them unless asked.

Prefer independent tasks and short dependency chains. Parallel editors get separate workspaces and branches; share a workspace only for read-only work or disjoint files.

Within each project, keep related workspaces together in a sidebar folder. Reuse the tag for that effort if one exists, or choose one short, descriptive tag for the whole run. Pass it on every new worker workspace, including follow-ups, with `--tag auth-migration` (MCP `tags: ["auth-migration"]`). Omit tags for project-less sessions.

If creation returns `alreadyExists: true`, the host may have kept the workspace’s original tags. Check for the workspace ID in `ws list --local --tag <shared-tag> --json` (use `--host <id>` for a remote host) or `workspaces_list` with the same `hostId` and `tag` filter. Tags can contain commas, so avoid splitting the CLI output. Leave existing tags alone unless the user asks to change them. Tag updates replace the whole set.

## Worker prompt

Give each worker: task ID and objective, files it may change, acceptance criteria and checks, inputs from dependencies, a warning not to widen scope or overwrite unrelated changes, and this required ending:

```text
SUPERSET_WORKER_DONE
task: <task-id>
summary: <one-line outcome>
files: <comma-separated paths or none>
checks: <commands and outcomes>
handoff: <next-step context or none>
```

```text
SUPERSET_WORKER_BLOCKED
task: <task-id>
reason: <specific blocker>
needs: <decision, access, or dependency required>
```

The envelope is only text on the screen. A missing or malformed one means: read the full output yourself.

## Dispatch and monitor

All commands below take `--workspace <id>` plus `--host <id>` or `--local`, and `--json`.

- Launch: `paradev agents create --agent <id> --prompt "<prompt>"` (optional `--effort`, `--attachment`, and `--mode <id>` for a chat's permission mode; `agents list` shows each agent's modes and default). `<id>` is the `presetId` from `agents list`, such as `claude`. Keep `kind` and `sessionId`. `ws create --local --name <name> --branch <branch> --tag <shared-tag> --agent <id> --prompt "<prompt>"` makes the workspace and launches in one step; the IDs are in `agents[]`. Launch every ready task before monitoring.
- Chat or terminal: a launch opens as a chat when the user's chat setting is on and the agent supports chat, else as a terminal. A chat returns `kind: chat` with its chat session ID as `sessionId`. Wait on it with `agents wait --session <sessionId>`, and read or follow up with `paradev sessions read/send --session <sessionId>` (MCP: `agents_wait`, `sessions_read`, `sessions_send` with `sessionId`). A chat has no screen: it cannot take `--keys` (so no approval with `--keys enter`), be attached, be matched with `terminals wait`, or be closed with `terminals close`. To stop a chat, run `paradev sessions close --session <sessionId>`; `paradev sessions send --session <sessionId> --prompt "<text>"` resumes a stopped one with a new prompt. Resuming can return a new `sessionId`; store it in place of the old one before the next read, wait, or send.
- Steer or queue a chat: a prompt sent while the worker is mid-turn is queued and runs after the turn (`queued: true`). Add `--mode steer` (MCP: `mode: "steer"`) to send it at the running turn (`steered: true`): an agent that supports steering takes it into the turn, and for one that does not the turn is interrupted and the prompt runs next. Confirm with `sessions read`: a prompt that a steering agent declines waits in the queue. Queue the next piece of work; steer to correct a worker that is going wrong. An idle worker starts on the prompt at once in both modes. A `blocked` chat queues nothing: a prompt that answers its one pending question answers it, `--mode steer` cancels the request and sends the prompt, and any other prompt fails and names the requests.
- Wait: `paradev agents wait --terminal <id> --until settled --timeout 120` (`--session <id>` for a chat). `state` is `idle` or `blocked`; exit 1 on timeout. Wait on each worker in turn with short timeouts.
- Blocked chat: `agents wait --session` returns `pendingRequests` with what the worker asks: the command, reason, options, questions and choices. Read it, then answer with `paradev sessions respond --session <sessionId> --request <id>` and one of `--allow`, `--decline --message "<why>"`, `--option <id or label>`, `--answer "<choice or text>"`, or `--field <fieldId>=<answer>` per question (MCP: `sessions_respond`). Approve only what the task you gave the worker needs; ask the user about anything else, an `allow_always` option, and a sign-in link. `request_answered` or `request_stale` means that someone was first or the worker moved on: wait again. If `sessions respond` or `pendingRequests` is missing, update the CLI and the host, or give the user the `sessions open` link.
- Permission mode: `paradev sessions set-mode --session <sessionId> --mode <id>` changes a running chat; without `--mode` it shows the current mode and the choices. A request that already waits stays open: answer it with `sessions respond`. A permissive mode does not remove the need to check `pendingRequests`: even in `bypassPermissions`, a Claude worker can stop on a shell command that Claude Code cannot parse, such as zsh-only `${(f)VAR}` in a read-only command.
- Read: `paradev terminals read --terminal <id> --max-lines 240`; the screen is the JSON `text` field. Check the envelope and that the output backs it up. Terminal presence or title never means done.
- Follow up: `paradev terminals send --terminal <id> --text "<text>"` (`--wait` waits for the turn). In a terminal, but not in a chat, `--keys enter` approves a prompt and `--keys esc` interrupts; avoid `ctrl+c`. Read the screen first.
- Wait for output that is not an agent state, such as a dev server's "listening on": `paradev terminals wait --terminal <id> --match "<regex>" --timeout 120`. Never use it to wait for a worker to finish: the screen echoes your prompt, so the envelope text matches at once. Use `agents wait`.
- Overview: `paradev snapshot --host <id> --json`; `paradev agents explain` says why a worker has its state.
- Lost terminal IDs: `paradev terminals list`. Keep your own task-to-terminal map.
- Show workers in the desktop app: `paradev panes new-tab --terminal <id>` (add `--sidebar` to dock it); use the `paradev:panes` skill for more.
- User takeover: for a terminal, give them `paradev terminals attach --workspace <id> --terminal <id>` to run themselves; `Ctrl+]` detaches. For a chat, give them `paradev sessions open --workspace <id> --session <sessionId>`.

## Advance

1. `completed` only after a DONE envelope whose evidence you checked.
2. `blocked` on a BLOCKED envelope; resolve it or ask the user before redispatch. A chat whose `state` is `blocked` is different: it waits inside its turn, so answer its request (above) and do not redispatch.
3. A task is `ready` when all its dependencies are completed; pass their results on.
4. Redispatch a failure only with a changed prompt, input or worker; stop after repeats and report.
5. Verify risky or overlapping changes yourself. Paradev does not merge worker branches.

## Finish

Report each task's outcome, workspace and branch, files, checks, blockers and merge order. Separate worker claims from checks you ran.

- Cloud workers: `paradev workspaces pull-requests --all --json` lists their PRs; `paradev workspaces sleep <id>` stops a finished sandbox.
- Notify: `paradev notifications show "Parallel run finished" --body "4 done, 1 blocked" --sound`.
- For a multi-workspace run, offer a summary page (`paradev pages publish run-summary.html --workspace <id> --title "..."`). Publish only if the user agrees: pages are org-visible.
- Keep terminals open unless cleanup is asked for; `paradev terminals close --terminal <id>` ends a terminal, `paradev sessions close --session <sessionId>` a chat. Deleting a workspace needs explicit scope.
