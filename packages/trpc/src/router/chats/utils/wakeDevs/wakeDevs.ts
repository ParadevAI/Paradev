import type { chatsMessages } from "@superset/db/schema";
import { chatsTurnRuntime, triggerTurns } from "../../turns";

/** Wakes the Devs that should answer a person's message. A failure here never fails the send. */
export async function wakeDevs(
	message: typeof chatsMessages.$inferSelect,
): Promise<{ ambiguousMentions?: string[] }> {
	const runtime = chatsTurnRuntime();
	if (!runtime) return {};
	try {
		const { ambiguousMentions } = await triggerTurns(runtime, message);
		return ambiguousMentions.length > 0 ? { ambiguousMentions } : {};
	} catch (error) {
		console.error("[chats] no Dev was woken for", message.id, error);
		return {};
	}
}
