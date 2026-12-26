import { ToolError } from "../../../errors";

const LIMIT_REACHED = "serverError.environment.limitReached";

/** Rethrows the API's environment-limit refusal with a hint that names the tools, not app settings. */
export function environmentLimitHint(error: unknown): never {
	const data = (error as { data?: { i18nKey?: unknown } } | null)?.data;
	if (data?.i18nKey === LIMIT_REACHED && error instanceof Error) {
		throw new ToolError(
			error.message,
			"See them with: paradev environments list. Archive one with: paradev environments archive <id>",
		);
	}
	throw error;
}
