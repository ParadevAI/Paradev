// The browser keeps the session cookie where script cannot read it.
export function sessionKeyFromCookie(_cookie: string | null): string | null {
	return "browser-session";
}
