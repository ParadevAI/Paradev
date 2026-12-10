import { type TurnGroup, userMessageText } from "@superset/chat/core";

export function suggestionContext(group: TurnGroup | undefined) {
	if (group?.turn?.status !== "completed") return null;

	let userMessage = "";
	let assistantReply = "";
	for (const entry of group.entries) {
		if (entry.kind !== "item" || entry.item.parentItemId) continue;
		const { item } = entry;
		if (item.kind === "user_message") {
			userMessage = userMessageText(item).trim();
			assistantReply = "";
		} else if (item.kind === "agent_message" && item.text.trim()) {
			assistantReply = item.text.trim();
		}
	}
	return userMessage && assistantReply
		? {
				userMessage: userMessage.slice(-1500),
				assistantReply: assistantReply.slice(-1500),
			}
		: null;
}
