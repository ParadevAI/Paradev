import stripAnsi from "strip-ansi";

const TOKEN_PREFIX = "sk-ant-oat01-";
const MIN_TOKEN_BODY = 40;

/**
 * The last token `claude setup-token` printed. The CLI hard-wraps long lines,
 * so a token may continue on the next line; a blank line ends it.
 */
export function extractSetupToken(output: string): string | null {
	const text = stripAnsi(output).replace(/\r/g, "");
	const start = text.lastIndexOf(TOKEN_PREFIX);
	if (start === -1) return null;
	let token = TOKEN_PREFIX;
	let i = start + TOKEN_PREFIX.length;
	while (i < text.length) {
		const char = text[i];
		if (/[A-Za-z0-9_-]/.test(char)) {
			token += char;
			i++;
			continue;
		}
		if (char !== "\n") break;
		let next = i + 1;
		while (text[next] === " ") next++;
		if (text[next] === "\n" || !/[A-Za-z0-9_-]/.test(text[next] ?? "")) break;
		i = next;
	}
	return token.length - TOKEN_PREFIX.length >= MIN_TOKEN_BODY ? token : null;
}
