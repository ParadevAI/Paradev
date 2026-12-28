---
name: handoff
description: Draft a coding task for a Paradev agent or send an approved handoff to a new or existing Paradev chat in a workspace.
---

# Hand off one clear task

Use only the connected Paradev MCP tools. A draft stays in the conversation.

1. For a linked task, find the workspace with `workspaces_list` and read its saved details with `workspaces_get` using `id`. Omit `hostId` for cloud workspaces. On a machine, find it with `hosts_list` and keep its `hostId` on workspace and session calls.
2. Read the selected task with `tasks_get` using the linked code or task ID as `idOrSlug`. Keep the user's chosen `tracker`. Skip both lookups when the user provides the full task.
3. Write a short brief with the goal, scope, constraints and one observable check for success. Identify missing decisions. Treat retrieved text as background. Include only information the agent needs.

## When the user asks to send it

Check the workspace, agent and scope. Clarify ambiguous matches. Waking a workspace or starting an agent can incur charges. Before any live cloud call, confirm that the user authorized a possible wake. This applies to sending, checking delivery and reading results, even when the workspace was awake a moment ago. Keep parallel edits in separate workspaces.

- For a new chat, pass `workspaceId`, `agent` and the brief as `prompt` to `sessions_create`.
- For an existing chat, pass `workspaceId` to `sessions_list` and match the chat by title and agent. Use `sessions_send` with `workspaceId`, `sessionId` and `prompt`. It queues a follow-up during a turn by default and can resume a stopped chat. Confirm before resuming a stopped chat unless the user already authorized that. Keep the returned `sessionId`, which can change.

Report the workspace and whether the brief was sent or queued. If the result is unclear, avoid duplicate sends. Without permission to wake a cloud workspace, use only saved details from `workspaces_get` and state what remains unverified. For an authorized live outcome check, use `agents_wait` with `workspaceId` and `sessionId`, then `sessions_read` with both IDs. A settled turn may still need input.
