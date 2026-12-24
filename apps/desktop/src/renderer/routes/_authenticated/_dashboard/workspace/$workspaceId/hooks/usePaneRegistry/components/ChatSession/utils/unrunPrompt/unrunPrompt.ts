import type { TurnGroup } from "@superset/chat/core";
import type { UserContent, UserMessage } from "@superset/chat/protocol";

/** The last turn's prompt, as sent, when the agent did nothing with it; otherwise undefined. */
export function unrunPrompt(groups: TurnGroup[]): UserContent[] | undefined {
	const entries = groups.at(-1)?.entries ?? [];
	let prompt: UserContent[] | undefined;
	for (const entry of entries) {
		if (entry.kind !== "item") return undefined;
		if (entry.item.kind === "user_message") {
			prompt = (entry.item as UserMessage).content;
		} else if (entry.item.kind !== "notice") {
			return undefined;
		}
	}
	return prompt?.some(
		(part) => part.type === "attachment" || (!part.hidden && part.text.trim()),
	)
		? prompt
		: undefined;
}
