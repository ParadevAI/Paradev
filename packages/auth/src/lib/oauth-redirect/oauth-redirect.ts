/**
 * Normalize localhost variants in a URL so that `localhost` and `127.0.0.1`
 * are treated as equivalent. OAuth 2.1 requires exact string matching on
 * redirect_uri, but some MCP clients (e.g. OpenCode) register with
 * `127.0.0.1` and then authorize with `localhost` (or vice-versa).
 */
export function normalizeLocalhostUri(uri: string): string {
	return uri.replace(/^(https?:\/\/)localhost(:\d+)/, "$1127.0.0.1$2");
}

export function devCliRedirectUris(webUrls: string[]) {
	return [
		...new Set(
			webUrls.map((url) =>
				normalizeLocalhostUri(new URL("/cli/auth/code", url).toString()),
			),
		),
	];
}
