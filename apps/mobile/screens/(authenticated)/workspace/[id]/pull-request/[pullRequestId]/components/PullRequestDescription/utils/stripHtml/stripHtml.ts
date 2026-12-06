const CODE = /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`/g;

const COMMENT = /<!--[\s\S]*?-->/g;

const MEDIA = /<picture\b[\s\S]*?<\/picture>|<img\b[^>]*>|<source\b[^>]*>/gi;

const ANCHOR = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;

const LINE_BREAK = /<br\s*\/?>/gi;
const BLOCK_TAGS =
	/(?:<\/?(?:blockquote|dd|details|div|dl|dt|h[1-6]|hr|li|ol|p|pre|section|summary|table|td|th|tr|ul)\b[^>]*>)+/gi;
const WORD_BEFORE = /[^\s*_~][*_~]*$/;
const WORD_AFTER = /^[*_~]*[^\s*_~.,;:!?)\]}]/;
const CONTEXT = 16;
const REMAINING_TAG = /<\/?[a-zA-Z][^>]*>/g;
const EXTRA_BLANK_LINES = /\n{3,}/g;

function stripSegment(segment: string, before = "", after = ""): string {
	const separateWords = (tags: string, offset: number, text: string) => {
		const end = offset + tags.length;
		const left = before + text.slice(Math.max(0, offset - CONTEXT), offset);
		const right = text.slice(end, end + CONTEXT) + after.slice(0, CONTEXT);
		return WORD_BEFORE.test(left) && WORD_AFTER.test(right) ? " " : "";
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
