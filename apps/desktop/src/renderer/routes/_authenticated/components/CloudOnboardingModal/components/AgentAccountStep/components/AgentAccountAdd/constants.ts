import type { AgentAccountMethod } from "../../types";

/** An agent missing here can still be added with the default methods. */
export const ADD_METHODS: Record<string, readonly AgentAccountMethod[]> = {
	claude: ["claude-sign-in", "setup-token", "api-key"],
	codex: ["chatgpt-sign-in", "api-key"],
};

export const DEFAULT_ADD_METHODS: readonly AgentAccountMethod[] = ["api-key"];
