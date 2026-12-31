import { describe, expect, it } from "bun:test";
import type { TurnGroup } from "@superset/chat/core";
import { filesChangedFrom, timelineBefore } from "./messageEdit";

function userItem(id: string, text: string, startedAtMs: number) {
	return {
		kind: "item" as const,
		item: {
			id,
			kind: "user_message" as const,
			startedAtMs,
			content: [{ type: "text" as const, text }],
		},
	};
}

function agentItem(id: string) {
	return {
		kind: "item" as const,
		item: { id, kind: "agent_message" as const, startedAtMs: 0 },
	};
}

function editCall(id: string, ...paths: string[]) {
	return {
		id,
		kind: "tool_call" as const,
		startedAtMs: 0,
		content: paths.map((path) => ({
			type: "diff" as const,
			path,
			newText: "x",
		})),
	};
}

const groups = [
	{
		turnId: "t1",
		turn: null,
		entries: [userItem("u1", "first", 1), agentItem("a1")],
	},
	{
		turnId: "t2",
		turn: null,
		entries: [
			userItem("u2", "second", 2),
			agentItem("a2"),
			userItem("u3", "steer", 3),
		],
	},
] as unknown as TurnGroup[];

describe("messageEdit", () => {
	it("keeps only what came before the chosen message", () => {
		expect(timelineBefore(groups, "u1")).toEqual([]);
		expect(timelineBefore(groups, "u2")).toEqual([groups[0]] as TurnGroup[]);
		const beforeSteer = timelineBefore(groups, "u3");
		expect(beforeSteer).toHaveLength(2);
		expect(
			beforeSteer[1]?.entries.map(
				(entry) => entry.kind === "item" && entry.item.id,
			),
		).toEqual(["u2", "a2"]);
	});

	it("counts the files changed from the chosen message on, once each", () => {
		const edited = [
			{
				turnId: "t1",
				turn: null,
				entries: [
					userItem("u1", "first", 1),
					{ kind: "item", item: editCall("c1", "a.ts") },
				],
			},
			{
				turnId: "t2",
				turn: null,
				entries: [
					userItem("u2", "second", 2),
					{ kind: "item", item: editCall("c2", "b.ts") },
					{
						kind: "tool_run",
						items: [editCall("c3", "b.ts", "c.ts"), editCall("c4")],
					},
				],
			},
		] as unknown as TurnGroup[];
		const calls = [
			editCall("c1", "a.ts"),
			editCall("c2", "b.ts"),
			editCall("c3", "b.ts", "c.ts"),
			editCall("c4"),
			{ ...editCall("child", "d.ts"), parentItemId: "c4" },
		];
		const items = new Map(
			calls.map((item) => [item.id, { item }]),
		) as unknown as Parameters<typeof filesChangedFrom>[2];
		expect(filesChangedFrom(edited, "u1", items)).toBe(4);
		expect(filesChangedFrom(edited, "u2", items)).toBe(3);
		expect(filesChangedFrom(groups, "u1", new Map())).toBe(0);
	});
});
