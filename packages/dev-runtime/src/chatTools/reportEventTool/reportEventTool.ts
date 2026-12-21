import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

export const REPORT_EVENT_TOOL = "report_event";
export const EVENT_NOTE_MAX = 200;
const STATUSES = ["told", "did", "skipped"] as const;

export interface EventReport {
	status: (typeof STATUSES)[number];
	note: string;
}

/** Records what the Dev did with its automation turn's event, on the event's message. */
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
});

const isStatus = (value: unknown): value is EventReport["status"] =>
	(STATUSES as readonly unknown[]).includes(value);

/** The `report_event` tool, only in an automation's turn: what came of the event, shown on its message in the chat. */
export function reportEventExtension(report: ReportEvent) {
	return (pi: ExtensionAPI) => {
		pi.registerTool({
			name: REPORT_EVENT_TOOL,
			label: "Report event",
			description:
				"Say what you did with this automation's event, before you finish: told, did or skipped, and a note of a few words. People see it on the event's message. Call it once; a second call replaces the first.",
			promptSnippet: "Report what you did with the automation's event",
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
				await report({ status: params.status, note });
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
