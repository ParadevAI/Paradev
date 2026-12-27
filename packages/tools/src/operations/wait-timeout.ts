import { z } from "zod";
import type { Operation } from "../operation";

/** Stays under the MCP route's 800 s maxDuration, with room for the reads around the wait. */
export const WAIT_TIMEOUT_MAX_SECONDS = 750;
export const WAIT_TIMEOUT_DEFAULT_SECONDS = 600;

export const waitTimeoutInput = z
	.number()
	.min(1)
	.max(WAIT_TIMEOUT_MAX_SECONDS)
	.default(WAIT_TIMEOUT_DEFAULT_SECONDS)
	.describe(
		`Seconds before giving up, 1-${WAIT_TIMEOUT_MAX_SECONDS} (default ${WAIT_TIMEOUT_DEFAULT_SECONDS}).`,
	);

/** The CLI is not bound by a request duration, so its waits keep no upper limit. */
export function withUncappedWait<Input extends z.ZodObject, Output>(
	operation: Operation<Input, Output>,
	defaultSeconds = WAIT_TIMEOUT_DEFAULT_SECONDS,
): Operation<Input, Output> {
	return {
		...operation,
		input: operation.input.extend({
			timeoutSeconds: z.number().min(1).default(defaultSeconds),
		}) as unknown as Input,
	};
}
