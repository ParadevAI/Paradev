import { expect, test } from "bun:test";
import { parseDevTrigger, shortConfig } from "./devTrigger";

const NOW = new Date("2026-12-01T09:00:00.000Z");
const slack = {
	kind: "slack",
	event: "message_in_channel",
	channels: ["C1", "C2"],
	messageFilter: "?",
};

test("takes short forms: a list of ids, plain filter text, a schedule from now", () => {
	expect(parseDevTrigger(slack, NOW)).toMatchObject({
		channels: { mode: "list", ids: ["C1", "C2"] },
		actor: { mode: "any" },
		messageFilter: { pattern: "?" },
		completionReaction: null,
	});
	expect(
		parseDevTrigger(
			{ kind: "schedule", rrule: "FREQ=DAILY", timezone: "UTC" },
			NOW,
		),
	).toMatchObject({ dtstart: NOW.toISOString() });
});

test("reads back as it was given, with names for ids", () => {
	expect(shortConfig(parseDevTrigger(slack, NOW), { C1: "#support" })).toEqual({
		channels: "#support,C2",
		messageFilter: "?",
	});
});

test("says what is wrong", () => {
	const said = (config: Record<string, unknown>) => {
		try {
			parseDevTrigger(config, NOW);
			return "accepted";
		} catch (error) {
			return (error as Error).message;
		}
	};
	expect(said({ ...slack, event: "message" })).toStartWith("event: ");
	expect(said({ ...slack, channels: "any" })).toContain("name the channels");
	expect(said({ kind: "webhook" })).toContain("secret");
});
