import { formatTime, turnHeader } from "../../../../chats/turns/turn-header";
import { eventContext, type TriggerEvent } from "../../../triggerContext";

/** As long as the prompt of a Dev's trigger event gets; the event's payload is cut to fit. */
export const DEV_RUN_PROMPT_MAX = 32_000;
const EVENT_PAYLOAD_MAX = 12_000;
const CUT_NOTE = "(The event's payload was cut to fit.)";

/** How a Dev handles a trigger's event; the event is already in the chat as its own message. */
export const EVENT_HINT =
	"Handle this event as the trigger's instructions say. Speak in the chat only when someone is needed (something urgent, a decision, a draft to approve), with `reply` to the event message. Before you finish, call `report_event` once with what you did (told, did or skipped) and a note of a few words. Your final text isn't shown.";

export interface DevRun {
	name: string;
	instructions: string;
	triggerKind: string;
	at: Date;
	event: TriggerEvent | null;
	/** The event's message in the chat, which the Dev replies to. */
	eventMessageId?: string | null;
}

function build(run: DevRun, payloadChars: number): string {
	const header = turnHeader("Trigger event", [
		["Trigger", run.name],
		["App", run.triggerKind],
		["Time", formatTime(run.at)],
		[
			"Event message",
			run.eventMessageId && `#${run.eventMessageId.slice(0, 8)}`,
		],
	]);
	const parts = [`${header}\n${EVENT_HINT}`, run.instructions];
	if (run.event) {
		const { context, truncated } = eventContext(run.event, payloadChars);
		parts.push(
			[
				"The event that started it:",
				JSON.stringify(context, null, 2),
				...(truncated ? [CUT_NOTE] : []),
			].join("\n"),
		);
	}
	return parts.join("\n\n");
}

/** A Dev's turn for one trigger event: the Trigger event header, its instructions, and the event, cut to `maxLength`. */
export function devRunPrompt(run: DevRun, maxLength = DEV_RUN_PROMPT_MAX) {
	let payloadChars = EVENT_PAYLOAD_MAX;
	let prompt = build(run, payloadChars);
	while (prompt.length > maxLength && payloadChars > 0) {
		payloadChars = Math.max(0, payloadChars - (prompt.length - maxLength) - 64);
		prompt = build(run, payloadChars);
	}
	return prompt.length > maxLength ? prompt.slice(0, maxLength) : prompt;
}
