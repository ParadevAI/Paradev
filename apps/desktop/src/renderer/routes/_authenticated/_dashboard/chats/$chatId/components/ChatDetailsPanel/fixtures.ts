import type { Chat } from "@superset/chats-core";
import { fromBootstrap } from "@superset/chats-sync";
import {
	apiDev,
	apiTask,
	bootstrap,
	PRIYA,
} from "@superset/chats-sync/test-fixtures";
import type { TriggerEvent } from "./components/TriggerActivity/hooks/useTriggerEvents";
import type { ChatTriggers } from "./types";

export const NOW = new Date("2026-10-10T12:00:00.000Z");

export const STATE = fromBootstrap(
	bootstrap({
		devs: [
			apiDev({
				descriptionText: "",
				paradevAccess: true,
				plugins: ["linear", "github", "gmail"],
			}),
			apiDev({
				id: "m-trip",
				kind: "group",
				name: "Trip",
				color: "#2F6F6A",
				ownerUserId: null,
				groupId: "g-trip",
				description: "The Dev of Trip",
				descriptionText: "The Dev of Trip",
			}),
			apiDev({
				id: "m-scout",
				kind: "added",
				name: "Scout",
				color: "#7C5CFF",
				ownerUserId: null,
				groupId: "g-trip",
				description: "Finds places to eat and stay",
			}),
		],
		groupDevs: [
			{ groupId: "g-me", devId: "m-me", addedBy: "u1" },
			{ groupId: "g-trip", devId: "m-trip", addedBy: "u1" },
			{ groupId: "g-trip", devId: "m-scout", addedBy: "u1" },
			{ groupId: "g-trip", devId: "m-me", addedBy: "u1" },
		],
		messages: [],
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
				id: "t-dinner",
				groupId: "g-trip",
				title: "Find a dinner place for Saturday",
				assigneeId: null,
				assigneeDevId: "m-scout",
				due: "2026-10-17",
			}),
			apiTask({
				id: "t-packing",
				groupId: "g-trip",
				title: "Share the packing list",
				assigneeId: PRIYA.id,
				status: "done",
				due: null,
			}),
		],
	}),
);

const chat = (id: string): Chat => {
	const found = STATE.chats.find((candidate) => candidate.id === id);
	if (!found) throw new Error(`The fixture has no chat ${id}`);
	return found;
};

export const GROUP = chat("g-trip");
export const DIRECT = chat("g-me");

export const MEMORY = {
	available: true,
	instructions:
		"Plan the trip with the group. Keep costs in one list and ask before booking anything over €200.",
	rules: "Flights from Berlin only. Priya does not eat meat.",
};

export const INSTALLED_PLUGINS = [
	["github", "GitHub", "harshith"],
	["linear", "Linear", "harshith@paradev.com"],
	["gmail", "Gmail", "harshith@paradev.com"],
	["notion", "Notion", "harshith@paradev.com"],
].map(([name, displayName, account]) => ({
	name,
	displayName,
	accounts: [account],
	connector: name,
	connections: [{ id: `connection-${name}` }],
	installed: true,
	enabled: true,
}));

export const GROUP_PLUGINS = [
	{
		devId: "m-trip",
		app: "notion",
		userId: "u2",
		userName: "Priya",
		state: "ready" as const,
	},
];

export const MEMBERS = [
	{ user: { id: "u1", name: "harshith", image: null } },
	{ user: { id: "u2", name: "Priya", image: null } },
	{ user: { id: "u3", name: "Mateo Alvarez", image: null } },
];

const slackMessages = (
	channelId: string,
	account: string,
): ChatTriggers["triggers"][number]["source"] => ({
	kind: "slack",
	config: {
		event: "message_in_channel",
		channels: { mode: "list", ids: [channelId] },
	},
	account,
});

/** Newest first, as the API lists them. The viewer owns the Dev of the first two. */
export const TRIGGERS: ChatTriggers = {
	triggers: [
		{
			id: "auto-support",
			title: "Watch #support",
			devId: "m-me",
			enabled: true,
			source: slackMessages("C0123", "Acme"),
			more: 0,
			labels: { C0123: "#support" },
			today: 12,
			canChange: true,
		},
		{
			id: "auto-morning",
			title: "Morning summary of open pull requests",
			devId: "m-me",
			enabled: false,
			source: {
				kind: "schedule",
				config: { rrule: "FREQ=DAILY;BYHOUR=9;BYMINUTE=0" },
				account: null,
			},
			more: 0,
			labels: {},
			today: 0,
			canChange: true,
		},
		{
			id: "auto-deals",
			title: "Tell the group about new flight deals",
			devId: "m-trip",
			enabled: true,
			source: slackMessages("C0456", "Trip deals"),
			more: 2,
			labels: { C0456: "#flight-deals" },
			today: 1,
			canChange: false,
		},
	],
	taskUpdates: [
		{ devId: "m-me", today: 2 },
		{ devId: "m-trip", today: 1 },
		{ devId: "m-scout", today: 0 },
	],
};

const supportEvent = (
	event: Pick<TriggerEvent, "id" | "title" | "outcome"> & Partial<TriggerEvent>,
): TriggerEvent => ({
	at: new Date("2026-10-10T10:00:00.000Z"),
	devId: "m-me",
	from: "Priya",
	note: null,
	link: null,
	messageId: `message-${event.id}`,
	threadId: null,
	taskId: null,
	...event,
});

export const SUPPORT_EVENTS: TriggerEvent[] = [
	supportEvent({
		id: "e-working",
		title: "The invoice page is empty",
		outcome: "working",
		at: new Date("2026-10-10T11:58:00.000Z"),
	}),
	supportEvent({
		id: "e-told",
		title: "A customer asks for a refund of €900",
		outcome: "told",
		note: "This is over the €500 limit, so someone needs to approve it.",
		at: new Date("2026-10-10T11:20:00.000Z"),
	}),
	supportEvent({
		id: "e-did",
		title: "How do I change the email of my account?",
		outcome: "did",
		note: "Answered in the thread with the steps.",
		link: "https://acme.slack.com/archives/C0123/p1760090400",
	}),
	supportEvent({
		id: "e-skipped",
		title: "Thanks, that worked!",
		outcome: "skipped",
		from: null,
		at: new Date("2026-10-09T15:00:00.000Z"),
	}),
	supportEvent({
		id: "e-failed",
		title: "The export never ends",
		outcome: "failed",
		note: "The Dev ran out of time.",
		messageId: null,
		threadId: null,
		at: new Date("2026-10-01T15:00:00.000Z"),
	}),
];

export const TASK_EVENTS: TriggerEvent[] = [
	supportEvent({
		id: "e-hotel",
		title: "Ask the hotel about a late check-in",
		outcome: "did",
		devId: "m-trip",
		note: "Moved the check-in to 23:00.",
		link: "https://app.paradev.test/tasks/TRIP-2",
		messageId: null,
		threadId: null,
		taskId: "t-hotel",
	}),
];

/** The parts of a Dev's own list that the trigger page reads. */
export const OWN_TRIGGERS = [
	{
		id: "auto-support",
		prompt:
			"Read each new message in #support. File real bugs in Linear. Ask Harshith first when something is urgent.",
	},
];
