import { expect, test } from "bun:test";
import { appsText, eventsText, triggersText } from "./triggerText.ts";

test("apps lists the accounts, each event's fields and which are needed", () => {
	const text = appsText({
		apps: [
			{
				app: "slack",
				name: "Slack",
				accounts: [{ id: "c0ffee00-1111", label: "Acme" }],
				events: [
					{
						events: ["message_in_channel"],
						config: ["channels", "actor"],
						needs: ["channels"],
					},
				],
			},
			{
				app: "schedule",
				name: "Schedule",
				accounts: null,
				events: [
					{
						events: [],
						config: ["rrule", "timezone"],
						needs: ["rrule", "timezone"],
					},
				],
			},
		],
		notConnected: ["Linear"],
	});
	expect(text).toStartWith(
		"slack (Slack: Acme, c0ffee00)\n  message_in_channel: channels*, actor\nschedule\n  rrule*, timezone*\n",
	);
	expect(text).toContain("Not connected: Linear.");
});

test("a trigger says when it is paused, has more sources, or sends to another chat", () => {
	expect(
		triggersText({
			triggers: [
				{
					id: "3f2a81c0-0000",
					title: "Watch releases",
					instructions: "Tell us.",
					source: "GitHub",
					event: "release.published",
					config: {},
					more: 2,
					today: 0,
					paused: true,
					here: false,
					madeBy: "Sam",
				},
			],
			total: 30,
			nextOffset: 25,
			taskUpdatesToday: 0,
		}),
	).toBe(
		[
			"3f2a81c0  Watch releases (GitHub +2 more, paused, made by Sam, in another chat)",
			"  release.published",
			"  Tell us.",
			"tasks  Task updates (comments on your tasks, built in, 0 today)",
			"More: offset 25",
		].join("\n"),
	);
});

test("no events is said in words", () => {
	expect(eventsText({ events: [], nextOffset: null })).toBe("Nothing came in.");
});
