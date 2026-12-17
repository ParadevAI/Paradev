import { expect, test } from "bun:test";
import { eventsPrompt, PAYLOAD_MAX } from "./trigger-turns";

test("an events turn's input has the header, the guide, the instructions, and each event with its payload cut", () => {
	const at = new Date(Date.UTC(2026, 11, 17, 9, 30));
	const text = eventsPrompt({
		trigger: { title: "Task updates", instructions: "Reply on the task." },
		events: [
			{
				id: "e-1",
				title: 'Ana commented on "Ship it"',
				receivedAt: at,
				payload: { kind: "comment", comment: { text: "x".repeat(5_000) } },
			},
		],
		more: true,
		chat: 'the group "Launch"',
		now: at,
	});
	expect(text).toStartWith(
		'## Events\nTrigger: Task updates\nChat: the group "Launch"\nTime: 2026-12-17 09:30 UTC\nEvents: 1 (more are waiting: they come in your next turn)\n\n',
	);
	expect(text).toContain("report_events");
	expect(text).toContain(
		"## Instructions for these events\n\nReply on the task.",
	);
	const event = text.slice(text.indexOf("### 1."));
	const [title, received, id, payload] = event.split("\n");
	expect([title, received, id]).toEqual([
		'### 1. Ana commented on "Ship it"',
		"Received: 2026-12-17 09:30 UTC",
		"Id: e-1",
	]);
	expect(payload).toHaveLength(PAYLOAD_MAX);
	expect(payload).toEndWith("…");
});
