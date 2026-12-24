import type { ChatState } from "@superset/chats-core";
import {
	type ApiTaskActivity,
	EMPTY_LIVE,
	fromBootstrap,
	newThreadId,
	type ThreadTalk,
	withThreadPage,
} from "@superset/chats-sync";
import {
	apiMessage,
	apiQuestion,
	apiTask,
	apiThread,
	bootstrap,
} from "@superset/chats-sync/test-fixtures";
import { fn } from "storybook/test";
import type { ChatsStore } from "../../../hooks/useChatsStore";

export const NOW = new Date("2026-10-10T12:00:00.000Z");

const minutesAgo = (minutes: number) =>
	new Date(NOW.getTime() - minutes * 60_000).toISOString();

const DEV = { authorId: null, authorDevId: "m-me" };
const running = [
	{ turnId: "turn-1", devId: "m-me", status: "running" as const },
];
const queued = [{ turnId: "turn-2", devId: "m-me", status: "queued" as const }];

interface Arrival {
	id: string;
	source: string;
	title: string;
	minutes: number;
	thread?: Partial<Parameters<typeof apiThread>[0]>;
	message?: Partial<Parameters<typeof apiMessage>[0]>;
}

/** An event in Juniper's chat, and the thread it opened. */
const arrival = ({ id, source, title, minutes, thread, message }: Arrival) => ({
	thread: apiThread({
		id,
		title,
		automationId: "auto-support",
		automationRunId: `run-${id}`,
		createdBy: null,
		lastActiveAt: minutesAgo(minutes),
		createdAt: minutesAgo(minutes),
		...thread,
	}),
	message: apiMessage({
		...DEV,
		id: `event-${id}`,
		text: title,
		automationRunId: `run-${id}`,
		event: {
			automationId: "auto-support",
			automationName: "Watch #support",
			source,
			title,
			url: `https://example.com/${id}`,
			at: minutesAgo(minutes),
		},
		at: minutesAgo(minutes),
		...message,
	}),
});

export const ASKS = "th-checkout";
export const RUNS = "th-export";
export const PERSONS = "th-changelog";
export const NEW = newThreadId();
export const TASK_ID = "t-login";
export const TASK_THREAD = "th-login";
export const GROUP_TRIGGERS = "th-flight";
export const GROUP_PERSONS = "th-dinner";

const ARRIVALS = [
	arrival({
		id: ASKS,
		source: "slack",
		title: "Checkout fails for EU cards",
		minutes: 11,
		thread: {
			questions: [{ id: "q-checkout", forUserId: "u1" }],
			unread: 2,
		},
	}),
	arrival({
		id: "th-timeout",
		source: "sentry",
		title: "Timeout in /api/search",
		minutes: 9,
		thread: { turns: running },
	}),
	arrival({
		id: RUNS,
		source: "slack",
		title: "The export never finishes",
		minutes: 9,
		thread: { turns: running },
	}),
	arrival({
		id: "th-review",
		source: "github",
		title: "PR #483: Update the onboarding copy",
		minutes: 6,
		thread: { turns: queued },
	}),
	arrival({
		id: "th-email",
		source: "slack",
		title: "How do I change the email on my account?",
		minutes: 13,
		message: {
			eventStatus: "did",
			eventNote: "Answered in Slack with the steps",
		},
	}),
	arrival({
		id: "th-thanks",
		source: "slack",
		title: "Thanks, that worked!",
		minutes: 12,
		message: { eventStatus: "skipped" },
	}),
];

const withMessages = (
	state: ChatState,
	threadId: string,
	messages: Partial<Parameters<typeof apiMessage>[0]>[],
	hasOlder = false,
): ChatState => {
	const thread = state.threads?.find(({ id }) => id === threadId);
	if (!thread) throw new Error(`The fixture has no thread ${threadId}`);
	return withThreadPage(state, thread, {
		messages: messages.map((message, index) =>
			apiMessage({ ...message, id: `${threadId}-${index}` }),
		),
		tasks: [],
		apps: [],
		hasOlder,
	});
};

const IN_GROUP = { groupId: "g-trip", devId: null };

const inTrip = (id: string, outcome?: "did" | "failed") => ({
	message: {
		groupId: "g-trip",
		authorDevId: "m-trip",
		threadId: id,
		...(outcome ? { eventStatus: outcome } : {}),
	},
});

/** What came in for the group's Dev: each event is only in its thread. */
const GROUP_ARRIVALS = [
	arrival({
		id: "th-gate",
		source: "slack",
		title: "The gate changed to B14",
		minutes: 9,
		thread: { ...IN_GROUP, devId: "m-trip" },
		...inTrip("th-gate", "did"),
	}),
	arrival({
		id: GROUP_TRIGGERS,
		source: "slack",
		title: "Your flight leaves 40 minutes later",
		minutes: 3,
		thread: {
			...IN_GROUP,
			devId: "m-trip",
			turns: [{ turnId: "turn-3", devId: "m-trip", status: "running" }],
		},
		...inTrip(GROUP_TRIGGERS),
	}),
	arrival({
		id: "th-hotel",
		source: "slack",
		title: "The hotel asks for your arrival time",
		minutes: 2,
		thread: {
			...IN_GROUP,
			devId: "m-trip",
			turns: [{ turnId: "turn-4", devId: "m-trip", status: "queued" }],
		},
		...inTrip("th-hotel"),
	}),
];

/** Juniper's chat and the group Trip, with threads: none of their messages are loaded. */
export const LISTED = fromBootstrap(
	bootstrap({
		messages: [
			...ARRIVALS.map(({ message }) => message),
			apiMessage({
				groupId: "g-trip",
				id: "trip-hello",
				authorId: "u2",
				text: "I put the open points here as threads.",
				at: minutesAgo(40),
			}),
		],
		threadEvents: GROUP_ARRIVALS.map(({ message }) => message),
		tasks: [
			apiTask({
				id: TASK_ID,
				title: "Fix the login redirect",
				description:
					"After sign-in, people land on the home page and not on the page they came from.",
				status: "in_progress",
				assigneeId: null,
				assigneeDevId: "m-me",
				due: "2026-10-11",
				createdAt: "2026-10-10T08:53:00.000Z",
			}),
		],
		threads: [
			...ARRIVALS.map(({ thread }) => thread),
			apiThread({
				id: PERSONS,
				title: "Draft the changelog",
				lastActiveAt: minutesAgo(80),
				createdAt: minutesAgo(80),
			}),
			apiThread({
				id: TASK_THREAD,
				title: null,
				taskId: TASK_ID,
				devId: null,
				lastActiveAt: minutesAgo(25),
				createdAt: "2026-10-10T11:33:00.000Z",
			}),
			...GROUP_ARRIVALS.map(({ thread }) => thread),
			apiThread({
				...IN_GROUP,
				id: GROUP_PERSONS,
				title: "Where do we eat on Friday?",
				createdBy: "u2",
				lastActiveAt: minutesAgo(20),
				createdAt: minutesAgo(30),
			}),
		],
	}),
);

export const LOADED = [
	(state: ChatState) =>
		withMessages(state, ASKS, [
			{
				...DEV,
				text: "Priya says a customer in Germany can't pay with Visa. It's real: every EU card has failed since the 2.3.4 release, and 14 orders were lost.\n\nThe cause is in `price.ts`: it drops the currency for EU carts.",
				at: minutesAgo(11),
			},
			{
				...DEV,
				text: "File this as urgent and tell the web team?",
				question: apiQuestion({
					id: "q-checkout",
					title: "File this as urgent and tell the web team?",
					options: [
						{ label: "File as urgent" },
						{ label: "File as normal" },
						{ label: "Skip it" },
					],
				}),
				at: minutesAgo(10),
			},
		]),
	(state: ChatState) =>
		withMessages(state, PERSONS, [
			{ text: "Draft the changelog for 2.4.", at: minutesAgo(80) },
			{
				...DEV,
				text: "Here's a first draft:\n\n- Filter search results by date\n- Keyboard shortcuts for tabs\n- A new layout for settings",
				at: minutesAgo(79),
			},
		]),
	(state: ChatState) =>
		withMessages(
			state,
			GROUP_PERSONS,
			[
				{
					authorId: "u2",
					text: "Where do we eat on Friday? We are six.",
					at: minutesAgo(30),
				},
				{
					text: "Near the hotel, please. <@dev:m-trip> any table for six?",
					at: minutesAgo(26),
				},
				{
					authorId: null,
					authorDevId: "m-trip",
					text: "Osteria Rosa has a table for six at 19:30. It is a four minute walk from the hotel.",
					at: minutesAgo(25),
				},
				{ authorId: "u2", text: "Perfect, take it.", at: minutesAgo(20) },
			].map((message) => ({ groupId: "g-trip", ...message })),
		),
	(state: ChatState) =>
		withMessages(state, TASK_THREAD, [
			{
				...DEV,
				text: "Found it: the sign-in page drops `returnTo` when the session is refreshed. Writing the fix.",
				at: "2026-10-10T11:34:00.000Z",
			},
			{
				text: "Does this change the mobile app?",
				at: "2026-10-10T11:36:00.000Z",
			},
			{
				...DEV,
				text: "No. Mobile opens its own sign-in page and never reads the return URL.",
				at: "2026-10-10T11:36:30.000Z",
			},
		]),
].reduce((state, load) => load(state), LISTED);

export const TASK_ACTIVITY: ApiTaskActivity[] = [
	{
		id: "a1",
		taskId: TASK_ID,
		kind: "created",
		text: "",
		actor: { kind: "user", id: "u1" },
		at: "2026-10-10T08:53:00.000Z",
	},
	{
		id: "a2",
		taskId: TASK_ID,
		kind: "started",
		text: "",
		actor: { kind: "dev", id: "m-me" },
		at: "2026-10-10T11:33:00.000Z",
	},
	{
		id: "a3",
		taskId: TASK_ID,
		kind: "comment",
		text: "Keep the return URL when SSO is on too.",
		actor: { kind: "user", id: "u1" },
		at: "2026-10-10T11:35:00.000Z",
	},
];

export const talk = {
	dispatch: fn(),
	files: { send: fn(), retry: fn(), discard: fn() },
	typing: {
		watch: { subscribe: () => () => {}, typists: () => NOBODY },
		reporter: { changed: fn(), stopped: fn() },
	},
	loadOlder: fn(async () => {}),
};
const NOBODY: readonly string[] = [];

export const threadSync = {
	open: fn(async (_threadId: string) => {}),
	openOfTask: fn(async () => TASK_THREAD),
};

export const taskActions = {
	update: fn(async () => true),
	start: fn(async () => true),
	remove: fn(async () => true),
	comment: fn(async (): Promise<unknown> => null),
	activity: fn(async () => TASK_ACTIVITY),
};

export const chats = {
	threadSync,
	taskActions,
	threadTalks: { of: () => talk as unknown as ThreadTalk },
	live: { subscribe: () => () => {} },
	turns: EMPTY_LIVE,
} as unknown as Pick<
	ChatsStore,
	"threadSync" | "threadTalks" | "taskActions" | "live" | "turns"
>;

export const chatOf = (id: string) => {
	const chat = LISTED.chats.find((candidate) => candidate.id === id);
	if (!chat) throw new Error(`The fixture has no chat ${id}`);
	return chat;
};
