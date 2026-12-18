import { expect, test } from "bun:test";
import { renderTriggerEvents } from "./command";

const handled = {
	id: "44444444-4444-4444-8444-444444444444",
	triggerId: "33333333-3333-4333-8333-333333333333",
	title: "New comment on Fix login",
	subtitle: "Can you take this?",
	status: "handled" as const,
	action: "acted" as const,
	task: {
		id: "55555555-5555-4555-8555-555555555555",
		slug: "ENG-12",
		title: "Fix login",
	},
	by: { id: "66666666-6666-4666-8666-666666666666", name: "Ada" },
	receivedAt: "2026-12-18T10:04:05.000Z",
	batchId: "77777777-7777-4777-8777-777777777777",
	batchOutcome: "Fixed and replied",
};

test("prints each event with when it came, its status, task, author and batch outcome", () => {
	const pending = {
		...handled,
		id: "88888888-8888-4888-8888-888888888888",
		status: "pending" as const,
		action: null,
		task: null,
		by: null,
		batchId: null,
		batchOutcome: null,
	};
	const printed = renderTriggerEvents({
		items: [pending, handled],
		nextCursor: "next-2",
	});
	expect(printed).toContain("2026-12-18 10:04");
	expect(printed).toContain("ENG-12");
	expect(printed).toContain("Ada");
	expect(printed).toContain("Fixed and replied");
	expect(printed).toEndWith(
		"More events available: re-run with --cursor next-2",
	);
});
