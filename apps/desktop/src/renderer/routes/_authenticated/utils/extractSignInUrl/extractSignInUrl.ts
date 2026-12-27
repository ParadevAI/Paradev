import stripAnsi from "strip-ansi";

const URL_CHARS = /^[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+$/;

/**
 * The last OAuth link the CLI printed. The CLI hard-wraps long lines, so a
 * link continues on each next line that holds only link characters.
 */
export function extractSignInUrl(output: string): string | null {
	const lines = stripAnsi(output).replace(/\r/g, "").split("\n");
	let found: string | null = null;
	for (let index = 0; index < lines.length; index++) {
		const start = lines[index]?.indexOf("https://") ?? -1;
		if (start === -1) continue;
		const head = lines[index]?.slice(start).match(/^\S+/)?.[0] ?? "";
		let url = head;
		let next = index + 1;
		const endsLine = lines[index]?.trimEnd().endsWith(head);
		while (endsLine && next < lines.length) {
			const part = lines[next]?.trim() ?? "";
			if (!part || !URL_CHARS.test(part)) break;
			url += part;
			next++;
		}
		if (url.includes("/oauth/")) found = url;
	}
	return found;
}
