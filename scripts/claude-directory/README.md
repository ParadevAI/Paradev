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

Claude sends requests to the [Paradev MCP server](https://api.paradev.com/mcp) with your account permissions.

- Progress reports use saved workspace details. For live updates, Claude can read agent chats and their tool output. It can also read terminal text.
- Claude sends a brief to the agent you choose only when you ask. Agents can run commands and change files.
- Claude reads tasks from your chosen tracker. The Linear integration requires a paid plan. If you use it, task changes appear in Linear.
- Page updates use the page's title and sharing settings. Publishing sends the document to Paradev. Anyone with the link can open a public page.

If a tool is missing, reconnect Paradev. If data is missing, check which organization you chose when you signed in.

[Documentation](https://docs.paradev.com/mcp-server) · [Support](https://paradev.com/contact) · [Privacy policy](https://paradev.com/privacy) · [Terms](https://paradev.com/terms)
