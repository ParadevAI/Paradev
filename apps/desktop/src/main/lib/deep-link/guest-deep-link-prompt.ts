interface GuestDeepLinkPromptOptions {
	confirm: (url: string) => Promise<boolean>;
	open: (url: string) => Promise<void>;
}

/** The link without its query or fragment, which may hold tokens. */
export function deepLinkTarget(url: string): string {
	try {
		const parsed = new URL(url);
		return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
	} catch {
		return url.split(/[?#]/)[0] ?? "";
	}
}

/**
 * Asks before a deep link from a browser pane page reaches the app. While one
 * prompt is open, further links are dropped, so a page cannot stack prompts.
 */
export function createGuestDeepLinkPrompt({
	confirm,
	open,
}: GuestDeepLinkPromptOptions): (url: string) => Promise<void> {
	let prompting = false;
	return async (url) => {
		if (prompting) return;
		prompting = true;
		let accepted = false;
		try {
			accepted = await confirm(url);
		} finally {
			prompting = false;
		}
		if (accepted) await open(url);
	};
}
