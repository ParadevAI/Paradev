const CODE = /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`/g;

const COMMENT = /<!--[\s\S]*?-->/g;

const MEDIA = /<picture\b[\s\S]*?<\/picture>|<img\b[^>]*>|<source\b[^>]*>/gi;

const ANCHOR = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;

const LINE_BREAK = /<br\s*\/?>/gi;
const BLOCK_TAGS =
	/(?:<\/?(?:blockquote|dd|details|div|dl|dt|h[1-6]|hr|li|ol|p|pre|section|summary|table|td|th|tr|ul)\b[^>]*>)+/gi;
const EMPHASIS_AT_END = /[*_~]+$/;
const EMPHASIS_AT_START = /^[*_~]+/;
const STARTS_WORD = /^[^\s.,;:!?)\]}]/;
const REMAINING_TAG = /<\/?[a-zA-Z][^>]*>/g;
const EXTRA_BLANK_LINES = /\n{3,}/g;

function countOf(text: string, run: string): number {
	return text.split(run).length - 1;
}

// An emphasis run belongs to the word beside it only when it closes (left)
// or opens (right) a pair on the same line.
function wordBefore(line: string): boolean {
	const run = line.match(EMPHASIS_AT_END)?.[0];
	if (!run) return /\S$/.test(line);
	return countOf(line, run) % 2 === 0 && /\S$/.test(line.slice(0, -run.length));
}

function wordAfter(line: string): boolean {
	const run = line.match(EMPHASIS_AT_START)?.[0];
	if (!run) return STARTS_WORD.test(line);
	return countOf(line, run) % 2 === 0 && /^\S/.test(line.slice(run.length));
}

function stripSegment(segment: string, before = "", after = ""): string {
	const separateWords = (tags: string, offset: number, text: string) => {
		const end = offset + tags.length;
		const lineStart = text.lastIndexOf("\n", offset - 1) + 1;
		const lineEnd = text.indexOf("\n", end);
		const left = (
			(lineStart === 0 ? before : "") + text.slice(lineStart, offset)
		).replace(REMAINING_TAG, "");
		const right = (
			lineEnd === -1
				? text.slice(end) + after.split("\n")[0]
				: text.slice(end, lineEnd)
		).replace(REMAINING_TAG, "");
		return wordBefore(left) && wordAfter(right) ? " " : "";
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
