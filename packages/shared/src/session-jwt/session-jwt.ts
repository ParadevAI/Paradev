import { decodeJwtExpiresAtMs } from "./jwt-expiry";

const DEFAULT_REFRESH_LEEWAY_MS = 60_000;
const DEFAULT_RETRY_BASE_MS = 5_000;
const DEFAULT_RETRY_MAX_MS = 2 * 60 * 1000;

export interface SessionJwtCacheOptions {
	mint: (sessionToken: string) => Promise<string>;
	/** A token this close to its expiry is replaced before it is handed out again. */
	refreshLeewayMs?: number;
	/** Lifetime of a token whose `exp` cannot be read. Without it, such a token stays fresh. */
	unreadableExpiryTtlMs?: number;
	retryBaseMs?: number;
	retryMaxMs?: number;
}

export interface SessionJwtCache {
	/** The token last minted for this session, fresh or not. */
	peek(sessionToken: string | null): string | null;
	isFresh(sessionToken: string | null): boolean;
	isExpired(sessionToken: string | null): boolean;
	/** Rejects when the mint fails, and until the retry delay of that failure has passed. */
	get(
		sessionToken: string,
		options?: { forceRefresh?: boolean },
	): Promise<string>;
	/** Keeps a token that the server minted for this session by another route. */
	store(sessionToken: string, jwt: string): void;
	clear(): void;
}

/**
 * Short-lived JWTs derived from a session. Each token is held under the
 * session token it was minted for, so a response that arrives after sign-out
 * or an account change is never read by the session that replaced it.
 */
export function createSessionJwtCache(
	options: SessionJwtCacheOptions,
): SessionJwtCache {
	const refreshLeewayMs = options.refreshLeewayMs ?? DEFAULT_REFRESH_LEEWAY_MS;
	const retryBaseMs = options.retryBaseMs ?? DEFAULT_RETRY_BASE_MS;
	const retryMaxMs = options.retryMaxMs ?? DEFAULT_RETRY_MAX_MS;

	let entry: {
		sessionToken: string;
		jwt: string;
		expiresAtMs: number | null;
	} | null = null;
	let inFlight: { sessionToken: string; promise: Promise<string> } | null =
		null;
	let failure: {
		sessionToken: string;
		error: Error;
		count: number;
		retryAt: number;
	} | null = null;
	let latestSessionToken: string | null = null;

	const entryFor = (sessionToken: string | null) =>
		sessionToken !== null && entry?.sessionToken === sessionToken
			? entry
			: null;

	function keep(sessionToken: string, jwt: string): void {
		const expiresAtMs =
			decodeJwtExpiresAtMs(jwt) ??
			(options.unreadableExpiryTtlMs === undefined
				? null
				: Date.now() + options.unreadableExpiryTtlMs);
		entry = { sessionToken, jwt, expiresAtMs };
	}

	function isFresh(sessionToken: string | null): boolean {
		const cached = entryFor(sessionToken);
		if (!cached) return false;
		return (
			cached.expiresAtMs === null ||
			Date.now() < cached.expiresAtMs - refreshLeewayMs
		);
	}

	async function mint(sessionToken: string): Promise<string> {
		try {
			const jwt = await options.mint(sessionToken);
			failure = null;
			if (latestSessionToken === sessionToken) keep(sessionToken, jwt);
			return jwt;
		} catch (error) {
			const count =
				(failure?.sessionToken === sessionToken ? failure.count : 0) + 1;
			failure = {
				sessionToken,
				error: error instanceof Error ? error : new Error(String(error)),
				count,
				retryAt:
					Date.now() + Math.min(retryBaseMs * 2 ** (count - 1), retryMaxMs),
			};
			throw error;
		}
	}

	return {
		peek: (sessionToken) => entryFor(sessionToken)?.jwt ?? null,
		isFresh,
		isExpired(sessionToken) {
			const cached = entryFor(sessionToken);
			return (
				cached !== null &&
				cached.expiresAtMs !== null &&
				Date.now() >= cached.expiresAtMs
			);
		},
		async get(sessionToken, getOptions) {
			latestSessionToken = sessionToken;
			const cached = entryFor(sessionToken);
			if (cached && !getOptions?.forceRefresh && isFresh(sessionToken)) {
				return cached.jwt;
			}
			if (
				failure?.sessionToken === sessionToken &&
				Date.now() < failure.retryAt
			) {
				throw failure.error;
			}
			if (inFlight?.sessionToken === sessionToken) return inFlight.promise;
			const promise = mint(sessionToken).finally(() => {
				if (inFlight?.promise === promise) inFlight = null;
			});
			inFlight = { sessionToken, promise };
			return promise;
		},
		store(sessionToken, jwt) {
			latestSessionToken = sessionToken;
			keep(sessionToken, jwt);
		},
		clear() {
			entry = null;
			latestSessionToken = null;
		},
	};
}
