const PRINTABLE_ASCII = /^[\x20-\x7e]*$/;

// Durable Objects on the previous release parse the header as raw JSON, so
// only a value workerd would warn about is encoded.
export function encodeClaimsHeader(claims: object): string {
	const json = JSON.stringify(claims);
	return PRINTABLE_ASCII.test(json) ? json : encodeURIComponent(json);
}

export function decodeClaimsHeader(raw: string): unknown {
	return JSON.parse(raw.startsWith("{") ? raw : decodeURIComponent(raw));
}
