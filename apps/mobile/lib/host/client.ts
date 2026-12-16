import { getFreshJwt } from "@/lib/auth/client";
import { env } from "@/lib/env";
import { apiClient } from "@/lib/trpc/client";

// Mobile relay access: this file only supplies the relay URL and a
// fresh-enough JWT from the auth client. Typed host tRPC clients live in
// lib/host-service/client.

// The API decides which relay this user's host is on. Primed once after
// sign-in and cached; the Expo env is the fallback until then and if the API
// is unreachable. Sync getter so the URL builders that depend on it stay sync.
let relayOverride: string | null = null;

export async function primeRelayUrl(): Promise<void> {
	try {
		const endpoint = await apiClient.host.relayEndpoint.query();
		if (endpoint?.url) relayOverride = endpoint.url.replace(/\/$/, "");
	} catch {
		// Keep the env fallback.
	}
}

export function getRelayUrl(): string {
	const url = relayOverride ?? env.EXPO_PUBLIC_RELAY_URL;
	if (!url) {
		throw new Error(
			"EXPO_PUBLIC_RELAY_URL is not set — live sessions need the relay. " +
				"Add it to your environment and restart `expo start`.",
		);
	}
	return url.replace(/\/$/, "");
}

export async function getHostAuthToken(options?: {
	forceRefresh?: boolean;
	signal?: AbortSignal;
}): Promise<string> {
	const token = getFreshJwt({ forceRefresh: options?.forceRefresh });
	const signal = options?.signal;
	if (!signal) return token;
	// The mint is shared between callers, so an abort ends this caller's wait only.
	return new Promise<string>((resolve, reject) => {
		const onAbort = () => reject(signal.reason ?? new Error("Aborted"));
		token
			.then(resolve, reject)
			.finally(() => signal.removeEventListener("abort", onAbort));
		if (signal.aborted) onAbort();
		else signal.addEventListener("abort", onAbort);
	});
}
