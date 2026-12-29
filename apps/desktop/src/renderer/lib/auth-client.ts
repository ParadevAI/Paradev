import { apiKeyClient } from "@better-auth/api-key/client";
import { stripeClient } from "@better-auth/stripe/client";
import type { auth } from "@superset/auth/server";
import { createSessionJwtCache } from "@superset/shared/session-jwt";
import {
	customSessionClient,
	jwtClient,
	organizationClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { useSyncExternalStore } from "react";
import { env } from "renderer/env.renderer";

let authToken: string | null = null;
let authSession = new AbortController();
const authTokenListeners = new Set<() => void>();

function subscribeAuthToken(listener: () => void): () => void {
	authTokenListeners.add(listener);
	return () => authTokenListeners.delete(listener);
}

function getServerAuthToken(): null {
	return null;
}

export function setAuthToken(token: string | null) {
	if (authToken === token) return;
	authToken = token;
	const previous = authSession;
	authSession = new AbortController();
	previous.abort();
	for (const listener of authTokenListeners) listener();
}

export function getAuthSessionSignal(): AbortSignal {
	return authSession.signal;
}

export function getAuthToken(): string | null {
	return authToken;
}

export function useAuthToken(): string | null {
	return useSyncExternalStore(
		subscribeAuthToken,
		getAuthToken,
		getServerAuthToken,
	);
}

// Refresh failures hand callers the cached token at once for this long.
const JWT_REFRESH_COOLDOWN_MS = 10_000;
let jwtRefreshStartedAtMs = 0;
let lastReportedRefreshError: unknown = null;

const sessionJwts = createSessionJwtCache({
	mint: async (sessionToken) => {
		jwtRefreshStartedAtMs = Date.now();
		const res = await authClient.$fetch<{ token?: string }>("/token", {
			headers: { Authorization: `Bearer ${sessionToken}` },
		});
		const token = res.data?.token;
		if (typeof token !== "string" || !token) {
			throw new Error(
				`No JWT in the /token response (${res.error?.status ?? "no status"})`,
			);
		}
		return token;
	},
	retryBaseMs: JWT_REFRESH_COOLDOWN_MS,
	retryMaxMs: JWT_REFRESH_COOLDOWN_MS,
});

/** Keeps a JWT the API minted for `sessionToken`, unless that session is no longer the current one. */
export function rememberJwt(sessionToken: string, token: string): void {
	if (sessionToken === authToken) sessionJwts.store(sessionToken, token);
}

export function forgetJwt(): void {
	sessionJwts.clear();
}

/** A token is cached and its expiry has passed, so the relay will refuse it. */
export function hasExpiredJwt(): boolean {
	return sessionJwts.isExpired(authToken);
}

export function getJwt(): string | null {
	// Sync callers (WS URL builders, reconnect loops) can't await a refresh, so
	// kick one off in the background and let their next attempt pick up the
	// fresh token.
	if (authToken && !sessionJwts.isFresh(authToken)) void ensureFreshJwt();
	return sessionJwts.peek(authToken);
}

/**
 * Returns the current session's JWT, minting one from better-auth's `/token`
 * endpoint when the cached one is missing or near expiry (deduped across
 * concurrent callers). Falls back to the stale cached token if the refresh
 * fails. Null when signed out, or when the session changed during the wait.
 */
export async function ensureFreshJwt(options?: {
	forceRefresh?: boolean;
}): Promise<string | null> {
	const sessionToken = authToken;
	if (!sessionToken) return null;
	try {
		await sessionJwts.get(sessionToken, options);
	} catch (err) {
		if (err !== lastReportedRefreshError) {
			lastReportedRefreshError = err;
			console.warn("[auth] JWT refresh failed:", err);
		}
	}
	return sessionJwts.peek(authToken);
}

/**
 * Waits for a refresh, but only until `maxWaitMs` after that refresh began:
 * a slow refresh keeps running, and callers arriving later do not wait again.
 */
export async function waitForFreshJwt(maxWaitMs: number): Promise<void> {
	const refresh = ensureFreshJwt();
	const remainingMs = jwtRefreshStartedAtMs + maxWaitMs - Date.now();
	if (remainingMs <= 0) return;
	await Promise.race([
		refresh,
		new Promise((resolve) => setTimeout(resolve, remainingMs)),
	]);
}

/**
 * Better Auth client for Electron desktop app.
 *
 * Bearer authentication configured via onRequest hook.
 * Server has bearer() plugin enabled to accept bearer tokens.
 */
export const authClient = createAuthClient({
	baseURL: env.NEXT_PUBLIC_API_URL,
	plugins: [
		organizationClient({
			teams: { enabled: true },
			schema: {
				team: {
					additionalFields: {
						slug: { type: "string", input: true, required: true },
					},
				},
			},
		}),
		customSessionClient<typeof auth>(),
		stripeClient({ subscription: true }),
		apiKeyClient(),
		jwtClient(),
	],
	fetchOptions: {
		credentials: "include",
		onRequest: async (context) => {
			const token = getAuthToken();
			if (token && !context.headers.has("Authorization")) {
				context.headers.set("Authorization", `Bearer ${token}`);
			}
		},
		onResponse: async (context) => {
			const token = context.response.headers.get("set-auth-jwt");
			const sentAs = context.request.headers.get("Authorization");
			if (token && sentAs?.startsWith("Bearer ")) {
				rememberJwt(sentAs.slice("Bearer ".length), token);
			}
		},
	},
});
