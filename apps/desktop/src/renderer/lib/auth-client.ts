import { apiKeyClient } from "@better-auth/api-key/client";
import { stripeClient } from "@better-auth/stripe/client";
import type { auth } from "@superset/auth/server";
import {
	customSessionClient,
	jwtClient,
	organizationClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { useSyncExternalStore } from "react";
import { env } from "renderer/env.renderer";
import { decodeJwtExpiresAtMs } from "renderer/lib/jwt-expiry";
import { electronTrpcClient } from "renderer/lib/trpc-client";

function createAuthSession(token: string | null) {
	return {
		token,
		sessionId: null as string | null,
		refreshInFlight: null as Promise<string | null> | null,
		refreshBlockedUntilMs: 0,
		refreshStartedAtMs: 0,
	};
}

let authSession = createAuthSession(null);
const authTokenListeners = new Set<() => void>();

function subscribeAuthToken(listener: () => void): () => void {
	authTokenListeners.add(listener);
	return () => authTokenListeners.delete(listener);
}

function getServerAuthToken(): null {
	return null;
}

export function setAuthToken(token: string | null) {
	if (token !== null && authSession.token === token) return;
	authSession = createAuthSession(token);
	setJwt(null);
	for (const listener of authTokenListeners) listener();
}

export function getAuthToken(): string | null {
	return authSession.token;
}

export function useAuthToken(): string | null {
	return useSyncExternalStore(
		subscribeAuthToken,
		getAuthToken,
		getServerAuthToken,
	);
}

let jwt: string | null = null;
let jwtExpiresAtMs: number | null = null;
let jwtGeneration = 0;

// Refresh ahead of expiry so a token handed to a WS URL is still valid by the
// time the relay verifies it.
const JWT_REFRESH_LEEWAY_MS = 60_000;
// After a refresh fails, callers get the cached token at once for this long.
const JWT_REFRESH_COOLDOWN_MS = 10_000;

export function setJwt(token: string | null) {
	jwt = token;
	jwtGeneration++;
	jwtExpiresAtMs = token ? decodeJwtExpiresAtMs(token) : null;
	// The main process dials the relay for port forwards with this same token
	// and has no auth client of its own; keep its copy current.
	electronTrpcClient.portForwards.setRelayToken
		.mutate({ token })
		.catch((err) => {
			console.warn("[auth] failed to hand relay token to main:", err);
		});
}

// Keep the stored bearer for Better Auth, but retire every relay request it started.
export function invalidateRelayJwt() {
	authSession = createAuthSession(authSession.token);
	authSession.refreshBlockedUntilMs = Date.now() + JWT_REFRESH_COOLDOWN_MS;
	setJwt(null);
}

export function confirmRelaySession(id: string) {
	// Cookie sessions can switch accounts without a bearer change.
	if (authSession.sessionId && authSession.sessionId !== id) {
		authSession = createAuthSession(authSession.token);
		setJwt(null);
	}
	authSession.sessionId = id;
	authSession.refreshBlockedUntilMs = 0;
	void ensureFreshJwt();
}

function jwtIsFresh(): boolean {
	if (!jwt) return false;
	if (jwtExpiresAtMs === null) return true;
	return Date.now() < jwtExpiresAtMs - JWT_REFRESH_LEEWAY_MS;
}

/** A token is cached and its expiry has passed, so the relay will refuse it. */
export function hasExpiredJwt(): boolean {
	return (
		jwt !== null && jwtExpiresAtMs !== null && Date.now() >= jwtExpiresAtMs
	);
}

export function getJwt(): string | null {
	// Relay JWTs rotate hourly, but this cache only updates when some API
	// response happens to carry `set-auth-jwt`. Sync callers (WS URL builders,
	// reconnect loops) can't await a refresh, so kick one off in the background
	// and let their next attempt pick up the fresh token.
	if (jwt && !jwtIsFresh()) void ensureFreshJwt();
	return jwt;
}

/**
 * Returns the cached JWT if it's still valid, otherwise mints a fresh one from
 * better-auth's `/token` endpoint (deduped across concurrent callers). Falls
 * back to the stale cached token if the refresh fails.
 */
export async function ensureFreshJwt(): Promise<string | null> {
	if (jwtIsFresh()) return jwt;
	if (
		!authSession.refreshInFlight &&
		Date.now() < authSession.refreshBlockedUntilMs
	) {
		return jwt;
	}
	return refreshJwt();
}

export function refreshJwt(): Promise<string | null> {
	const session = authSession;
	if (session.refreshInFlight) return session.refreshInFlight;

	const generationAtStart = jwtGeneration;
	session.refreshStartedAtMs = Date.now();
	session.refreshInFlight = authClient
		.token()
		.then((res) => {
			if (session !== authSession) return null;
			if (jwtGeneration !== generationAtStart) return jwt;
			if (res.error?.status === 401) {
				invalidateRelayJwt();
				return null;
			}
			const token = res.data?.token;
			if (typeof token === "string" && token) setJwt(token);
			return jwt;
		})
		.catch((err) => {
			console.warn("[auth] JWT refresh failed:", err);
			return session === authSession ? jwt : null;
		})
		.finally(() => {
			if (jwtGeneration === generationAtStart && !jwtIsFresh()) {
				session.refreshBlockedUntilMs = Date.now() + JWT_REFRESH_COOLDOWN_MS;
			}
			session.refreshInFlight = null;
		});
	return session.refreshInFlight;
}

/**
 * Waits for a refresh, but only until `maxWaitMs` after that refresh began:
 * a slow refresh keeps running, and callers arriving later do not wait again.
 */
export async function waitForFreshJwt(maxWaitMs: number): Promise<void> {
	const refresh = ensureFreshJwt();
	const remainingMs = authSession.refreshStartedAtMs + maxWaitMs - Date.now();
	if (remainingMs <= 0) return;
	await Promise.race([
		refresh,
		new Promise((resolve) => setTimeout(resolve, remainingMs)),
	]);
}

/**
 * Better Auth client for Electron desktop app.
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
		customFetchImpl: async (input, init) => {
			const session = authSession;
			const headers = new Headers(init?.headers);
			if (session.token) {
				headers.set("Authorization", `Bearer ${session.token}`);
			}
			const response = await fetch(input, { ...init, headers });
			const token = response.headers.get("set-auth-jwt");
			if (token && session === authSession) setJwt(token);
			return response;
		},
	},
});
