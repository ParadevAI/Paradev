import { ToolError } from "../../errors";

const MAX_PATTERN_LENGTH = 500;
const QUANTIFIER = /^(?:[*+?]|\{\d+(?:,\d*)?\})/;

/**
 * The pattern runs in the API server for MCP callers, so a pattern that can
 * backtrack exponentially is refused: a repeated group holding another
 * quantifier or an alternation, as in `(a+)+` or `(a|a)*`.
 */
export function compileWaitPattern(source: string): RegExp {
	if (source.length > MAX_PATTERN_LENGTH) {
		throw new ToolError(
			`match is longer than ${MAX_PATTERN_LENGTH} characters`,
		);
	}
	if (hasNestedRepetition(source)) {
		throw new ToolError(
			"match repeats a group that contains a quantifier or |",
			"Use a simpler pattern, e.g. 'listening on :\\d+'",
		);
	}
	try {
		return new RegExp(source, "m");
	} catch (error) {
		throw new ToolError(
			"match is not a valid regular expression",
			String(error),
		);
	}
}

function hasNestedRepetition(source: string): boolean {
	const groups: { risky: boolean }[] = [];
	let inClass = false;
	for (let index = 0; index < source.length; index++) {
		const char = source[index];
		if (char === "\\") {
			index++;
			continue;
		}
		if (inClass) {
			if (char === "]") inClass = false;
			continue;
		}
		if (char === "[") {
			inClass = true;
			continue;
		}
		const rest = source.slice(index + 1);
		if (char === "(") {
			groups.push({ risky: false });
			const prefix = /^\?(?:[:=!]|<[=!]|<[A-Za-z_]\w*>)/.exec(rest);
			if (prefix) index += prefix[0].length;
			continue;
		}
		if (char === ")") {
			const group = groups.pop();
			const repeated = QUANTIFIER.test(rest);
			if (group?.risky && repeated) return true;
			const parent = groups.at(-1);
			if (parent && (group?.risky || repeated)) parent.risky = true;
			continue;
		}
		const current = groups.at(-1);
		if (!current) continue;
		if (char === "|" || QUANTIFIER.test(source.slice(index))) {
			current.risky = true;
		}
	}
	return false;
}
