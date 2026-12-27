/** What identifies the signed-in session: the value of better-auth's session cookie. */
export function sessionKeyFromCookie(cookie: string | null): string | null {
	for (const pair of (cookie ?? "").split("; ")) {
		const separator = pair.indexOf("=");
		if (separator > 0 && pair.slice(0, separator).endsWith("session_token")) {
			return pair.slice(separator + 1) || null;
		}
	}
	return null;
}
