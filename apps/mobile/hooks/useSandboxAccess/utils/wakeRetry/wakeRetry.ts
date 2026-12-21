import { TRPCClientError } from "@trpc/client";
import { TransportError } from "@/lib/errors/transport-fetch";

const WAKE_RETRIES = 3;
const WAKE_RETRY_DELAY_MS = 700;

/** Desktop's rule: only a wake that could not reach the server tries again; a refused wake shows at once. */
export function wakeRetry(failureCount: number, error: unknown): boolean {
	const unreachable =
		error instanceof TransportError ||
		(error instanceof TRPCClientError &&
			(error.data == null ||
				error.data.code === "SERVICE_UNAVAILABLE" ||
				error.data.code === "BAD_GATEWAY"));
	return unreachable && failureCount < WAKE_RETRIES;
}

export function wakeRetryDelayMs(attempt: number): number {
	return WAKE_RETRY_DELAY_MS * (attempt + 1);
}
