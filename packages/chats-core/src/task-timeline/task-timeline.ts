import type { ChatState } from "../chat-state/chat-state.ts";
import type { Message, TaskActivity } from "../model/model.ts";
import { activityLine } from "../task-activity-line/task-activity-line.ts";

/**
 * A task's activity and its thread's messages as one conversation, oldest first: what someone said is a message, what
 * happened is a note.
 */
export function taskTimeline(
	state: ChatState,
	chatId: string,
	activity: TaskActivity[],
	messages: Message[],
	now: Date,
): Message[] {
	const entries = activity.map((entry): Message => {
		const { who, text, tone } = activityLine(state, entry, now);
		const base = {
			id: `activity-${entry.id}`,
			taskActivityId: entry.id,
			chatId,
			at: entry.at,
		};
		if (who && (tone === "comment" || tone === "work"))
			return who.kind === "dev"
				? { ...base, authorId: null, authorDevId: who.id, text }
				: { ...base, authorId: who.id, text };
		return {
			...base,
			authorId: null,
			text: who && tone === "event" ? `${who.name} ${text}` : text,
		};
	});
	return [...entries, ...messages].sort((a, b) => a.at.localeCompare(b.at));
}
