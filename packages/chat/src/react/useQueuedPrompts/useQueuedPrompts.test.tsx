import { describe, expect, test } from "bun:test";
import {
	agentMessage,
	turn,
	userMessage,
} from "@superset/chat-runtime/testing";
import type { SessionSnapshot } from "../../core";
import { emptySnapshot, reduceMany } from "../../core";
import type { DurableEvent, Envelope } from "../../protocol/envelope";
import type { UserMessage } from "../../protocol/items";
import { registerDom } from "../../testing/registerDom";
import { useQueuedPrompts } from "./useQueuedPrompts";

registerDom();
const { render } = await import("@testing-library/react");

const base = { v: 1 as const, sessionId: "session-1" };

function durable(seq: number, event: DurableEvent): Envelope {
	return { ...base, cursor: { epoch: "e1", seq }, ts: seq, event };
}

function textDelta(append: string): Envelope {
	return { ...base, ts: 100, delta: { type: "text", itemId: "a1", append } };
}

let results: UserMessage[][] = [];

function Probe(props: { snapshot: SessionSnapshot }) {
	results.push(useQueuedPrompts(props.snapshot));
	return null;
}

describe("useQueuedPrompts", () => {
	test("keeps the same list while a reply streams, and updates when the queue changes", () => {
		results = [];
		const streaming = reduceMany(emptySnapshot(), [
			durable(1, { type: "turn", turn: turn("t1") }),
			durable(2, {
				type: "item",
				item: userMessage("q1", "next", { queued: true }),
				turnId: "t1",
			}),
			durable(3, { type: "item", item: agentMessage("a1", ""), turnId: "t1" }),
		]);
		const view = render(<Probe snapshot={streaming} />);
		const first = results.at(-1);
		expect(first?.map((prompt) => prompt.id)).toEqual(["q1"]);

		const token = reduceMany(streaming, [textDelta("Hello")]);
		view.rerender(<Probe snapshot={token} />);
		expect(results.at(-1)).toBe(first);

		const queuedMore = reduceMany(token, [
			durable(4, {
				type: "item",
				item: userMessage("q2", "after", { queued: true }),
				turnId: "t1",
			}),
		]);
		view.rerender(<Probe snapshot={queuedMore} />);
		expect(results.at(-1)?.map((prompt) => prompt.id)).toEqual(["q1", "q2"]);
		view.unmount();
	});
});
