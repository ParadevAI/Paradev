import { afterEach, expect, test } from "bun:test";
import type {
	SessionClient,
	SessionSubscribeOptions,
} from "@superset/chat/client";
import type { DurableEnvelope } from "@superset/chat/protocol";
import { decodeSnapshot } from "@superset/chat/react";
import { saveOpenChats, withSavedTranscript } from "./savedTranscript";

const at = (seq: number) => ({ epoch: "e1", seq });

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
	cursor: at(seq),
	event: { type: "item", turnId: "t1", item: reply(id, text) },
});

const outline = (seq: number, ...texts: string[]) => ({
	ok: true,
	outline: {
		session: null,
		turns: [],
		items: texts.map((text, index) => ({
			item: reply(`m${index + 1}`, text),
			turnId: "t1",
		})),
		cursor: at(seq),
	},
});

function savedChat() {
	const host = {
		outline: async () => outline(3, "hi"),
		stream: undefined as SessionSubscribeOptions | undefined,
	};
	let kept: string | null = null;
	const client = withSavedTranscript(
		{
			sessionId: "s1",
			getOutline: () => host.outline(),
			subscribe: (options: SessionSubscribeOptions) => {
				host.stream = options;
				return { close: () => {}, cursor: () => null };
			},
		} as unknown as SessionClient,
		(_sessionId, _version, encode) => {
			kept = encode();
		},
	);
	const open = (seq: number) => {
		const stream = client.subscribe({ since: at(seq), onEnvelope: () => {} });
		closeStream = stream.close;
		return stream;
	};
	return {
		client,
		host,
		open,
		/** What closing the app now writes; null for nothing. */
		saved: () => {
			kept = null;
			saveOpenChats();
			const snapshot = kept === null ? null : decodeSnapshot(kept)?.snapshot;
			return (
				snapshot && {
					texts: [...snapshot.items.values()].map(
						({ item }) => "text" in item && item.text,
					),
					cursor: snapshot.cursor,
				}
			);
		},
	};
}

let closeStream = () => {};
afterEach(() => closeStream());

test("an app that closes on an open chat keeps what streamed in since it loaded", async () => {
	const { client, host, open, saved } = savedChat();
	await client.getOutline();
	const stream = open(3);
	host.stream?.onEnvelope(streamed(2, "m1", "older than the load"));
	host.stream?.onEnvelope(streamed(4, "m2", "hal"));
	host.stream?.onEnvelope(streamed(5, "m2", "half a reply"));
	expect(saved()).toEqual({ texts: ["hi", "half a reply"], cursor: at(5) });

	stream.close();
	expect(saved()).toBeNull();
});

test("after a reset nothing is saved until an outline asked for since then", async () => {
	const { client, host, open, saved } = savedChat();
	await client.getOutline();
	open(3);

	let answer = (_outline: ReturnType<typeof outline>) => {};
	host.outline = () =>
		new Promise((resolve) => {
			answer = resolve;
		});
	const askedBefore = client.getOutline();
	host.stream?.onReset?.("journal_missing");
	host.stream?.onEnvelope(streamed(9, "m3", "after the gap"));
	expect(saved()).toBeNull();
	answer(outline(4, "hi"));
	await askedBefore;
	expect(saved()).toBeNull();

	host.outline = async () => outline(8, "hi", "missed");
	await client.getOutline();
	expect(saved()).toEqual({
		texts: ["hi", "missed", "after the gap"],
		cursor: at(9),
	});
});

test("a stream that starts past the loaded outline is not saved on top of it", async () => {
	const { client, host, open, saved } = savedChat();
	await client.getOutline();
	open(6);
	host.stream?.onEnvelope(streamed(7, "m3", "after the gap"));
	expect(saved()).toBeNull();
});
