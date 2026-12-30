import type { ChatState } from "../chat-state/chat-state.ts";
import type { Message, TaskActivity } from "../model/model.ts";
import { activityLine } from "../task-activity-line/task-activity-line.ts";

/**
 * A task's activity and its thread's messages as one conversation, oldest first: what someone said is a message, what
 * happened is a note. While the thread has older messages to load, the activity from before the loaded ones waits. A Dev's
 * last message about a task is also the task's note, by the same id: it shows once.
 */
export function taskTimeline(
	state: ChatState,
	chatId: string,
	activity: TaskActivity[],
	{ messages, hasOlder }: { messages: Message[]; hasOlder: boolean },
	now: Date,
): Message[] {
	const from = (hasOlder && messages[0]?.at) || "";
	const said = new Set(messages.map(({ id }) => id));
	const shown = activity.filter(({ id, at }) => at >= from && !said.has(id));
	const entries = shown.map((entry): Message => {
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
