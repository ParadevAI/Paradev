import { expect, test } from "bun:test";
import { renderTriggers } from "./command";

const trigger = {
	id: "33333333-3333-4333-8333-333333333333",
	kind: "task_comments",
	title: "Task updates",
	instructions: "",
	paused: true,
	chat: { id: "11111111-1111-4111-8111-111111111111", title: "Launch" },
	dev: { id: "22222222-2222-4222-8222-222222222222", name: "Launch Dev" },
	eventsToday: 4,
	createdAt: "2026-12-18T10:00:00.000Z",
};

test("prints each trigger with its chat, Dev, state and events today, then how to get more", () => {
	const printed = renderTriggers({ items: [trigger], nextCursor: "next-1" });
	expect(printed).toContain("Task updates");
	expect(printed).toContain("Launch Dev");
	expect(printed).toContain("paused");
	expect(printed).toMatch(/TODAY/);
	expect(printed).toContain(trigger.id);
	expect(printed).toEndWith(
		"More triggers available: re-run with --cursor next-1",
	);
	expect(renderTriggers({ items: [trigger], nextCursor: null })).not.toContain(
		"--cursor",
	);
});
