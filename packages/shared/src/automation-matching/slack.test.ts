import { describe, expect, it } from "bun:test";
import { type SlackMatchableEvent, slackTriggerMatches } from "./slack";

const message = (overrides: Partial<SlackMatchableEvent> = {}) =>
	({
		provider: "slack",
		eventType: "message",
		names: ["message_in_channel"],
		actorId: "U1",
		actorLogin: "U1",
		channelId: "C1",
		body: "yesterday: shipped the thing",
		reaction: null,
		isThreadReply: false,
		...overrides,
	}) as SlackMatchableEvent;

const trigger = (
	overrides: Partial<Parameters<typeof slackTriggerMatches>[0]> = {},
) => ({
	event: "message_in_channel",
	channels: { mode: "list" as const, ids: ["C1"] },
	emoji: { mode: "any" as const },
	actor: { mode: "any" as const },
	messageFilter: null,
	...overrides,
});

describe("slackTriggerMatches: thread replies", () => {
	it("fires on a top-level message", () => {
		expect(slackTriggerMatches(trigger(), message())).toEqual({
			matches: true,
		});
	});

	// A config saved before the option existed has no key at all.
	it("ignores a thread reply unless the trigger asks for them", () => {
		const reply = message({ isThreadReply: true });
		expect(slackTriggerMatches(trigger(), reply).matches).toBe(false);
		expect(
			slackTriggerMatches(trigger({ includeThreadReplies: false }), reply)
				.matches,
		).toBe(false);
	});

	it("fires on a thread reply when the trigger includes them", () => {
		expect(
			slackTriggerMatches(
				trigger({ includeThreadReplies: true }),
				message({ isThreadReply: true }),
			),
		).toEqual({ matches: true });
	});

	it("still applies the channel filter to a thread reply", () => {
		expect(
			slackTriggerMatches(
				trigger({ includeThreadReplies: true }),
				message({ isThreadReply: true, channelId: "C2" }),
			).matches,
		).toBe(false);
	});
});
