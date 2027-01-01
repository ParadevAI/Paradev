import type { ManagedCodingAgent } from "@superset/agent-setup/managed-agent-binaries";

export type CodingAgentId = ManagedCodingAgent;

export const CODING_AGENT_IDS: CodingAgentId[] = ["claude", "codex", "grok"];

export const CODING_AGENT_NAMES: Record<CodingAgentId, string> = {
	claude: "Claude Code",
	codex: "Codex",
	grok: "Grok Build",
};

export const CODING_AGENT_VENDORS: Record<CodingAgentId, string> = {
	claude: "Anthropic",
	codex: "OpenAI",
	grok: "xAI",
};

export const CODING_AGENT_MANUAL_INSTALL_URLS: Record<CodingAgentId, string> = {
	claude: "https://code.claude.com/docs/en/setup",
	codex: "https://github.com/openai/codex/releases/latest",
	grok: "https://docs.grok.com/build/overview",
};

export function isCodingAgentId(value: unknown): value is CodingAgentId {
	return CODING_AGENT_IDS.some((agent) => agent === value);
}
