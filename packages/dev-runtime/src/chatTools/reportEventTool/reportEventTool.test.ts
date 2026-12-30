import { describe, expect, test } from "bun:test";
import type {
	ExtensionAPI,
	ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import { type EventReport, reportEventExtension } from "./reportEventTool.ts";

function reportTool() {
	const reports: EventReport[] = [];
	let tool: ToolDefinition | undefined;
	reportEventExtension(async (report) => {
		reports.push(report);
	})({
		registerTool: (t: ToolDefinition) => void (tool = t),
	} as unknown as ExtensionAPI);
	const run = (status: string, note: string, event?: string) =>
		tool!.execute(
			"call-1",
			{ status, note, event } as never,
			undefined,
			undefined,
			{} as never,
		);
	return { tool: tool!, run, reports };
}

describe("the report_event tool", () => {
	test("reports the status and the trimmed note", async () => {
		const { tool, run, reports } = reportTool();
		expect(tool.name).toBe("report_event");
		await run("did", "  Commented on the PR \n");
		expect(reports).toEqual([{ status: "did", note: "Commented on the PR" }]);
	});

	test("names the event it reports on", async () => {
		const { run, reports } = reportTool();
		await run("skipped", "A typo fix", " #1a2b3c4d ");
		expect(reports).toEqual([
			{ status: "skipped", note: "A typo fix", event: "#1a2b3c4d" },
		]);
	});

	test("refuses an unknown status, an empty note and one over 200 characters", async () => {
		const { run, reports } = reportTool();
		await expect(run("done", "Fixed it")).rejects.toThrow(
			"told, did or skipped",
		);
		await expect(run("skipped", "  ")).rejects.toThrow("empty");
		await expect(run("told", "x".repeat(201))).rejects.toThrow("200");
		expect(reports).toEqual([]);
	});
});
