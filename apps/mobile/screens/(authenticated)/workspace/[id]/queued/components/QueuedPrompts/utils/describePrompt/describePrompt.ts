import {
	countLines,
	firstLine,
	parsePastedText,
	splitQuotedReplies,
	userMessageText,
} from "@superset/chat/core";
import type { UserMessage } from "@superset/chat/protocol";

export function describePrompt(prompt: Pick<UserMessage, "content">): {
	label: string;
	lines: number;
} {
	const quoted = splitQuotedReplies(userMessageText(prompt));
	const { text, pastes } = parsePastedText(quoted.text);
	const attachmentNames = prompt.content.flatMap((part) =>
		part.type === "attachment" ? [part.name] : [],
	);
	const label =
		text ||
		firstLine(pastes[0] ?? quoted.quotes[0] ?? "") ||
		attachmentNames.join(", ");
	return {
		label: label.replace(/\n/g, " "),
		lines: pastes.reduce((sum, paste) => sum + countLines(paste), 0),
	};
}
