import type { AgentAccountMethod } from "../../types";

/** An agent missing here can still be added with the default methods. */
export const ADD_METHODS: Record<string, readonly AgentAccountMethod[]> = {
	claude: ["claude-sign-in", "setup-token", "api-key"],
	codex: ["chatgpt-sign-in", "api-key"],
};

export const DEFAULT_ADD_METHODS: readonly AgentAccountMethod[] = ["api-key"];

export const API_KEY_PROVIDERS: Record<
	string,
	{ name: string; placeholder: string; keysUrl: string }
> = {
	claude: {
		name: "Anthropic",
		placeholder: "sk-ant-api03-…",
		keysUrl: "https://console.anthropic.com/settings/keys",
	},
	codex: {
		name: "OpenAI",
		placeholder: "sk-proj-…",
		keysUrl: "https://platform.openai.com/api-keys",
	},
	agy: {
		name: "Google",
		placeholder: "AIza…",
		keysUrl: "https://aistudio.google.com/apikey",
	},
};
