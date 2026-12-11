import type { UserContent } from "@superset/chat/protocol";

/** The text typed into a chat whose start failed, added after any draft already waiting. */
export function draftAfterFailedStart(
	prompts: readonly UserContent[][],
	waiting: string | null,
): string | null {
	const typed = prompts.flatMap((prompt) =>
		prompt.flatMap((part) =>
			part.type === "text" && !part.hidden && part.text.trim()
				? [part.text]
				: [],
		),
	);
	const draft = [waiting, ...typed].filter(Boolean).join("\n\n");
	return draft || null;
}
