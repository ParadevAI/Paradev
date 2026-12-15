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

/**
 * Node's fetch (undici) rejects every network failure as `TypeError("fetch
 * failed")` with the cause attached, and a deadline signal as `TimeoutError`.
 * An invalid URL or header value, or a cancel by the caller, has another shape
 * and is a fault in our code, not the network.
 */
function isNetworkFailure(error: unknown): boolean {
	if (!(error instanceof Error)) return false;
	if (error.name === "TimeoutError") return true;
	return (
		error instanceof TypeError &&
		error.message === "fetch failed" &&
		error.cause !== undefined
	);
}

/**
 * `fetch` to our cloud API. A network failure throws a
 * `CloudApiUnreachableError`, whatever errno or library error caused it.
 */
export async function fetchCloudApi(
	input: string | URL | Request,
	init?: RequestInit,
): Promise<Response> {
	try {
		return await fetch(input, init);
	} catch (error) {
		if (!isNetworkFailure(error) || hasCertificateDateCause(error)) throw error;
		const unreachable = new Error("Could not reach the Paradev cloud API", {
			cause: error,
		});
		unreachable.name = CLOUD_API_UNREACHABLE_ERROR_NAME;
		throw unreachable;
	}
}
