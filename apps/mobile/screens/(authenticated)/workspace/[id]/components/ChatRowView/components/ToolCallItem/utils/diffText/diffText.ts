import type { ToolContent } from "@superset/chat/protocol";
import { structuredPatch } from "diff";

type DiffToolContent = Extract<ToolContent, { type: "diff" }>;

export interface DiffText {
	/** One line per diff line, each starting with "+", "-" or a space. */
	text: string;
	/** Null when the two sides were too different to compare line by line. */
	stats: { additions: number; deletions: number } | null;
}

export const HUNK_GAP = "⋯";

const MAX_PATCH_CHARS = 400_000;
const MAX_EDIT_LENGTH = 500;

function linesOf(text: string): string[] {
	return text === "" ? [] : text.replace(/\r?\n$/, "").split(/\r?\n/);
}

export function diffText(content: DiffToolContent): DiffText {
	const before = content.oldText ?? "";
	const after = content.deleted ? "" : content.newText;
	const patch =
		before && after && before.length + after.length <= MAX_PATCH_CHARS
			? structuredPatch("", "", before, after, undefined, undefined, {
					context: 3,
					maxEditLength: MAX_EDIT_LENGTH,
				})
			: undefined;
	if (!patch) {
		const removed = linesOf(before);
		const added = linesOf(after);
		return {
			text: [
				...removed.map((line) => `-${line}`),
				...added.map((line) => `+${line}`),
			].join("\n"),
			stats:
				before && after
					? null
					: { additions: added.length, deletions: removed.length },
		};
	}
	const hunks = patch.hunks.map((hunk) =>
		hunk.lines.filter((line) => !line.startsWith("\\")),
	);
	const count = (sign: string) =>
		hunks.flat().filter((line) => line.startsWith(sign)).length;
	return {
		text: hunks.map((lines) => lines.join("\n")).join(`\n${HUNK_GAP}\n`),
		stats: { additions: count("+"), deletions: count("-") },
	};
}
