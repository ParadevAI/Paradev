import { createInterface } from "node:readline";
import { CLIError } from "@superset/cli-framework";
import {
	AUTHORIZATION_TIMEOUT_MS,
	LoginInputClosedError,
} from "../../../lib/auth";

export async function readLoginCode(
	input: NodeJS.ReadableStream,
	signal: AbortSignal,
	timeoutMs = AUTHORIZATION_TIMEOUT_MS,
): Promise<string> {
	const deadline = AbortSignal.timeout(timeoutMs);
	const lines = createInterface({
		input,
		terminal: false,
		signal: AbortSignal.any([signal, deadline]),
	});
	try {
		for await (const line of lines) {
			if (line.trim()) return line;
		}
		if (signal.aborted) return "";
		const suggestion =
			"Run `paradev auth login` in a terminal or pipe an API key to `paradev auth login --api-key=-`.";
		if (deadline.aborted)
			throw new CLIError("Authorization timed out", suggestion);
		throw new LoginInputClosedError(
			"Input closed before sign-in completed",
			suggestion,
		);
	} finally {
		lines.close();
	}
}
