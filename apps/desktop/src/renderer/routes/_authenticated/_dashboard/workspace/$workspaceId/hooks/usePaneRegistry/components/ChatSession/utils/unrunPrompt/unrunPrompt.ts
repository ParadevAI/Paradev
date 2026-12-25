import { type TurnGroup, unansweredMessage } from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";

/** The last turn's prompt, as sent, when the agent did nothing with it; otherwise undefined. */
export function unrunPrompt(groups: TurnGroup[]): UserContent[] | undefined {
	const prompt = unansweredMessage(groups.at(-1))?.content;
	return prompt?.some(
		(part) => part.type === "attachment" || (!part.hidden && part.text.trim()),
	)
		? prompt
		: undefined;
}
