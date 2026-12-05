export const CLOUD_API_UNREACHABLE_ERROR_NAME = "CloudApiUnreachableError";

/**
 * An expired or not-yet-valid certificate is at least as likely to be ours as
 * the network's, so it keeps reporting.
 */
const CERTIFICATE_DATE_CODES = new Set([
	"CERT_HAS_EXPIRED",
	"CERT_NOT_YET_VALID",
]);

const MAX_CAUSE_DEPTH = 8;

function hasCertificateDateCause(error: unknown): boolean {
	let current: unknown = error;
	for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth++) {
		if (typeof current !== "object" || current === null) return false;
		const link = current as { code?: unknown; cause?: unknown };
		if (typeof link.code === "string" && CERTIFICATE_DATE_CODES.has(link.code))
			return true;
		current = link.cause;
	}
	return false;
}

function callerCancelled(signal: AbortSignal | null | undefined): boolean {
	return (
		signal?.aborted === true &&
		(signal.reason as { name?: unknown } | undefined)?.name !== "TimeoutError"
	);
}

/**
 * `fetch` to our cloud API. A rejected `fetch` never got an HTTP response, so
 * it throws a `CloudApiUnreachableError` instead of the raw transport error,
 * whatever errno or library error the network produced.
 */
export async function fetchCloudApi(
	input: string | URL | Request,
	init?: RequestInit,
): Promise<Response> {
	try {
		return await fetch(input, init);
	} catch (error) {
		if (callerCancelled(init?.signal) || hasCertificateDateCause(error))
			throw error;
		const unreachable = new Error("Could not reach the Paradev cloud API", {
			cause: error,
		});
		unreachable.name = CLOUD_API_UNREACHABLE_ERROR_NAME;
		throw unreachable;
	}
}
