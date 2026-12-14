export type { CloudAccountAgent } from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";

export type AgentAccountMethod =
	| "claude-sign-in"
	| "setup-token"
	| "chatgpt-sign-in"
	| "api-key";
