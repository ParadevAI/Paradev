const MAX_WORDS = 8;
const MAX_QUERY = 200;

export interface SearchTerms {
	/** The query as typed, trimmed, for a plain substring match. */
	text: string;
	/** Each distinct word as its letter and digit runs of two or more characters. */
	words: string[][];
}

export function searchTerms(query: string): SearchTerms {
	const text = query.trim().slice(0, MAX_QUERY);
	const words: string[][] = [];
	const seen = new Set<string>();
	for (const word of text.split(/\s+/)) {
		const parts = (word.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(
			(part) => part.length >= 2,
		);
		const key = parts.join(" ");
		if (parts.length === 0 || seen.has(key)) continue;
		seen.add(key);
		words.push(parts);
		if (words.length === MAX_WORDS) break;
	}
	return { text, words };
}

/** A `to_tsquery` text that matches a message with every part of the word as a word prefix. */
export const prefixQuery = (parts: string[]) =>
	parts.map((part) => `'${part}':*`).join(" & ");
