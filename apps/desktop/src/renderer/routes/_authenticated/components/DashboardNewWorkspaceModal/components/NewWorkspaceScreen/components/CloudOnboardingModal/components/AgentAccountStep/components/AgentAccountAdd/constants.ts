import type { AgentAccountMethod } from "../../types";

/** An agent missing here can still be added with the default methods. */
export const ADD_METHODS: Record<string, readonly AgentAccountMethod[]> = {
	claude: ["claude-sign-in", "setup-token", "api-key"],
	codex: ["chatgpt-sign-in", "api-key"],
};

export const DEFAULT_ADD_METHODS: readonly AgentAccountMethod[] = ["api-key"];

export const API_KEY_PROVIDERS: Record<
	string,
	{ name: string; placeholder: string }
> = {
	claude: { name: "Anthropic", placeholder: "ANTHROPIC_API_KEY" },
	codex: { name: "OpenAI", placeholder: "OPENAI_API_KEY" },
	agy: { name: "Google", placeholder: "GEMINI_API_KEY" },
};
