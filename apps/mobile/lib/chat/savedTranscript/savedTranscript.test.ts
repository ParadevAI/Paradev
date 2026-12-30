import { expect, test } from "bun:test";
import type {
	SessionClient,
	SessionSubscribeOptions,
} from "@superset/chat/client";
import type { DurableEnvelope } from "@superset/chat/protocol";
import { decodeSnapshot } from "@superset/chat/react";
import { saveOpenChats, withSavedTranscript } from "./savedTranscript";

const reply = (id: string, text: string) => ({
	kind: "agent_message" as const,
	id,
	text,
	startedAtMs: 1,
});

const streamed = (seq: number, id: string, text: string): DurableEnvelope => ({
	v: 1,
	sessionId: "s1",
	ts: 1,
	cursor: { epoch: "e1", seq },
	event: { type: "item", turnId: "t1", item: reply(id, text) },
});

test("an app that closes on an open chat keeps what streamed in since it loaded", async () => {
	let stream: SessionSubscribeOptions | undefined;
	let kept: string | null = null;
	const texts = () => {
		const items = kept ? decodeSnapshot(kept)?.items.values() : undefined;
		return [...(items ?? [])].map(({ item }) => "text" in item && item.text);
	};
	const client = withSavedTranscript(
		{
			sessionId: "s1",
			getOutline: async () => ({
				ok: true,
				outline: {
					session: null,
					turns: [],
					items: [{ item: reply("m1", "hi"), turnId: "t1" }],
					cursor: { epoch: "e1", seq: 3 },
				},
			}),
			subscribe: (options: SessionSubscribeOptions) => {
				stream = options;
				return { close: () => {}, cursor: () => null };
			},
		} as unknown as SessionClient,
		(_sessionId, encode) => {
			kept = encode();
		},
	);

	await client.getOutline();
	expect(texts()).toEqual(["hi"]);

	const open = client.subscribe({ onEnvelope: () => {} });
	stream?.onEnvelope(streamed(2, "m1", "older than the load"));
	stream?.onEnvelope(streamed(4, "m2", "hal"));
	stream?.onEnvelope(streamed(5, "m2", "half a reply"));
	saveOpenChats();
	expect(texts()).toEqual(["hi", "half a reply"]);

	open.close();
	kept = null;
	saveOpenChats();
	expect(kept).toBeNull();
});
