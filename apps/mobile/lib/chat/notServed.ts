import { TRPCClientError } from "@trpc/client";
import { isMissingProcedureError } from "../host-service/errors";

class ChatRouteMissingError extends Error {}

/** tRPC drops the status of an answer that is not its own, so a host without the chat route is named here. */
export async function chatFetch(
	input: RequestInfo | URL | string,
	init?: RequestInit,
): Promise<Response> {
	const response = await fetch(input, init);
	const isTrpc = response.headers.get("content-type")?.includes("json");
	if (response.status === 404 && !isTrpc) {
		throw new ChatRouteMissingError("The host does not serve chat");
	}
	return response;
}

/** The host answered, and it has no chat service or one too old for this call. */
export function isChatNotServed(error: unknown): boolean {
	return (
		isMissingProcedureError(error) ||
		(error instanceof TRPCClientError &&
			error.cause instanceof ChatRouteMissingError)
	);
}
