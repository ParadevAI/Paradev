import { TRPCError } from "@trpc/server";
import { CLOUD_API_UNREACHABLE_ERROR_NAME } from "../../../api/fetchCloudApi";
import { SESSION_REJECTED_ERROR_NAME } from "../../../providers/auth/JwtAuthProvider";

const MAX_CAUSE_DEPTH = 8;

function describeTransportFailure(unreachable: {
	message?: unknown;
	cause?: unknown;
}): string {
	let detail =
		typeof unreachable.message === "string" ? unreachable.message : "";
	let current: unknown = unreachable.cause;
	for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth++) {
		if (typeof current !== "object" || current === null) break;
		const link = current as {
			code?: unknown;
			message?: unknown;
			cause?: unknown;
		};
		if (typeof link.message === "string" && link.message.length > 0)
			detail = link.message;
		else if (typeof link.code === "string") detail = link.code;
		current = link.cause;
	}
	return detail;
}

/**
 * Finds the `CloudApiUnreachableError` that `fetchCloudApi` throws, under the
 * `TRPCClientError` and `TypeError` that wrap it.
 */
function findUnreachableCause(error: unknown): string | null {
	let current: unknown = error;
	for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth++) {
		if (typeof current !== "object" || current === null) return null;
		const link = current as {
			name?: unknown;
			message?: unknown;
			cause?: unknown;
		};
		if (link.name === CLOUD_API_UNREACHABLE_ERROR_NAME)
			return describeTransportFailure(link);
		current = link.cause;
	}
	return null;
}

/**
 * Rethrows a failed call to our cloud API as SERVICE_UNAVAILABLE when the
 * request never got a response, so the Sentry middleware doesn't report the
 * user's network as a host-service bug. No-op for everything else: an
 * application error the cloud API returned or a response we could not parse
 * keeps reporting as a 500.
 */
export function rethrowCloudUnreachable(error: unknown): void {
	const message = findUnreachableCause(error);
	if (message === null) return;
	throw new TRPCError({
		code: "SERVICE_UNAVAILABLE",
		message: `Could not reach the Paradev cloud API: ${message}`,
	});
}

function hasSessionRejectedCause(error: unknown): boolean {
	let current: unknown = error;
	for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth++) {
		if (typeof current !== "object" || current === null) return false;
		const link = current as { name?: unknown; cause?: unknown };
		if (link.name === SESSION_REJECTED_ERROR_NAME) return true;
		current = link.cause;
	}
	return false;
}

/**
 * Rethrows as UNAUTHORIZED when the cloud API refused to mint a JWT for the
 * host's session: the user signed out elsewhere or the session expired.
 */
export function rethrowSessionRejected(error: unknown): void {
	if (!hasSessionRejectedCause(error)) return;
	throw new TRPCError({
		code: "UNAUTHORIZED",
		message: "The Paradev session of this host is no longer valid.",
	});
}
