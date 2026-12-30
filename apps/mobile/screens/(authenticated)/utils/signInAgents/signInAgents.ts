export interface SignInAgent {
	id: "claude" | "codex";
	label: string;
	apiKey: { placeholder: string; keysUrl: string };
}

/** The agents `agentCredential.set` can place in a cloud workspace. */
export const SIGN_IN_AGENTS: readonly SignInAgent[] = [
	{
		id: "claude",
		label: "Claude Code",
		apiKey: {
			placeholder: "sk-ant-…",
			keysUrl: "https://console.anthropic.com/settings/keys",
		},
	},
	{
		id: "codex",
		label: "Codex",
		apiKey: {
			placeholder: "sk-proj-…",
			keysUrl: "https://platform.openai.com/api-keys",
		},
	},
];

export function signInAgent(id: string | undefined): SignInAgent | undefined {
	return SIGN_IN_AGENTS.find((agent) => agent.id === id);
}
