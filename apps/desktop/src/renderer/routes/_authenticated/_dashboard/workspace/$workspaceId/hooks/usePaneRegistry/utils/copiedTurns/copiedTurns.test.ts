import { expect, test } from "bun:test";
import type { TurnGroup } from "@superset/chat/core";
import { copiedTurnCount, promptCount } from "./copiedTurns";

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
	expect(promptCount(copied)).toBe(3);
	expect(copiedTurnCount(copied, 3)).toBe(3);
	expect(copiedTurnCount([...copied, own], 3)).toBe(3);
	expect(copiedTurnCount([...copied, own], 1)).toBe(2);
});
