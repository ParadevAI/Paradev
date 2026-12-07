function hasOwnScheme(src: string): boolean {
	return /^[a-z][a-z0-9+.-]*:/i.test(src);
}

/**
 * The host an image source would be fetched from, or null when it needs no
 * network: `data:`, `blob:`, a `file:` URL with no host, or a relative path on
 * the app's own origin. An absolute http(s) URL always returns its host.
 */
export function remoteImageHost(
	src: string | undefined,
	base: string,
): string | null {
	const trimmed = src?.trim();
	if (!trimmed) return null;
	if (/^(data|blob):/i.test(trimmed)) return null;
	let url: URL;
	let own: URL;
	try {
		url = new URL(trimmed, base);
		own = new URL(base);
	} catch {
		return null;
	}
	if (url.protocol === "file:") return url.host || null;
	if (url.protocol !== "http:" && url.protocol !== "https:") return null;
	if (!hasOwnScheme(trimmed) && url.origin === own.origin) return null;
	return url.host;
}
