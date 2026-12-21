import { REPLY_HINT } from "../../../../chats/turns/engine";
import { formatTime, turnHeader } from "../../../../chats/turns/turn-header";
import { eventContext, type TriggerEvent } from "../../../triggerContext";

/** As long as a Dev's automation prompt gets; the event's payload is cut to fit. */
export const DEV_RUN_PROMPT_MAX = 32_000;
const EVENT_PAYLOAD_MAX = 12_000;
const CUT_NOTE = "(The event's payload was cut to fit.)";

export interface DevRun {
	name: string;
	instructions: string;
	triggerKind: string;
	at: Date;
	event: TriggerEvent | null;
}

function build(run: DevRun, payloadChars: number): string {
	const header = turnHeader("Automation", [
		["Automation", run.name],
		["Trigger", run.triggerKind],
		["Time", formatTime(run.at)],
	]);
	const parts = [`${header}\n${REPLY_HINT}`, run.instructions];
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

/** A Dev's turn for one automation run: the Automation header, its instructions, and the event, cut to `maxLength`. */
export function devRunPrompt(run: DevRun, maxLength = DEV_RUN_PROMPT_MAX) {
	let payloadChars = EVENT_PAYLOAD_MAX;
	let prompt = build(run, payloadChars);
	while (prompt.length > maxLength && payloadChars > 0) {
		payloadChars = Math.max(0, payloadChars - (prompt.length - maxLength) - 64);
		prompt = build(run, payloadChars);
	}
	return prompt.length > maxLength ? prompt.slice(0, maxLength) : prompt;
}
