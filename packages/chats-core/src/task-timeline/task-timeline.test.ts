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
	members: { me: { id: "me", name: "Harshith" } },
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

test("what happened to a task and what was said about it are one list by time", () => {
	const list = taskTimeline(
		state,
		"c1",
		[
			entry("a1", "created", "2026-10-10T09:00:00.000Z"),
			entry("a2", "comment", "2026-10-10T11:00:00.000Z", "Keep the URL"),
		],
		[
			{
				id: "m1",
				chatId: "c1",
				authorId: "me",
				text: "On it?",
				at: "2026-10-10T10:00:00.000Z",
			},
		],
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
		[],
		NOW,
	);
	if (!comment) throw new Error("The comment is not in the list");
	expect(canEditMessage(state, comment)).toBe(false);
	expect(canDeleteMessage(state, comment)).toBe(false);
});
