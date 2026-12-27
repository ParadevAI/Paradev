---
name: plugins
description: Manage Paradev (formerly Superset) plugins and marketplaces. Use when installing, enabling, removing, or connecting plugins, or checking why their tools are unavailable.
argument-hint: what you want to install, connect, or call
allowed-tools: Bash(superset plugins:*) Bash(paradev plugins:*) Bash(superset mcp:*) Bash(paradev mcp:*) Bash(superset skills:*) Bash(paradev skills:*)
---

# Plugins and their tools

If `paradev` is not found, run the same command as `superset`, or update the CLI.

This skill is local-only: its steps need the paradev CLI on this machine, and the Paradev MCP tools do not cover them. In a chat host without a shell, say so and do not substitute other tools.

A plugin brings two things: **skills**, which land in the directories agents read, and **MCP
tools**, which are called through Paradev's proxy. Install state lives on the account, so a
plugin installed here is installed everywhere you sign in. The credential does not. It stays
server-side, and no token is ever written to this machine.

## 1. See what is there

```bash
paradev plugins list                  # installed, with status per plugin
paradev plugins list --available      # everything the marketplace offers
paradev skills list                   # skills on this machine, and their paths
```

The `status` column is the thing to read. `needs connection` means the skills are installed
but no account is authorized, so the tools will fail. That is a connect step, not a bug.

## 2. Install

```bash
paradev plugins install linear
paradev plugins install linear --update      # move to the marketplace's current version
paradev plugins install linear@superset      # when two marketplaces carry the same name
```

Install records the plugin on the account and materializes its skills locally. It prints
whether a connection is still needed.

## 3. Connect an account

Two shapes, and the plugin's manifest decides which:

```bash
paradev plugins connect linear                       # oauth2: prints a URL to open
paradev plugins connect sentry --inputs '{"api_key":"..."}'
echo '{"api_key":"..."}' | paradev plugins connect sentry --inputs -
```

Prefer stdin for a real credential: an argument is visible in `ps` and in shell history.
Let the user choose among connection methods. For OAuth, give them the URL.
Check the account with `paradev plugins list`. A connected status alone cannot
confirm a new scope. Verify the grant on the same account or report it as unverified.

## 4. Call its tools

Use the `PLUGIN` name from `paradev plugins list`. A connection ID can refer
to several plugins. List tools and check the current schema before calling.

```bash
paradev mcp tools --plugin linear
paradev mcp tools list_issues --plugin linear
paradev mcp call-tool list_issues --plugin linear
```

Pass JSON as the last argument or use `-` for stdin. See the `integrations`
skill for account selection, arguments, and results.

### Reading a failure

| What you see | What it means |
| --- | --- |
| `needs connection` in `plugins list` | Installed, not authorized. Run `plugins connect`. |
| Tool authorization error (401/403) | Offer to reconnect for invalid, revoked, or expired credentials or when the tool asks to reconnect for a new OAuth scope. Otherwise check account access. |
| `is not installed` | Installed on the account but not resolvable here; run `plugins install --update`. |
| More than one marketplace named | Two installs share the name. Re-run with `name@marketplace`. |

## 5. Turn things off

```bash
paradev plugins uninstall linear     # uninstall, and reap the skills it provisioned
paradev plugins disable linear       # keep the install, stop provisioning its skills
paradev plugins marketplace list
paradev plugins marketplace add owner/repo      # add a third-party marketplace
paradev plugins marketplace remove <name>
```

`uninstall` reaps only what the plugin provisioned; hand-written skills in the same directory
are left alone. It removes the plugin locally even when the account call fails, and says so.
Read that message: the stored credential is revoked as part of the account removal, so an
unconfirmed removal means the skills are gone from this machine while the connection lives
on. Check with `paradev plugins list` and run `uninstall` again.

## Anti-patterns

- Calling a tool without listing tools first. You are guessing at a name and a schema that
  the plugin owns.
- Passing a secret as a command argument when the command accepts stdin.
- Treating `paradev plugins sync` as a fix for a missing connection. Sync converges skills
  on this machine; it has nothing to do with credentials.
- Installing a plugin to "see what it does". Install writes to the user's account and every
  machine they use. Ask first.
