export interface SourceText {
	path: string;
	text: string;
}

const ALLOW_MARKER = "query-combine-guard-allow:";

/**
 * `useQueries` calls with a `combine` and no `notifyOnChangeProps`. Those
 * track each prop the combine reads on every query's observer, so one combine
 * over N queries makes N² calls.
 */
export function findTrackedCombines(sources: SourceText[]): string[] {
	const found: string[] = [];
	for (const { path, text } of sources) {
		for (const match of text.matchAll(/useQueries\(\s*\{/g)) {
			const start = match.index ?? 0;
			let index = start + match[0].length;
			let depth = 1;
			while (depth > 0 && index < text.length) {
				const char = text[index];
				if (char === "{") depth += 1;
				if (char === "}") depth -= 1;
				index += 1;
			}
			const call = text.slice(start, index);
			if (!/\bcombine\s*:/.test(call)) continue;
			if (/\bnotifyOnChangeProps\s*:/.test(call)) continue;
			const linesBefore = text.slice(0, start).split("\n");
			if (linesBefore.at(-2)?.includes(ALLOW_MARKER)) continue;
			found.push(`${path}:${linesBefore.length}`);
		}
	}
	return found;
}
