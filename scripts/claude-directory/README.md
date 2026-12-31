# Paradev

Run coding agents in parallel in separate Paradev workspaces. Ask Claude which agents need a decision. Hand off the next task or turn the results into a Paradev Page.

## Connect your account

Open **Connectors** on the plugin page. If Paradev shows **Connected**, you're ready. Otherwise connect Paradev and sign in with OAuth.

To run an agent, connect your coding agent account and choose a workspace on a connected machine or in Paradev Cloud. Cloud workspaces and remote access require a [paid Paradev plan](https://paradev.com/pricing). Your agent provider may charge for usage.

## Try it

- “Which Paradev cloud workspaces have open pull requests? Link each PR and leave sleeping workspaces asleep.”
- “Show my high-priority tasks in Paradev's built-in tracker. Which one is due first? Leave the tasks unchanged.”
- “Draft a Paradev handoff for an agent to investigate why Save stays disabled after an edit. Show me the brief here without contacting an agent.”

## Permissions and data

These skills use the Paradev MCP server at `https://api.paradev.com/mcp` with your account permissions. Paradev stores workspace data and the content you create. Paradev may retain personal data for more than 30 days to provide the service or meet legal obligations. See the [privacy policy](https://paradev.com/privacy) and [list of subprocessors](https://paradev.com/subprocessors).

- Paradev sends tool usage to [PostHog](https://posthog.com/privacy) with user and organization IDs. This includes the client name, tool names and response times. Failed calls can include error text.
- Progress reports use saved workspace details and can include pull request information from [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). For live updates, Paradev sends Claude the requested agent messages and tool output or terminal text. Live checks can wake a cloud workspace and incur charges.
- Claude sends a handoff only when you ask. Your chosen agent and its model provider can receive the brief and relevant code. Agents can run commands and change files.
- Claude reads tasks from your chosen tracker. The optional [Linear](https://linear.app/privacy) integration sends task queries and edits to Linear. It requires a paid plan.
- Page updates use the page's title and sharing settings. Publishing sends the document to Paradev. Anyone with the link can open a public page.

The privacy policies for [chat agents](https://docs.paradev.com/chat) depend on your setup. See [Anthropic](https://www.anthropic.com/legal/privacy), [OpenAI](https://openai.com/policies/privacy-policy/), [Google Antigravity](https://antigravity.google/privacy/), [OpenCode](https://opencode.ai/legal/privacy-policy) or [Pi](https://pi.dev/privacy). If you connect a different model provider, its policy also applies.

If a tool is missing, reconnect Paradev. If data is missing, check which organization you chose when you signed in.

[Documentation](https://docs.paradev.com/mcp-server) · [Support](https://paradev.com/contact) · [Privacy policy](https://paradev.com/privacy) · [Terms](https://paradev.com/terms)
