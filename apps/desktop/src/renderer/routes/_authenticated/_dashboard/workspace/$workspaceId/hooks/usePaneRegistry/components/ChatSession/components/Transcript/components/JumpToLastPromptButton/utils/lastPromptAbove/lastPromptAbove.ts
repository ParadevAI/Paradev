import {
	rowMessageId,
	type TranscriptRow,
} from "../../../../utils/transcriptRows";

/** The id of the newest sent user message, when every row in view comes after it. */
export function lastPromptAbove(
	rows: readonly TranscriptRow[],
	visibleMessageIds: readonly string[],
): string | null {
	const prompt = rows.findLast(
		(row) => row.kind === "item" && row.item.kind === "user_message",
	);
	if (!prompt) return null;
	const firstVisible = rows.findIndex((row) =>
		visibleMessageIds.includes(rowMessageId(row)),
	);
	return firstVisible > rows.indexOf(prompt) ? rowMessageId(prompt) : null;
}
