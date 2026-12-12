import type { UserContent } from "@superset/chat/protocol";
import { joinDrafts } from "../../../../utils/joinDrafts";

/** The text typed into a chat whose start failed, added after any draft already waiting. */
export function draftAfterFailedStart(
	prompts: readonly UserContent[][],
	waiting: string | null,
): string | null {
	return prompts
		.flatMap((prompt) =>
			prompt.flatMap((part) =>
				part.type === "text" && !part.hidden && part.text.trim()
					? [part.text]
					: [],
			),
		)
		.reduce<string | null>((draft, text) => joinDrafts(draft, text), waiting);
}
