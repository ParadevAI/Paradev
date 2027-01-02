import type { AgentId } from "@/app/[lang]/components/AgentLogo";
import type { WorkspaceState } from "@/lib/workspace-states";

export const COMMAND = `paradev workspaces create --local \\
  --name "Retry failed webhooks" --branch retry-webhooks \\
  --agent codex --prompt "Add retries with backoff"`;

interface StartedWorkspace {
	task: string;
	agent: AgentId;
	agentName: string;
	state: WorkspaceState;
}

export const STARTED_WORKSPACES: readonly StartedWorkspace[] = [
	{
		task: "Retry failed webhooks",
		agent: "codex",
		agentName: "Codex",
		state: "working",
	},
	{
		task: "Log every delivery",
		agent: "opencode",
		agentName: "OpenCode",
		state: "working",
	},
	{
		task: "Alert on repeated failures",
		agent: "claude",
		agentName: "Claude Code",
		state: "finished",
	},
];
