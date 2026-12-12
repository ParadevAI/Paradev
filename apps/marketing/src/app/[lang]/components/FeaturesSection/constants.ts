import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export interface Feature {
	id: "agent-independence" | "parallel-execution" | "automations" | "cli-sdk";
	href?: string;
	title: MessageDescriptor;
	description: MessageDescriptor;
}

export const FEATURES: Feature[] = [
	{
		id: "agent-independence",
		title: msg({
			message: "Choose an agent for each task",
		}),
		description: msg({
			message:
				"Use Claude Code, Codex, or any coding agent. Choose per task or run several side by side.",
		}),
	},
	{
		id: "parallel-execution",
		href: "/parallel-coding-agents",
		title: msg({
			message: "Give each task its own branch",
		}),
		description: msg({
			message:
				"Describe what you need. Paradev creates a workspace with its own worktree and branch for the task.",
		}),
	},
	{
		id: "automations",
		href: "/automations",
		title: msg({
			message: "Turn a Sentry alert into a draft PR",
		}),
		description: msg({
			message:
				"Start agents automatically: from a Sentry error, a Linear issue, a GitHub pull request, or a schedule the agent sets itself.",
		}),
	},
	{
		id: "cli-sdk",
		href: "/mcp-install",
		title: msg({
			message: "Run your workflow from the CLI",
		}),
		description: msg({
			message:
				"Drive the entire app and cloud from the CLI, the SDK, or over MCP.",
		}),
	},
];
