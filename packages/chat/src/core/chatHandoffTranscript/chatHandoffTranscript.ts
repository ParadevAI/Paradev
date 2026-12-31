import type { UserMessage } from "../../protocol/items";
import type { SessionSnapshot } from "../reducer/reducer";
import { displayText } from "../reducer/reducer";
import type { TurnGroup } from "../timeline/deriveTimeline";
import { userMessageText } from "../transcript/transcript";

/**
 * The conversation as plain text, for handing to an agent that cannot resume
 * the session itself. Only the messages: tool calls, plans and approvals are
 * the agent's own working, and replaying them as prose invites the reader to
 * treat finished work as still pending.
 */
export function buildChatHandoffTranscript(
	groups: TurnGroup[],
	snapshot: SessionSnapshot,
	agentLabel: string,
): string {
	const lines: string[] = [];
	for (const group of groups) {
		for (const entry of group.entries) {
			if (entry.kind !== "item") continue;
			const { item } = entry;
			if (item.kind === "user_message") {
				const text = userMessageText(item as UserMessage).trim();
				if (text) lines.push(`User: ${text}`);
				continue;
			}
			if (item.kind === "agent_message") {
				const text = displayText(snapshot, item.id).trim();
				if (text) lines.push(`${agentLabel}: ${text}`);
			}
		}
	}
	return lines.join("\n\n");
}
