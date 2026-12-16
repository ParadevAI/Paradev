import { describe, expect, test } from "bun:test";
import type {
	ExtensionAPI,
	ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import { type EventReport, reportEventsExtension } from "./reportEventsTool.ts";

function reportTool() {
	const reports: EventReport[][] = [];
	let tool: ToolDefinition | undefined;
	reportEventsExtension({
		reportEvents: async (events) => {
			reports.push(events);
			return events.length;
		},
	})({
		registerTool: (t: ToolDefinition) => void (tool = t),
	} as unknown as ExtensionAPI);
	const run = (events: EventReport[]) =>
		tool!.execute(
			"call-1",
			{ events } as never,
			undefined,
			undefined,
			{} as never,
		);
	return { tool: tool!, run, reports };
}

describe("the report_events tool", () => {
	test("reports every event with its action and trimmed note, then asks for the summary line", async () => {
		const { tool, run, reports } = reportTool();
		expect(tool.name).toBe("report_events");
		const answer = await run([
			{ event: 1, action: "told", note: " Prod is down \n" },
			{ event: "3f1c…", action: "skipped", note: "Newsletter" },
		]);
		expect((answer.content[0] as { text: string }).text).toBe(
			"Reported 2 events. End with a one-line summary of the batch.",
		);
		expect(reports).toEqual([
			[
				{ event: 1, action: "told", note: "Prod is down" },
				{ event: "3f1c…", action: "skipped", note: "Newsletter" },
			],
		]);
	});
});
