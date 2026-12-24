import { expect, test } from "bun:test";
import {
	canDeleteMessage,
	canEditMessage,
} from "../message-actions/message-actions.ts";
import type { TaskActivity } from "../model/model.ts";
import { taskTimeline } from "./task-timeline.ts";

const NOW = new Date("2026-10-10T12:00:00.000Z");
const state = {
	meId: "me",
	members: { me: { id: "me", name: "Ana" } },
	devs: {},
	chats: [
		{
			id: "c1",
			title: "sol",
			kind: "direct" as const,
			memberIds: ["me"],
			ownerIds: ["me"],
			devIds: [],
		},
	],
	messages: [],
	tasks: [],
	apps: [],
};
const entry = (
	id: string,
	kind: TaskActivity["kind"],
	at: string,
	text = "",
): TaskActivity => ({
	id,
	taskId: "t1",
	kind,
	text,
	actor: { kind: "user", id: "me" },
	at,
});

const QUESTION = {
	id: "m1",
	chatId: "c1",
	authorId: "me",
	text: "On it?",
	at: "2026-10-10T10:00:00.000Z",
};

test("what happened to a task and what was said about it are one list by time", () => {
	const list = taskTimeline(
		state,
		"c1",
		[
			entry("a1", "created", "2026-10-10T09:00:00.000Z"),
			entry("a2", "comment", "2026-10-10T11:00:00.000Z", "Keep the URL"),
		],
		{ messages: [QUESTION], hasOlder: false },
		NOW,
	);
	expect(list.map(({ text, authorId }) => [text, authorId])).toEqual([
		["You created the task", null],
		["On it?", "me"],
		["Keep the URL", "me"],
	]);
});

test("an old comment cannot be edited or deleted as a message", () => {
	const [comment] = taskTimeline(
		state,
		"c1",
		[entry("a1", "comment", "2026-10-10T09:00:00.000Z", "Keep the URL")],
		{ messages: [], hasOlder: false },
		NOW,
	);
	if (!comment) throw new Error("The comment is not in the list");
	expect(canEditMessage(state, comment)).toBe(false);
	expect(canDeleteMessage(state, comment)).toBe(false);
});

test("activity from before the loaded messages waits for the older ones", () => {
	const activity = [
		entry("a1", "created", "2026-10-10T09:00:00.000Z"),
		entry("a2", "done", "2026-10-10T11:00:00.000Z"),
	];
	const ids = (hasOlder: boolean) =>
		taskTimeline(
			state,
			"c1",
			activity,
			{ messages: [QUESTION], hasOlder },
			NOW,
		).map(({ id }) => id);
	expect(ids(true)).toEqual(["m1", "activity-a2"]);
	expect(ids(false)).toEqual(["activity-a1", "m1", "activity-a2"]);
});

test("a Dev's last message that is also the task's note shows once", () => {
	const list = taskTimeline(
		state,
		"c1",
		[
			entry("m1", "progress", "2026-10-10T10:00:01.000Z", "On it?"),
			entry("a2", "done", "2026-10-10T11:00:00.000Z"),
		],
		{ messages: [QUESTION], hasOlder: false },
		NOW,
	);
	expect(list.map(({ id }) => id)).toEqual(["m1", "activity-a2"]);
});
