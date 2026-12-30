import { describe, expect, it } from "bun:test";
import type { UserContent, UserMessage } from "../../protocol/items";
import { withQuotedReplies } from "../quotedReplies/quotedReplies";
import type { TurnGroup } from "../timeline/deriveTimeline";
import { editedPrompt, isEditableMessage, timelineBefore } from "./messageEdit";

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

	it("offers an edit only for a message that is all text", () => {
		const editable = (...content: UserContent[]) =>
			isEditableMessage(
				{
					id: "u",
					kind: "user_message",
					startedAtMs: 0,
					content,
				} as UserMessage,
				"claude-acp",
			);
		const text = (value: string) => ({ type: "text" as const, text: value });

		expect(editable(text("fix the typo"))).toBe(true);
		expect(editable(text(withQuotedReplies(["a reply"], "why?")))).toBe(true);
		expect(
			editable(text("look"), {
				type: "attachment",
				attachmentId: "a",
				name: "a.png",
				mimeType: "image/png",
			}),
		).toBe(false);
		expect(
			editable(text('fix\n<pasted_text lines="1">\nlog\n</pasted_text>')),
		).toBe(false);
		expect(editable({ type: "text", text: "hidden", hidden: true })).toBe(
			false,
		);
	});

	it("keeps the automation context and the quotes of an edited message", () => {
		const context = [
			"<automation_trigger_info>",
			JSON.stringify({ automationId: "daily", triggerContext: {} }),
			"</automation_trigger_info>",
			"",
			"",
		].join("\n");
		const message = {
			id: "u",
			kind: "user_message",
			startedAtMs: 0,
			content: [
				{
					type: "text",
					text: context + withQuotedReplies(["a reply"], "sumarize"),
				},
			],
		} as UserMessage;

		expect(editedPrompt(message, "summarize")).toBe(
			context + withQuotedReplies(["a reply"], "summarize"),
		);
	});
});
