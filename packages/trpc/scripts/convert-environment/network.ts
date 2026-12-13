import { createRequire } from "node:module";
import { neonConfig } from "@neondatabase/serverless";

type Init = RequestInit & { retry?: { retries?: number } };
type Base = (url: string, init?: Init) => Promise<Response>;

/** Bun answers `import "undici"` with its own fetch, which ignores the SDK's `dispatcher` and ends a response quiet for 5 min. */
const sdkUndici: { fetch: Base } = createRequire(
	createRequire(import.meta.url).resolve("@vercel/sandbox"),
)("undici/index.js");

/** The request never left this machine, so sending it again is always safe. */
const UNSENT = new Set([
	"ENOTFOUND",
	"EAI_AGAIN",
	"ECONNREFUSED",
	"ENETUNREACH",
	"EHOSTUNREACH",
	"ENETDOWN",
	"UND_ERR_CONNECT_TIMEOUT",
]);
const CUT_OFF = new Set([
	"ECONNRESET",
	"EPIPE",
	"ETIMEDOUT",
	"UND_ERR_SOCKET",
	"UND_ERR_HEADERS_TIMEOUT",
]);
const FIRST_WAIT_MS = 1000;
const LONGEST_WAIT_MS = 30_000;
export const NETWORK_PATIENCE_MS = 5 * 60 * 1000;

function networkCode(error: unknown): string | null {
	for (let at = error, depth = 0; at && depth < 4; depth++) {
		const code = (at as { code?: unknown }).code;
		if (typeof code === "string" && (UNSENT.has(code) || CUT_OFF.has(code)))
			return code;
		at = (at as { cause?: unknown }).cause;
	}
	return null;
}

/**
 * A fetch for the SDK and the Neon driver that outlasts a short network drop.
 * A request cut off midway is sent again only when that is safe: a read, or one the
 * SDK itself would retry (it passes `retries: 0` for a command it streams).
 * An HTTP error is a response, so it is never retried here.
 */
export function patientFetch(
	options: {
		base?: Base;
		resendCutOff?: boolean;
		patienceMs?: number;
		sleep?: (ms: number) => Promise<unknown>;
		now?: () => number;
	} = {},
): typeof fetch {
	const base = options.base ?? sdkUndici.fetch;
	const resendCutOff = options.resendCutOff ?? true;
	const patienceMs = options.patienceMs ?? NETWORK_PATIENCE_MS;
	const sleep = options.sleep ?? Bun.sleep;
	const now = options.now ?? Date.now;
	const patient = async (url: string, init?: Init): Promise<Response> => {
		const method = (init?.method ?? "GET").toUpperCase();
		const resendable =
			resendCutOff &&
			(method === "GET" || method === "HEAD" || init?.retry?.retries !== 0);
		let giveUpAt: number | null = null;
		for (
			let wait = FIRST_WAIT_MS;
			;
			wait = Math.min(wait * 2, LONGEST_WAIT_MS)
		) {
			try {
				return await base(url, init);
			} catch (error) {
				const code = networkCode(error);
				if (!code || init?.signal?.aborted) throw error;
				if (!UNSENT.has(code) && !resendable) throw error;
				giveUpAt ??= now() + patienceMs;
				if (now() + wait > giveUpAt) throw error;
				console.warn(
					`network: ${method} ${new URL(url).host} failed with ${code}; trying again in ${wait / 1000} s`,
				);
				await sleep(wait);
			}
		}
	};
	return patient as unknown as typeof fetch;
}

/** A query cut off midway may have run, so only one that never left is sent again. */
export function retryDatabaseConnects(): void {
	neonConfig.fetchFunction = patientFetch({ resendCutOff: false });
}
