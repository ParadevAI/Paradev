import type { AutomationChange, Message, Task } from "@superset/chats-core";
import { fromBootstrap } from "@superset/chats-sync";
import {
	apiMessage,
	apiTask,
	bootstrap,
} from "@superset/chats-sync/test-fixtures";

export const NOW = new Date("2026-10-10T12:00:00.000Z");

export const PAGE_URL = "https://app.paradev.com/page/lisbon-plan-ab12cd";
export const PAGE_SLUG = "lisbon-plan-ab12cd";

export const AUTOMATION_CHANGE: AutomationChange = {
	automationId: "auto-support",
	name: "Watch #support",
	action: "created",
	triggers: [
		{
			kind: "slack",
			config: {
				event: "message_in_channel",
				channels: { mode: "list", ids: ["C0123"] },
			},
		},
	],
	labels: { C0123: "#support" },
};

export const STATE = fromBootstrap(
	bootstrap({
		messages: [
			apiMessage({
				id: "ask",
				groupId: "g-trip",
				authorId: "u2",
				text: "Can you book the flights to Lisbon by Friday?",
				at: "2026-10-10T09:00:00.000Z",
			}),
			apiMessage({
				id: "task-card",
				groupId: "g-trip",
				authorId: null,
				authorDevId: "m-trip",
				text: "Added a task: Book the flights to Lisbon",
				taskId: "t-flights",
				at: "2026-10-10T09:01:00.000Z",
			}),
			apiMessage({
				id: "page-only",
				groupId: "g-trip",
				authorId: null,
				authorDevId: "m-trip",
				text: PAGE_URL,
				at: "2026-10-10T09:02:00.000Z",
			}),
			apiMessage({
				id: "page-in-text",
				groupId: "g-trip",
				authorId: null,
				authorDevId: "m-trip",
				text: `I put the options side by side in [the Lisbon plan](${PAGE_URL}).`,
				at: "2026-10-10T09:03:00.000Z",
			}),
			apiMessage({
				id: "automation-card",
				groupId: "g-trip",
				authorId: null,
				authorDevId: "m-trip",
				text: "Created the automation “Watch #support”",
				automationChange: AUTOMATION_CHANGE,
				at: "2026-10-10T09:04:00.000Z",
			}),
		],
		tasks: [
			apiTask({
				id: "t-flights",
				groupId: "g-trip",
				title: "Book the flights to Lisbon",
				assigneeId: null,
				assigneeDevId: "m-trip",
				due: "2026-10-16",
			}),
			apiTask({
				id: "t-hotel",
				groupId: "g-trip",
				title: "Ask the hotel about a late check-in",
				assigneeId: null,
				assigneeDevId: "m-trip",
				status: "in_progress",
				due: "2026-10-09",
			}),
			apiTask({
				id: "t-packing",
				groupId: "g-trip",
				title: "Share the packing list",
				assigneeId: "u2",
				status: "done",
				due: "2026-10-08",
			}),
		],
	}),
);

export const task = (id: string): Task => {
	const found = STATE.tasks.find((candidate) => candidate.id === id);
	if (!found) throw new Error(`The fixture has no task ${id}`);
	return found;
};

export const message = (id: string): Message => {
	const found = STATE.messages.find((candidate) => candidate.id === id);
	if (!found) throw new Error(`The fixture has no message ${id}`);
	return found;
};

export const READABLE_PAGE = {
	status: "readable",
	preview: {
		id: "page-1",
		slug: PAGE_SLUG,
		title: "Lisbon trip: flights and hotels",
		description: "Three flight options and two hotels, with prices",
		url: PAGE_URL,
		updatedAt: new Date("2026-10-10T09:02:00.000Z"),
		thumbnailUrl: null,
		createdBy: null,
	},
};
