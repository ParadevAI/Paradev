import {
	API_KEY_PROVIDERS,
	type ApiKeyProvider,
} from "@superset/shared/agent-credentials";

export interface SignInAgent {
	id: "claude" | "codex";
	label: string;
	apiKey: ApiKeyProvider;
}

/** The agents `agentCredential.set` can place in a cloud workspace. */
export const SIGN_IN_AGENTS: readonly SignInAgent[] = [
	{ id: "claude", label: "Claude Code", apiKey: API_KEY_PROVIDERS.claude },
	{ id: "codex", label: "Codex", apiKey: API_KEY_PROVIDERS.codex },
];

export function signInAgent(id: string | undefined): SignInAgent | undefined {
	return SIGN_IN_AGENTS.find((agent) => agent.id === id);
}
