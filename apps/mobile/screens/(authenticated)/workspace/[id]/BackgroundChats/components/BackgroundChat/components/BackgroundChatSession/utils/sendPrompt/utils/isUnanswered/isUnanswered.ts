import { TRPCClientError } from "@trpc/client";
import { TransportError } from "@/lib/errors/transport-fetch";

/** Codes the relay answers with itself when the host is offline or slow. The host did not refuse. */
const RELAY_CODES = new Set(["SERVICE_UNAVAILABLE", "BAD_GATEWAY"]);

/** The host gave no answer of its own, so it may or may not have the prompt. */
export function isUnanswered(error: unknown): boolean {
	return (
		error instanceof TransportError ||
		(error instanceof TRPCClientError &&
			(error.data == null || RELAY_CODES.has(error.data.code)))
	);
}
