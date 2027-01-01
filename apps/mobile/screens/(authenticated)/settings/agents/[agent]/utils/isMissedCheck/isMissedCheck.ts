import { TRPCClientError } from "@trpc/client";
import { isTransportError } from "@/lib/errors";

/** Our server or OpenAI was out of reach for one check; the code is still good. */
export function isMissedCheck(error: unknown): boolean {
	return (
		isTransportError(error) ||
		(error instanceof TRPCClientError && error.data?.code === "BAD_GATEWAY")
	);
}
