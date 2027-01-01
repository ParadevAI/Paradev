import path from "node:path";
import { resolveAppHomeDir, resolveUserHomeDir } from "./paths";

export const MANAGED_CODING_AGENTS = ["claude", "codex", "grok"] as const;
export type ManagedCodingAgent = (typeof MANAGED_CODING_AGENTS)[number];

/**
 * Where an agent Paradev installed lives. Claude Code's path is its own
 * native installer's, so the copy updates itself and stays the user's.
 */
export function managedAgentBinaryPath(agent: ManagedCodingAgent): string {
	return agent === "claude"
		? path.join(
				resolveUserHomeDir(),
				".local",
				"bin",
				process.platform === "win32" ? "claude.exe" : "claude",
			)
		: path.join(resolveAppHomeDir(), "agents", "bin", agent);
}

export function managedCodexRootDir(): string {
	return path.join(resolveAppHomeDir(), "agents", "codex");
}

export function isManagedCodingAgent(
	binary: string,
): binary is ManagedCodingAgent {
	return MANAGED_CODING_AGENTS.some((agent) => agent === binary);
}
