import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

export const REPORT_EVENT_TOOL = "report_event";
export const EVENT_NOTE_MAX = 200;
const STATUSES = ["told", "did", "skipped"] as const;

export interface EventReport {
	status: (typeof STATUSES)[number];
	note: string;
	/** The event's message, by the id the input names it with (`#1a2b3c4d`). Needed when the turn has more than one event. */
	event?: string;
}

/** Records what the Dev did with an event of its turn, on the event's message. */
export type ReportEvent = (report: EventReport) => Promise<void>;

const ReportParams = Type.Object({
	status: Type.Union(
		STATUSES.map((status) => Type.Literal(status)),
		{
			description:
				"told: someone is needed (something urgent, a decision, a draft to approve) and you told the chat. did: you did something with it yourself (a task, a comment, a file). skipped: nothing was needed",
		},
	),
	note: Type.String({
		maxLength: EVENT_NOTE_MAX,
		description: "What you did, in a few words (at most 200 characters)",
	}),
	event: Type.Optional(
		Type.String({
			description:
				"The `Event message` id of the event you report on (like #1a2b3c4d). Needed when this turn has more than one event",
		}),
	),
});

const isStatus = (value: unknown): value is EventReport["status"] =>
	(STATUSES as readonly unknown[]).includes(value);

/** The `report_event` tool, only in a trigger event's turn: what came of the event, shown on its message in the chat. */
export function reportEventExtension(report: ReportEvent) {
	return (pi: ExtensionAPI) => {
		pi.registerTool({
			name: REPORT_EVENT_TOOL,
			label: "Report event",
			description:
				"Say what you did with this turn's event, before you finish: told, did or skipped, and a note of a few words. People see it on the event's message. Call it once for each event; a second call for the same one replaces the first.",
			promptSnippet: "Report what you did with the trigger's event",
			parameters: ReportParams,
			executionMode: "sequential",
			async execute(_toolCallId, params) {
				if (!isStatus(params.status))
					throw new Error("The status is told, did or skipped");
				const note = params.note.trim();
				if (!note) throw new Error("The note is empty");
				if (note.length > EVENT_NOTE_MAX)
					throw new Error(
						`The note is longer than ${EVENT_NOTE_MAX} characters: say it in a few words`,
					);
				const event = params.event?.trim();
				await report({
					status: params.status,
					note,
					...(event ? { event } : {}),
				});
				return {
					content: [
						{
							type: "text" as const,
							text: "Reported: people see it on the event's message.",
						},
					],
					details: undefined,
				};
			},
		});
	};
}
