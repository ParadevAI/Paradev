import { describe, expect, test } from "bun:test";
import { parseDevTriggers, shortTrigger } from "./devTrigger";

const NOW = new Date("2026-12-01T09:00:00.000Z");
const slack = {
	kind: "slack",
	event: "message_in_channel",
	channels: ["C1"],
	messageFilter: "?",
};

describe("a Dev's triggers", () => {
	test("take short forms: a list of ids, plain filter text, a schedule from now", () => {
		const [message, schedule] = parseDevTriggers(
			[slack, { kind: "schedule", rrule: "FREQ=DAILY", timezone: "UTC" }],
			NOW,
		);
		expect(message?.config).toMatchObject({
			channels: { mode: "list", ids: ["C1"] },
			actor: { mode: "any" },
			messageFilter: { pattern: "?" },
			completionReaction: null,
		});
		expect(schedule?.config).toMatchObject({ dtstart: NOW.toISOString() });
	});

	test("read back in the form they were given, with their id", () => {
		const id = crypto.randomUUID();
		const [trigger] = parseDevTriggers([{ id, ...slack }], NOW);
		if (!trigger?.id) throw new Error("no trigger");
		expect(shortTrigger({ id: trigger.id, config: trigger.config })).toEqual({
			id,
			...slack,
		});
	});

	test("say which trigger is wrong, and what in it", () => {
		const said = (trigger: unknown) => {
			try {
				parseDevTriggers([trigger], NOW);
				return "accepted";
			} catch (error) {
				return (error as Error).message;
			}
		};
		expect(said({ ...slack, event: "message" })).toStartWith(
			"Trigger 1: event: ",
		);
		expect(said({ ...slack, channels: [] })).toContain("channels");
		expect(said({ ...slack, channels: "any" })).toContain("which channels");
		expect(said({ kind: "webhook" })).toContain("secret");
		expect(said("slack")).toContain("JSON object");
	});

	test("never pin a connected account", () => {
		const [trigger] = parseDevTriggers(
			[{ ...slack, connectionId: crypto.randomUUID() }],
			NOW,
		);
		expect(trigger).not.toHaveProperty("connectionId");
	});
});
