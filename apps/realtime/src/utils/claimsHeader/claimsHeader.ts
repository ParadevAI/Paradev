export function encodeClaimsHeader(claims: object): string {
	return encodeURIComponent(JSON.stringify(claims));
}

// Isolates on the previous release still send the claims as raw JSON.
export function decodeClaimsHeader(raw: string): unknown {
	return JSON.parse(raw.startsWith("{") ? raw : decodeURIComponent(raw));
}
