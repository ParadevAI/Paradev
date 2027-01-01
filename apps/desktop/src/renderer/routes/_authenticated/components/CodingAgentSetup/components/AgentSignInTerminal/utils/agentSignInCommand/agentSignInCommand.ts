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

export async function grokLoginExitCode(
	refetch: (options: { throwOnError: true }) => Promise<{
		isSuccess: boolean;
		data: { grokSignedIn?: boolean } | undefined;
	}>,
): Promise<0 | 1> {
	const result = await refetch({ throwOnError: true }).catch((error) => {
		console.warn(
			"[coding-agents] Could not refresh Grok sign-in status",
			error instanceof Error ? error.name : "unknown error",
		);
		return null;
	});
	return result?.isSuccess && result.data?.grokSignedIn === true ? 0 : 1;
}
