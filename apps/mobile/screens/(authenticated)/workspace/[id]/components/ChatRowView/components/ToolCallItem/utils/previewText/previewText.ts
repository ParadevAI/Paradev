const FIRST_LINES = 40;
const FIRST_CHARS = 4_000;
const LINES_PER_STEP = 200;
const CHARS_PER_STEP = 20_000;

export type PreviewFrom = "start" | "end";

/** The part of `text` to show after `step` presses of "Show more". */
export function previewText(
	text: string,
	from: PreviewFrom,
	step: number,
): string {
	const maxLines = FIRST_LINES + LINES_PER_STEP * step;
	const maxChars = FIRST_CHARS + CHARS_PER_STEP * step;
	if (from === "start") {
		let cut = -1;
		for (let line = 0; line < maxLines; line += 1) {
			cut = text.indexOf("\n", cut + 1);
			if (cut === -1) return text.slice(0, maxChars);
		}
		return text.slice(0, Math.min(cut, maxChars));
	}
	let cut = text.length;
	for (let line = 0; line < maxLines; line += 1) {
		cut = cut > 0 ? text.lastIndexOf("\n", cut - 1) : -1;
		if (cut === -1) return text.slice(-maxChars);
	}
	return text.slice(Math.max(cut + 1, text.length - maxChars));
}
