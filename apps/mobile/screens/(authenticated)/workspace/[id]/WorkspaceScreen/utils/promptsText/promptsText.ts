import type { UserContent } from "@superset/chat/protocol";

/** Queued prompts as one composer draft. */
export function promptsText(prompts: readonly UserContent[][]): string {
	return prompts
		.map((prompt) =>
			prompt
				.flatMap((part) => (part.type === "text" ? [part.text] : []))
				.join(""),
		)
		.filter(Boolean)
		.join("\n\n");
}
