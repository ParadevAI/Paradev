import { quoteShellToken } from "renderer/lib/argv";
import type { CodingAgentId } from "../../../../constants";

const LOGIN_ARGS: Record<CodingAgentId, string> = {
	claude: "auth login",
	codex: "login",
	grok: "login",
};

/**
 * Runs the binary detection found, by its absolute path. Before onboarding
 * ends, the terminal has no Paradev agent wrappers, so a bare name does not
 * reach a copy the app installed.
 */
export function agentSignInCommand(
	agent: CodingAgentId,
	binaryPath: string | null,
): string {
	return `${binaryPath ? quoteShellToken(binaryPath) : agent} ${LOGIN_ARGS[agent]}`;
}
