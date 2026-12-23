import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSession } from "@earendil-works/pi-coding-agent";

/**
 * The text of the session's final assistant message, or undefined when it has none. pi's `getLastAssistantText()`
 * goes back to an earlier reply when the final message has no text and did not end normally.
 */
export function lastReplyText(
	messages: AgentSession["messages"],
): string | undefined {
	const last = messages.findLast(
		(m): m is AssistantMessage =>
			m.role === "assistant" &&
			!(m.stopReason === "aborted" && m.content.length === 0),
	);
	const text = last?.content
		.map((part) => (part.type === "text" ? part.text : ""))
		.join("")
		.trim();
	return text || undefined;
}
