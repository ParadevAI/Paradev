import * as p from "@clack/prompts";
import { CLIError } from "@superset/cli-framework";

/**
 * Guards a move: a yes in a terminal, or --yes without one, so an agent
 * never moves a workspace before its person agreed.
 */
export async function confirmMove({
	consequence,
	yes,
	rerun,
	isTerminal = Boolean(process.stdin.isTTY),
}: {
	consequence: string;
	yes: boolean | undefined;
	rerun: string;
	isTerminal?: boolean;
}): Promise<void> {
	if (yes) return;
	if (!isTerminal) {
		throw new CLIError(
			consequence,
			`Ask the person. When they agree, run: ${rerun} --yes`,
		);
	}
	const agreed = await p.confirm({
		message: `${consequence}. Move it?`,
		initialValue: false,
	});
	if (p.isCancel(agreed) || !agreed) throw new CLIError("Cancelled");
}
