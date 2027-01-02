import type { AgentId } from "../../../AgentLogo";

export type Support = "yes" | "partial" | "no";

export type Feature = "status" | "resume" | "usage" | "quota";

export interface SupportedAgent extends Record<Feature, Support> {
	name: string;
	logo?: AgentId;
}

const agent = (
	name: string,
	logo: AgentId | undefined,
	support: string,
): SupportedAgent => {
	const [status, resume, usage, quota] = Array.from(support, (mark) =>
		mark === "y" ? "yes" : mark === "p" ? "partial" : "no",
	) as [Support, Support, Support, Support];
	return { name, logo, status, resume, usage, quota };
};

export const SUPPORTED_AGENTS: SupportedAgent[] = [
	agent("Claude Code", "claude", "yyyy"),
	agent("Codex", "codex", "yyyy"),
	agent("OpenCode", "opencode", "yyyy"),
	agent("Grok", "grok", "yyyy"),
	agent("Cursor Agent", "cursor", "yyyn"),
	agent("Copilot", "copilot", "yyyn"),
	agent("Devin", "devin", "yyyn"),
	agent("Muse Code", "muse", "yyyn"),
	agent("Pi", "pi", "yyyn"),
	agent("Oh My Pi", undefined, "ynyn"),
	agent("Droid", undefined, "yynn"),
	agent("Gemini", "gemini", "yynn"),
	agent("Amp", "amp", "yynn"),
	agent("Kimi Code", "kimi", "yynn"),
	agent("Mastracode", "mastracode", "yynn"),
	agent("Mistral Vibe", "vibe", "pynn"),
	agent("UFO", undefined, "pnnn"),
	agent("Antigravity", "agy", "pyyy"),
	agent("fx", "fx", "nnyn"),
	agent("Hermes", "hermes", "nnyn"),
	agent("Kiro", "kiro", "nnnn"),
];
