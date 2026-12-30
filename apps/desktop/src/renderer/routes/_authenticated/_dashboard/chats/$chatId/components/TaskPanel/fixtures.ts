import type { TaskActivity } from "@superset/chats-core";
import { fromBootstrap } from "@superset/chats-sync";
import { apiTask, bootstrap } from "@superset/chats-sync/test-fixtures";

export const NOW = new Date("2026-10-10T12:00:00.000Z");

export const TASK_ID = "t1";

export const STATE = fromBootstrap(
	bootstrap({
		tasks: [
			apiTask({
				id: TASK_ID,
				groupId: "g-trip",
				title: "Book the flights to Lisbon",
				description: "Two adults, leaving Friday evening, back on Tuesday.",
				assigneeId: null,
				assigneeDevId: "m-trip",
				due: "2026-10-16",
				scheduledAt: "2026-10-16T17:30:00.000Z",
			}),
		],
	}),
);

export const ACTIVITY: TaskActivity[] = [
	{
		id: "a1",
		taskId: TASK_ID,
		kind: "created",
		text: "",
		actor: { kind: "user", id: "u1" },
		at: "2026-10-10T09:00:00.000Z",
	},
	{
		id: "a2",
		taskId: TASK_ID,
		kind: "comment",
		text: "Window seats if there are any left.",
		actor: { kind: "user", id: "u2" },
		at: "2026-10-10T10:30:00.000Z",
	},
];

export const LABELS = [
	{ id: "l-bookings", name: "bookings", color: "#4F8DF7" },
	{ id: "l-travel", name: "travel", color: "#2F9E6E" },
	{ id: "l-urgent", name: "urgent", color: "#E5484D" },
];
