import { describe, expect, test } from "bun:test";
import { describeTrigger } from "./describeTrigger";

const slack = (ids: string[], messageFilter: unknown = null) => ({
	kind: "slack",
	config: {
		event: "message_in_channel",
		channels: { mode: "list", ids },
		actor: { mode: "any" },
		messageFilter,
	},
});
const CHANNELS = {
	C1: "#support",
	C2: "#sales",
	C3: "#bugs",
	C4: "#general",
};

describe("describeTrigger", () => {
	test("names the Slack channels a message must be in, and the words it must hold", () => {
		expect(describeTrigger(slack(["C1"]), CHANNELS)).toBe(
			"New message in #support",
		);
		expect(
			describeTrigger(slack(["C1"], { pattern: "refund" }), CHANNELS),
		).toBe("New message with “refund” in #support");
	});

	test("counts the names past the second", () => {
		expect(describeTrigger(slack(["C1", "C2", "C3", "C4"]), CHANNELS)).toBe(
			"New message in #support, #sales, and +2",
		);
	});

	test("says only the event when no name is known", () => {
		expect(describeTrigger(slack(["C9"]), CHANNELS)).toBe("Message in channel");
	});

	test("says another provider's event, then what it watches", () => {
		expect(
			describeTrigger(
				{
					kind: "linear",
					config: {
						event: "issue.created",
						teams: { mode: "list", ids: ["t1"] },
					},
				},
				{ t1: "Mobile" },
			),
		).toBe("Issue Created · Mobile");
	});

	test("says when a schedule runs", () => {
		expect(
			describeTrigger(
				{
					kind: "schedule",
					config: { rrule: "FREQ=DAILY;BYHOUR=9;BYMINUTE=0" },
				},
				{},
			),
		).toContain("9:00");
	});

	test("a kind this build does not know is shown by its name", () => {
		expect(describeTrigger({ kind: "pagerduty", config: {} }, {})).toBe(
			"pagerduty",
		);
	});
});
