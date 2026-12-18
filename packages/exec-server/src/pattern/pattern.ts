import { RE2JS } from "re2js";

export interface LinePattern {
	test(line: string): boolean;
}

/**
 * RE2 syntax, matched in time linear in the line: a caller's pattern runs on the host's only thread, where a
 * backtracking one could stop it for minutes.
 */
export function compileLinePattern(source: string): LinePattern {
	const compiled = RE2JS.compile(source);
	return { test: (line) => compiled.matcher(line).find() };
}

export function isLinePattern(source: string): boolean {
	try {
		compileLinePattern(source);
		return true;
	} catch {
		return false;
	}
}
