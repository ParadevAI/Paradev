---
name: run-zapier-actions
description: Do work in other apps through Zapier — find the right action, check which app connection it uses, read before you write, and get approval before anything that sends, creates, or changes data. Use when the user asks to send a message, create a record, look something up, or automate a step in an app that Paradev has no plugin for, or mentions Zapier or a Zap.
argument-hint: the app and what to do in it
allowed-tools: mcp__zapier__inspect_zapier_actions, mcp__zapier__discover_zapier_actions, mcp__zapier__enable_zapier_action, mcp__zapier__execute_zapier_read_action, mcp__zapier__execute_zapier_write_action, mcp__zapier__list_zapier_connections, mcp__zapier__manage_zapier_connections
---

# Run an action through Zapier

Zapier gives the agent a small set of tools that find, enable, and run actions
in other apps. A write action reaches real people and real records, and you
cannot undo it from here. Do these steps in this order.

If these tools are missing, the server is in managed mode. Follow
"Managed mode" below instead of steps 1–4.

## 1. Use what is already enabled

Run `inspect_zapier_actions` first. If an enabled action does the task, use it.
Only when none fits, search with `discover_zapier_actions` and enable the one
match with `enable_zapier_action`. Do not enable actions "in case they help".
Enabling one read or search action for a lookup in step 3 is not speculative.

## 2. Confirm the account

An app can have more than one connection (a work and a personal Gmail, two
Slack workspaces). Say which account the action will use: the `connection_id`
you pass, or else the app's `connections.default` from `inspect_zapier_actions`.
An action can also have its own connection set at mcp.zapier.com, which
overrides the app default. If it does, tell the user. When the account matters,
pass the approved account's `connection_id` on both the lookup and the write.
Use `list_zapier_connections` only to find the `connection_id` for a named
account. If the app has no connection, give the user the link from
`manage_zapier_connections` and stop until they connect it.

## 3. Read before you write

State the account once, before the lookup. Use the same account for the lookup
and the write: pass the write's `connection_id` to `execute_zapier_read_action`,
or use the default for both only if neither action has its own connection.
Resolve every id, channel, and recipient with
`execute_zapier_read_action` before a write. "Post in #launch" needs the
channel that exists, not a guess at its name. The target must come from an
enabled read or search action. If none is enabled for the app, enable one
suitable read action for this lookup. If none can be enabled, stop and tell
the user why.

If the lookup runs but cannot resolve a recipient (for example, a new email
address), you can use an exact address the user gave, after the user confirms
it.

## 4. Get approval for each write

Before `execute_zapier_write_action`, show the user the app, the approved
account by name, and the exact field values, and wait for a clear yes. A field
locked at mcp.zapier.com sends its configured value instead of yours, so the
user must confirm the action's configured values, including any locked
recipient. If they cannot, do not write. One approval covers one write. After
the write, report what Zapier returned (the id or link of what it made), not
only "done".

## Managed mode

In managed mode, each enabled action is its own tool, and there are no tools to
list connections or to find and enable actions. The server owner sets the
account for each app (or for each action) at mcp.zapier.com, and can lock field
values. No tool lets you list or change these settings.

1. **Find the action.** Use the enabled tool for the task. If no tool does it,
   tell the user and stop. Do not use a different action as a work-around.
2. **Confirm the account with the user.** You cannot check which account the
   tool uses. Tell the user that the write uses the connection set for this
   app or action at mcp.zapier.com, and ask them to confirm it is the correct
   account. If they are not sure, stop.
3. **Resolve targets.** If an enabled search or find tool for the same app can
   resolve an id, channel, or recipient, use it, but only if the lookup and the
   write use the same account. Each action can have its own connection, so ask
   the user to confirm this. If they cannot, do not use the lookup's id; stop.
   If there is no such tool, ask the user for the exact value. Do not guess.
4. **Get approval for each write.** Show the user the app, the account they
   confirmed, and the exact field values. A field locked at mcp.zapier.com
   sends its configured value instead of yours, so the user must confirm the
   action's configured values, including any locked recipient. If they cannot,
   do not write. Wait for a clear yes, then call the enabled action's own tool.
   One approval covers one write.

If you cannot confirm the account or a target, stop and ask the user before
any write.

## Anti-patterns

- **Writing on a guessed field value.** A wrong recipient is a sent email.
- **Retrying a write that timed out.** Read first to see if it already
  happened, or you send it twice.
- **Using Zapier when a Paradev plugin covers the app.** A direct plugin, such
  as Slack or Linear, has richer tools and fewer steps.
