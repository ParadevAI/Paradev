<div align="center">

<a href="https://paradev.com"><img width="100%" alt="Paradev: run many coding agents in parallel. The Paradev desktop app with a sidebar of agent sessions grouped by project, and Claude Code finishing one task while other agents work." src="https://paradev.com/images/readme/banner.gif" /></a>

### Paradev plugin

Skills and an MCP connection that let your coding agent drive Paradev.

**Install for:** <img height="16" valign="middle" alt="" src="https://raw.githubusercontent.com/paradevai/paradev/main/packages/ui/src/assets/icons/preset-icons/claude.svg" />&nbsp;[**Claude Code**](#claude-code) &nbsp;&bull;&nbsp; <picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/paradevai/paradev/main/packages/ui/src/assets/icons/preset-icons/hermes-white.svg" /><img height="16" valign="middle" alt="" src="https://raw.githubusercontent.com/paradevai/paradev/main/packages/ui/src/assets/icons/preset-icons/hermes.svg" /></picture>&nbsp;[**Hermes**](#hermes) &nbsp;&bull;&nbsp; <picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/paradevai/paradev/main/packages/ui/src/assets/icons/preset-icons/codex-white.svg" /><img height="16" valign="middle" alt="" src="https://raw.githubusercontent.com/paradevai/paradev/main/packages/ui/src/assets/icons/preset-icons/codex.svg" /></picture>&nbsp;[**Codex**](#codex-cursor-gemini-cli-and-others) &nbsp;&bull;&nbsp; <img height="16" valign="middle" alt="" src="https://raw.githubusercontent.com/paradevai/paradev/main/packages/ui/src/assets/icons/preset-icons/cursor.svg" />&nbsp;[**Cursor**](#codex-cursor-gemini-cli-and-others) &nbsp;&bull;&nbsp; <img height="16" valign="middle" alt="" src="https://raw.githubusercontent.com/paradevai/paradev/main/packages/ui/src/assets/icons/preset-icons/gemini.svg" />&nbsp;[**Gemini CLI**](#codex-cursor-gemini-cli-and-others) &nbsp;&bull;&nbsp; [**Any MCP client**](#any-mcp-client)

[Documentation](https://docs.paradev.com) &nbsp;&bull;&nbsp; [MCP server](https://docs.paradev.com/mcp-server) &nbsp;&bull;&nbsp; [Privacy](https://paradev.com/privacy) &nbsp;&bull;&nbsp; [Discord](https://discord.gg/cZeD9WYcV7)

[![Version](https://img.shields.io/github/v/tag/paradevai/skills?label=version&sort=semver&style=flat)](https://github.com/paradevai/skills/tags)
[![License](https://img.shields.io/badge/license-MIT-blue?style=flat)](https://github.com/paradevai/paradev/blob/main/LICENSE.md)

</div>

## What's in the plugin

Paradev (formerly Superset) runs coding agents in parallel, each in its own workspace. This
plugin lets your agent drive Paradev for you: create workspaces, start and monitor agents, manage
tasks, schedule automations, publish pages, and lay out panes in the desktop app.

| Part | What it does |
|---|---|
| **Skills** | Guides that teach your agent to use Paradev. The [full list](#skills) is below. |
| **MCP connection** | Connects your agent to the Paradev server at `https://api.paradev.com/mcp`. |
| **Command** | `/paradev-automation` edits one automation's prompt, shows its recent runs, or starts a one-off run. |

## Get started

### 1. Add the plugin to your agent

If you use the Paradev desktop app, skip this step. The app already installs the skills and keeps
them up to date.

#### Claude Code

```text
/plugin marketplace add paradevai/skills
/plugin install paradev@paradev
```

The skills answer to `paradev:<skill>`. Do not also install it when you use the desktop app:
Claude Code then loads this copy and skips the app's. If you installed `superset@superset`
before, keep one of the two, not both.

#### Hermes

```bash
hermes plugins install paradevai/skills --enable
hermes mcp add paradev --url https://api.paradev.com/mcp --auth oauth
```

The second command signs you in to the Paradev MCP server.

#### Codex, Cursor, Gemini CLI, and others

```bash
npx skills add https://paradev.com
```

The skills install as `paradev-<name>`. This installs the skills only. For the MCP connection, see
[Any MCP client](#any-mcp-client).

#### Any MCP client

Connect `https://api.paradev.com/mcp`. This gives your agent Paradev's tools, but not the skills.
To connect a specific client, see [paradev.com/mcp-install](https://paradev.com/mcp-install).

### 2. Sign in

The first time your agent uses the Paradev MCP server, it asks you to sign in to Paradev in your
browser. In Claude Code, you can also run `/mcp`.

### 3. Install the `paradev` CLI

The skills run the `paradev` CLI when your agent has no Paradev MCP tools, and for the steps that
the server does not cover, such as browser panes and pane layouts. The desktop app includes the
CLI. To install it on its own, follow
[Install the CLI](https://docs.paradev.com/cli/getting-started), then sign in:

```bash
paradev auth login      # opens your browser to sign in
paradev auth whoami     # confirms the account and organization
```

`superset` is an alias for the same binary. For CI or a headless machine, pass an API key with
`--api-key` or set `PARADEV_API_KEY`. Create the key in the desktop app, under **Settings → API
Keys**.

### 4. Ask your agent

For example: "Split this refactor across three agents and tell me when they finish", or "What did
my agents do while I was away?"

## What your agent can do

<table>
<tr>
<td width="50%" valign="middle">

### Run agents in parallel

Your agent creates workspaces on new branches, starts coding agents in them with a prompt, sends
follow-ups, and collects the results. Agents that edit code each get their own workspace and
branch. They run on a Paradev host: the desktop app, a machine that runs `paradev start`, or a
cloud workspace.

[`orchestrate` skill →](skills/orchestrate/SKILL.md)

</td>
<td width="50%">
<a href="skills/orchestrate/SKILL.md"><img src="https://paradev.com/images/readme/cli-demo.gif" alt="Creating a workspace with an agent from the superset CLI, then listing workspaces" width="100%" /></a>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Schedule automations

Turn a recurring chore into an agent that runs on a schedule, or on an event from GitHub, Linear,
Slack, Sentry, or email. Automations need the Pro plan.

[`automate` skill →](skills/automate/SKILL.md)

</td>
<td width="50%">
<a href="skills/automate/SKILL.md"><img src="https://paradev.com/images/readme/automations.png" alt="The Automations list with event and schedule triggers and the last run of each" width="100%" /></a>
</td>
</tr>
</table>

Your agent can also:

- **Check on your agents.** [`standup`](skills/standup/SKILL.md) reports what finished, what
  needs review, and what is blocked. It reads your workspaces, tasks, and agent terminals, and
  changes nothing unless you ask.
- **Test its work in a browser.** [`browser`](skills/browser/SKILL.md) opens pages in a workspace
  browser pane, takes screenshots, reads the console, and clicks through flows. Browser panes need
  the desktop app.
- **Use desktop apps.** [`computer`](skills/computer/SKILL.md) works through a separate
  accessibility driver, Cua Driver or Peekaboo, and not through Paradev.
- **Publish pages.** [`page`](skills/page/SKILL.md) publishes an HTML page to a link and answers
  the comments that readers pin to it.
- **Set things up.** [`environment`](skills/environment/SKILL.md) prepares cloud environments,
  [`plugins`](skills/plugins/SKILL.md) installs plugins and connects their accounts, and
  [`setup`](skills/setup/SKILL.md) makes a repo Paradev-ready.
- **Fix Paradev problems.** [`doctor`](skills/doctor/SKILL.md) finds and fixes connection, host,
  terminal, sign-in, and update problems.

## Skills

The desktop app includes the skills below. The public plugin also includes
[`paradev-mcp`](https://github.com/paradevai/skills/blob/main/skills/paradev-mcp/SKILL.md),
which shows agents how to connect and discover tools over MCP.

<!-- BEGIN bundled-skills (generated by `bun run generate:skills`) -->
- `10x`: Audit your Paradev usage and set up the features you're missing
- `automate`: Turn a recurring chore into a scheduled Paradev automation
- `browser`: Open, screenshot, read, and drive web pages in a workspace browser pane
- `computer`: Operate native desktop apps and windows through an accessibility driver
- `contribute`: Fork, set up, and open a merge-ready PR against paradevai/paradev
- `doctor`: Diagnose and fix Paradev connection, host, terminal, auth, or update problems
- `environment`: Set up a cloud environment so new workspaces start ready
- `feedback`: Report a Paradev bug, feature request, or feedback privately or on GitHub
- `integrations`: List and call the tools your connected integrations expose
- `orchestrate`: Coordinate coding agents through Paradev CLI
- `page`: Publish a self-contained HTML page to a shareable URL and answer the comments on it
- `panes`: Arrange panes and the right sidebar in a Paradev workspace
- `plugins`: Install plugins, connect their accounts, and call their MCP tools
- `setup`: Make a repo Paradev-ready with .paradev/config.toml
- `standup`: Digest of what your Paradev agents did and what needs you
<!-- END bundled-skills -->

## How it works

The plugin connects your agent to the Paradev MCP server, `https://api.paradev.com/mcp`:
`.mcp.json` declares it for Claude Code and `mcp.json` for agents that read the Agent Plugins
format. When your agent has the Paradev MCP tools, `10x`, `automate`, `environment`,
`orchestrate`, `page`, and `standup` use them, and `doctor` and `feedback` use them for some
steps. Otherwise they run the local `paradev` CLI through Bash. The other desktop skills and the
`paradev-automation` command work only on your machine.

- Skills that work with your account read and change workspaces, agents, terminals, tasks,
  automations, environments, pages, and desktop panes.
- Skills that call a plugin or a connected integration use `paradev mcp`. It sends tool calls to
  the Paradev API, which attaches the stored credential and forwards the call to that
  integration's MCP server.
- **`browser`** drives the browser pane in a Paradev workspace. It uses Browser Use only when a
  pane cannot reach the page, and asks before it installs anything.
- **`computer`** drives desktop apps through Cua Driver or Peekaboo, and asks which to install
  if neither is present.
- **`feedback`** uses `paradev feedback`, or the GitHub CLI (`gh`) for a public issue.
- **`contribute`** uses the GitHub CLI (`gh`).
- **`10x`** and **`standup`** each include a read-only shell script
  (`skills/10x/scripts/audit.sh`, `skills/standup/scripts/sweep.sh`). The scripts call the
  `paradev` CLI and print JSON.

## Data handling

- The CLI sends requests to the Paradev API as your signed-in account.
- Integration credentials stay on the Paradev server. No integration token is written to your
  machine.
- Your agent client (for example Claude Code or Codex) stores and manages the sign-in token for
  the Paradev MCP server. The plugin does not store it.
- `page` uploads the HTML you choose and makes it visible to your organization.
- `feedback` sends a report privately to the Paradev team, or opens a public GitHub issue. It
  asks before it includes repository contents, terminal output, or logs.
- `standup` only reads your account. It changes nothing unless you ask.
- The `10x` audit only reads your account. It changes nothing unless you ask.

<details>
<summary><strong>FAQ</strong></summary>
<br />

<details>
<summary>Why is the repository called <code>skills</code>?</summary>
<br />

It started as a collection of skills. It now holds the whole plugin: the skills, the MCP
connection, and the `paradev-automation` command.

</details>

<details>
<summary>Is this the same as the Paradev MCP server?</summary>
<br />

No. The MCP server at `https://api.paradev.com/mcp` gives any MCP client Paradev's tools. This
plugin connects your agent to that server and adds skills that teach the agent how to use Paradev.

</details>

<details>
<summary>Do I need the Paradev desktop app?</summary>
<br />

Not for most skills. They need the `paradev` CLI or the Paradev MCP tools, and a Paradev account.
To run agents, you also need a Paradev host: the desktop app, a machine that runs `paradev start`,
or a cloud workspace (paid plans). The `panes` skill and browser panes need the desktop app,
because panes live there. Without the app, the `browser` skill can use Browser Use instead.

</details>

</details>

## Source and license

The source is [`plugins/paradev`](https://github.com/paradevai/paradev/tree/main/plugins/paradev)
in paradevai/paradev. [paradevai/skills](https://github.com/paradevai/skills) is a generated copy,
so send changes to paradevai/paradev. The plugin is
[MIT licensed](https://github.com/paradevai/paradev/blob/main/LICENSE.md).
