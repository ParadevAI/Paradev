import { readJwtClaim } from "./readJwtClaim";

/**
 * The `sub` claim of a JWT, read without verification — the CLI is naming
 * itself to a local host it already authenticates to with the host's secret,
 * so there is nothing to verify against. Null for anything that is not a JWT
 * (an `sk_live_` API key, a malformed token); the caller then simply sends
 * no user id.
 */
export function readJwtSubject(token: string): string | null {
	return readJwtClaim(token, "sub");
}
