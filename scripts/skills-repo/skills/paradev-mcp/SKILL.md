---
name: paradev-mcp
description: Connect to the Paradev MCP server to manage workspaces, run coding agents, schedule automations, and track tasks. Use when an agent needs to work with Paradev over MCP.
---

# Paradev MCP server

Use `https://api.paradev.com/mcp` with a client that supports Streamable HTTP.
The [Paradev plugin](https://github.com/paradevai/skills) already declares this server.
If your client has a connection to this URL, reuse it.

## Setup

To add the server directly, run the command for your client.

```bash
# Claude Code
claude mcp add --transport http paradev https://api.paradev.com/mcp

# OpenAI Codex
codex mcp add paradev --url https://api.paradev.com/mcp

# Gemini CLI
gemini mcp add --transport http paradev https://api.paradev.com/mcp
```

## Authentication

Sign in to Paradev in the browser when your client prompts you. The server supports OAuth 2.1
with PKCE and dynamic client registration. For a headless client, configure a Paradev API key
as a Bearer token in the client's credential store.

An unauthenticated POST returns `401`. Follow the `resource_metadata` URL in the
`WWW-Authenticate` header for OAuth discovery. See the [authentication guide](https://paradev.com/auth.md).

## Discover tools

Call `tools/list` on the connected server for the current tools, descriptions, input schemas
and annotations. If the response includes `nextCursor`, pass it as `cursor` in the next request.
You can also inspect the public [server card](https://api.paradev.com/.well-known/mcp/server-card.json)
without signing in.

Read the description and check the target and arguments before acting. The annotations are hints.

- `readOnlyHint: true` marks a read, such as `workspaces_list`, `tasks_list` or `automations_list`.
- `destructiveHint: true` can mean deleting or replacing data, or stopping work. Confirm the
  intended change with the user before calling the tool. For example, `workspaces_update`
  replaces the entire tag list when you pass `tags`, and `sessions_close` stops a running chat.
- `openWorldHint: true` means the tool can reach outside Paradev, for example by calling a
  connected service or running an agent on a user's machine.

## Run an agent

Use `workspaces_list` to find an existing workspace. Omit `hostId` for the cloud or pass
the machine's ID from `hosts_list`. Keep the same choice for subsequent calls.

To create a workspace, call `workspaces_create` with a `name` and choose where to run it.

- **Cloud.** Use `environments_list` to find the environment with the right repositories.
  Pass its ID as `environment`. Wait for `workspaces_list` to show `awake` before using the workspace.
- **Registered machine.** Use `projects_list` with `hostId` to find the repository.
  Pass `hostId`, `projectId` and a `branch` or `pr` for a new worktree.

Give related workspaces the same tag, such as `tags: ["auth-migration"]`, to group them in
the sidebar. If `workspaces_create` returns `alreadyExists: true`, check the existing tags
with `workspaces_list` and leave them unchanged unless the user requests a change.

To launch an agent when the workspace is ready, include `agents` in `workspaces_create`.
For an existing workspace, call `agents_create` with `workspaceId`, `agent` and `prompt`.
Use the `kind` from `agents_create` to follow the run. Include `workspaceId` on each call.

- For `chat`, use `sessionId` with `agents_wait` and `sessions_read`.
- For `terminal`, pass the returned `sessionId` as `terminalId` to `agents_wait` and `terminals_read`.

## Documentation

Read the [MCP server guide](https://docs.paradev.com/mcp-server) or use `docs_search` and
`docs_read` on the public documentation server at `https://docs.paradev.com/mcp`.
