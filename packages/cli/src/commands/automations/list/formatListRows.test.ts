import { describe, expect, it } from "bun:test";
import {
	formatListRows,
	splitIncludes,
	summarizeTriggers,
	truncatePrompt,
} from "./formatListRows";

const row = {
	id: "a1",
	name: "Triage",
	group: null,
	agent: "claude",
	scheduleText: null,
	rrule: null,
	triggerCount: 2,
	enabled: true,
	nextRunAt: null,
	timezone: null,
};

describe("automations list display", () => {
	it("keeps the default table without prompt or trigger columns", () => {
		const out = formatListRows([row]);
		expect(out).not.toContain("PROMPT");
		expect(out).not.toContain("TRIGGERS");
	});

	it("adds a trigger summary and a truncated prompt when rows carry them", () => {
		const out = formatListRows([
			{
				...row,
				prompt: "Read every new issue\nand label it.",
				triggers: [
					{
						kind: "github",
						config: { kind: "github", event: "issues.opened" },
					},
					{ kind: "webhook", config: { kind: "webhook" } },
				],
			},
		]);
		expect(out).toContain("TRIGGERS");
		expect(out).toContain("github:issues.opened, webhook");
		expect(out).toContain("Read every new issue and label it.");
	});

	it("cuts a long prompt to one short line", () => {
		const prompt = truncatePrompt("x".repeat(200));
		expect(prompt.length).toBe(48);
		expect(prompt.endsWith("…")).toBe(true);
		expect(truncatePrompt("  ")).toBe("—");
	});

	it("shows a dash for an automation with no triggers", () => {
		expect(summarizeTriggers([])).toBe("—");
	});

	it("accepts comma-separated and repeated --include values", () => {
		expect(splitIncludes(["prompt, triggers"])).toEqual(["prompt", "triggers"]);
		expect(splitIncludes(["prompt", "triggers"])).toEqual([
			"prompt",
			"triggers",
		]);
		expect(splitIncludes(undefined)).toEqual([]);
	});
});
