import { createHash } from "node:crypto";
import {
	createSessionJwtCache,
	mintSessionJwt,
	SESSION_REJECTED_ERROR_NAME,
	type SessionJwtCache,
} from "@superset/shared/session-jwt";
import type { ApiAuthProvider } from "../types";

export { SESSION_REJECTED_ERROR_NAME };

const JWT_REFRESH_BUFFER_MS = 5 * 60 * 1000;
const JWT_CACHE_DURATION_MS = 55 * 60 * 1000;
// Every API call and every relay reconnect asks for a JWT, so a rejected
// session would otherwise hit /api/auth/token every few seconds per host.
// A synchronized fleet doing that trips Vercel's per-IP mitigation (2026-07-08).
const MINT_RETRY_BASE_MS = 5_000;
const MINT_RETRY_MAX_MS = 2 * 60 * 1000;
// Callers share one in-flight mint, so a stalled request must not hold them all.
const MINT_TIMEOUT_MS = 15_000;

function looksLikeJwt(token: string): boolean {
	const parts = token.split(".");
	return parts.length === 3 && parts.every(Boolean);
}

export interface JwtApiAuthProviderOptions {
	/**
	 * Returns the current session/api-key/JWT token to authenticate with.
	 * Called on every request, so token rotations (re-login, refresh) are
	 * picked up without restarting the host-service.
	 */
	getSessionToken: () => Promise<string>;
	onInvalidateCache?: () => void;
	apiUrl: string;
	mintTimeoutMs?: number;
}

export class JwtApiAuthProvider implements ApiAuthProvider {
	private readonly getSessionToken: () => Promise<string>;
	private readonly onInvalidateCache?: () => void;
	private readonly jwts: SessionJwtCache;

	constructor(options: JwtApiAuthProviderOptions) {
		this.getSessionToken = options.getSessionToken;
		this.onInvalidateCache = options.onInvalidateCache;
		this.jwts = createSessionJwtCache({
			mint: (sessionToken) =>
				mintSessionJwt({
					apiUrl: options.apiUrl,
					sessionToken,
					timeoutMs: options.mintTimeoutMs ?? MINT_TIMEOUT_MS,
				}),
			refreshLeewayMs: JWT_REFRESH_BUFFER_MS,
			unreadableExpiryTtlMs: JWT_CACHE_DURATION_MS,
			retryBaseMs: MINT_RETRY_BASE_MS,
			retryMaxMs: MINT_RETRY_MAX_MS,
		});
	}

	async getSessionScope(): Promise<string | null> {
		const token = await this.getSessionToken();
		return token ? createHash("sha256").update(token).digest("hex") : null;
	}

	async getHeaders(): Promise<Record<string, string>> {
		const jwt = await this.getJwt();
		return { Authorization: `Bearer ${jwt}` };
	}

	invalidateCache(): void {
		this.jwts.clear();
		this.onInvalidateCache?.();
	}

	async getJwt(): Promise<string> {
		const sessionToken = await this.getSessionToken();

		// CLI OAuth code+PKCE login stores the OAuth access token directly,
		// which is already a JWT signed by the same JWKS the relay verifies
		// against and carries `organizationIds` via customAccessTokenClaims.
		// Pass it through — no /api/auth/token exchange needed (and the
		// better-auth jwt plugin endpoint doesn't accept OAuth tokens
		// anyway, only sessions and api keys).
		if (looksLikeJwt(sessionToken)) {
			return sessionToken;
		}
		return this.jwts.get(sessionToken);
	}
}
