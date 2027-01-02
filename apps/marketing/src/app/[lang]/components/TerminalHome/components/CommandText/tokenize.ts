export type TokenKind =
	| "keyword"
	| "program"
	| "flag"
	| "string"
	| "variable"
	| "operator"
	| "text";

export interface Token {
	kind: TokenKind;
	text: string;
}

const TOKEN =
	/("(?:[^"\\]|\\.)*")|(--?[a-zA-Z][\w-]*)|(\$\w+)|(\b(?:for|in|do|done)\b)|(\\(?=\n)|[|;])|(\s+|[^\s"|;]+)/g;

const KINDS: TokenKind[] = [
	"string",
	"flag",
	"variable",
	"keyword",
	"operator",
];

const PROGRAMS = new Set(["paradev", "brew", "curl", "sh", "xargs"]);

export function tokenize(command: string): Token[] {
	const tokens: Token[] = [];
	for (const match of command.matchAll(TOKEN)) {
		const text = match[0];
		const group = match.slice(1, 6).findIndex((part) => part !== undefined);
		const kind =
			KINDS[group] ?? (PROGRAMS.has(text) ? "program" : ("text" as const));
		tokens.push({ kind, text });
	}
	return tokens;
}
