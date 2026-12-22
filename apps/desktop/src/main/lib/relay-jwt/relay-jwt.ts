import { createSessionJwtCache } from "@superset/shared/session-jwt";

export interface RelayJwtSourceOptions {
	loadSessionToken: () => Promise<string | null>;
	mint: (sessionToken: string) => Promise<string>;
	/** Called with the new session token at sign-in, and with null at sign-out. */
	onSessionChange: (listener: (sessionToken: string | null) => void) => void;
	/** The token carries the organization list, so one minted before a change is refused for the new organization. */
	onMembershipChange: (listener: () => void) => void;
}

export interface RelayJwtSource {
	/** The signed-in session's JWT, minted when needed. Null when signed out. */
	get(): Promise<string | null>;
	/** What is cached for the signed-in session; a missing or stale token is refreshed in the background. */
	peek(): string | null;
}

/** The main process mints its own relay JWT from the stored session, so it never holds a copy from another account. */
export function createRelayJwtSource(
	options: RelayJwtSourceOptions,
): RelayJwtSource {
	const jwts = createSessionJwtCache({ mint: options.mint });
	let sessionToken: string | null = null;
	let lastReportedError: unknown = null;

	options.onSessionChange((next) => {
		sessionToken = next;
		if (!next) jwts.clear();
	});

	options.onMembershipChange(() => jwts.clear());

	async function get(): Promise<string | null> {
		const loaded = await options.loadSessionToken();
		sessionToken = loaded;
		if (!loaded) return null;
		try {
			await jwts.get(loaded);
		} catch (error) {
			if (error !== lastReportedError) {
				lastReportedError = error;
				console.warn("[relay-jwt] failed to mint the relay token:", error);
			}
		}
		return sessionToken === loaded ? jwts.peek(loaded) : null;
	}

	return {
		get,
		peek() {
			if (!jwts.isFresh(sessionToken)) void get();
			return jwts.peek(sessionToken);
		},
	};
}
