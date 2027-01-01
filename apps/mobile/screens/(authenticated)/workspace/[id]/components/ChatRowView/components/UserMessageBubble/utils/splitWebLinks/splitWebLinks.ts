export interface TextPart {
	text: string;
	isLink: boolean;
}

// Stops at the punctuation of a sentence without spaces, as in Japanese.
const WEB_LINK = /https?:\/\/[^\s<>"'`[\]\u3000-\u303f\uff00-\uffef]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?*_~]$/;

function count(text: string, character: string): number {
	return text.split(character).length - 1;
}

/** A sentence or Markdown can end right after an address: `(see https://a.b/c).` */
function withoutSentenceEnd(link: string): string {
	const last = link.at(-1);
	if (
		TRAILING_PUNCTUATION.test(link) ||
		(last === ")" && count(link, ")") > count(link, "("))
	)
		return withoutSentenceEnd(link.slice(0, -1));
	return link;
}

export function splitWebLinks(text: string): TextPart[] {
	const parts: TextPart[] = [];
	let end = 0;
	for (const match of text.matchAll(WEB_LINK)) {
		const link = withoutSentenceEnd(match[0]);
		if (match.index > end)
			parts.push({ text: text.slice(end, match.index), isLink: false });
		parts.push({ text: link, isLink: true });
		end = match.index + link.length;
	}
	if (end < text.length) parts.push({ text: text.slice(end), isLink: false });
	return parts;
}
