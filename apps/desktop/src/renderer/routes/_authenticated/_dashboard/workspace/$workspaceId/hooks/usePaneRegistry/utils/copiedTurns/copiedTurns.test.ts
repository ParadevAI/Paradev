import { expect, test } from "bun:test";
import { snapshotFromOutline, type TurnGroup } from "@superset/chat/core";
import { copiedTurnCount, shownPromptCount } from "./copiedTurns";

const group = (turnId: string, ...kinds: string[]) =>
	({
		turn: null,
		turnId,
		entries: kinds.map((kind, index) => ({
			kind: "item",
			item: { id: `${turnId}-${index}`, kind },
		})),
	}) as unknown as TurnGroup;

test("copied turns end at the first prompt after the copied ones", () => {
	const copied = [
		group("t1", "user_message", "agent_message"),
		group("t2", "agent_message"),
		group("t3", "user_message", "user_message", "tool_call"),
	];
	const own = group("t4", "user_message", "agent_message");
	expect(copiedTurnCount(copied, 3)).toBe(3);
	expect(copiedTurnCount([...copied, own], 3)).toBe(3);
	expect(copiedTurnCount([...copied, own], 1)).toBe(2);
});

test("a turn that the user stopped does not count as a prompt", () => {
	const texts = ["Run the tests", "[Request interrupted by user for tool use]"];
	const snapshot = snapshotFromOutline({
		session: { status: "idle", harness: "claude-acp" },
		turns: [],
		items: texts.map((text, index) => ({
			turnId: `t${index}`,
			item: {
				id: `i${index}`,
				kind: "user_message",
				startedAtMs: index,
				content: [{ type: "text", text }],
			},
		})),
		cursor: null,
	});
	expect(shownPromptCount(snapshot)).toBe(1);
});
