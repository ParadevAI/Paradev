import type { AgentId } from "../AgentLogo";

export const SUPPORTED_AGENTS: { id: AgentId; name: string }[] = [
	{ id: "claude", name: "Claude Code" },
	{ id: "codex", name: "Codex" },
	{ id: "cursor", name: "Cursor Agent" },
	{ id: "gemini", name: "Gemini" },
	{ id: "opencode", name: "OpenCode" },
	{ id: "copilot", name: "Copilot" },
	{ id: "vibe", name: "Mistral Vibe" },
	{ id: "grok", name: "Grok CLI" },
	{ id: "kimi", name: "Kimi Code" },
	{ id: "devin", name: "Devin" },
	{ id: "amp", name: "Amp" },
	{ id: "hermes", name: "Hermes" },
	{ id: "muse", name: "Muse Code" },
	{ id: "kiro", name: "Kiro" },
];
