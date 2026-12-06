const CODE = /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`/g;

const COMMENT = /<!--[\s\S]*?-->/g;

const MEDIA = /<picture\b[\s\S]*?<\/picture>|<img\b[^>]*>|<source\b[^>]*>/gi;

const ANCHOR = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;

const LINE_BREAK = /<br\s*\/?>/gi;
const BLOCK_TAGS =
	/(?:<\/?(?:blockquote|dd|details|div|dl|dt|h[1-6]|hr|li|ol|p|pre|section|summary|table|td|th|tr|ul)\b[^>]*>)+/gi;
const EMPHASIS = /[*_~]/;
const CLOSING_PUNCTUATION = /[.,;:!?)\]]/;
const REMAINING_TAG = /<\/?[a-zA-Z][^>]*>/g;
const EXTRA_BLANK_LINES = /\n{3,}/g;

function stripSegment(segment: string, before = "", after = ""): string {
	const separateWords = (tags: string, offset: number, text: string) => {
		let left = offset - 1;
		while (EMPHASIS.test(text[left] ?? "")) left--;
		let right = offset + tags.length;
		while (EMPHASIS.test(text[right] ?? "")) right++;
		const leftChar = text[left] ?? before;
		const rightChar = text[right] ?? after;
		return /\S/.test(leftChar) &&
			/\S/.test(rightChar) &&
			!CLOSING_PUNCTUATION.test(text[offset + tags.length] ?? after)
			? " "
			: "";
	};
	return segment
		.replace(COMMENT, "")
		.replace(LINE_BREAK, "\n")
		.replace(MEDIA, "")
		.replace(ANCHOR, "$1")
		.replace(BLOCK_TAGS, separateWords)
		.replace(REMAINING_TAG, "");
}

/** Removes HTML GitHub would render and this view would print as prose. */
export function stripHtml(markdown: string): string {
	let out = "";
	let last = 0;
	for (const code of markdown.matchAll(CODE)) {
		const start = code.index ?? 0;
		out +=
			stripSegment(markdown.slice(last, start), markdown[last - 1], code[0]) +
			code[0];
		last = start + code[0].length;
	}
	out += stripSegment(markdown.slice(last), markdown[last - 1]);
	return out.replace(EXTRA_BLANK_LINES, "\n\n").trim();
}
