import { TRPCClientError } from "@trpc/client";
import { deadlineFetch } from "../errors/transport-fetch";
import { isMissingProcedureError } from "../host-service/errors";

class ChatRouteMissingError extends Error {}

const HOST_ROUTE_NOT_FOUND = "404 Not Found";
const fetchWithDeadline = deadlineFetch(60_000);

/**
 * tRPC drops the status of an answer that is not its own, so a host without
 * the chat route is named here. Only the host's own words count: a cloud
 * sandbox that is gone also answers a plain 404, from its provider.
 */
export async function chatFetch(
	input: RequestInfo | URL | string,
	init?: RequestInit,
): Promise<Response> {
	const response = await fetchWithDeadline(input, init);
	const isTrpc = response.headers.get("content-type")?.includes("json");
	if (response.status !== 404 || isTrpc) return response;
	const body = await response.text();
	throw body === HOST_ROUTE_NOT_FOUND
		? new ChatRouteMissingError("The host does not serve chat")
		: new Error(body);
}

/** The host answered, and it has no chat service or one too old for this call. */
export function isChatNotServed(error: unknown): boolean {
	return (
		isMissingProcedureError(error) ||
		(error instanceof TRPCClientError &&
			error.cause instanceof ChatRouteMissingError)
	);
}
