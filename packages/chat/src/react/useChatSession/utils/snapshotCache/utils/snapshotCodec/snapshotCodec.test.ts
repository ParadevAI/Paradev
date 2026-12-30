import { expect, test } from "bun:test";
import type { SessionSnapshot, StoredItem } from "../../../../../../core";
import { emptySnapshot } from "../../../../../../core";
import type { Item } from "../../../../../../protocol";
import { decodeSnapshot, encodeSnapshot } from "./snapshotCodec";

function chat(items: Item[], turnIdOf = (_index: number) => "t1") {
	const stored = items.map(
		(item, index): StoredItem => ({ item, turnId: turnIdOf(index) }),
	);
	return {
		...emptySnapshot(),
		session: { status: "idle", harness: "claude" },
		turns: new Map(
			stored.map(({ turnId }) => [
				turnId,
				{ id: turnId, status: "completed", startedAtMs: 1 },
			]),
		),
		items: new Map(stored.map((entry) => [entry.item.id, entry])),
		liveStreams: new Map([["text:m1", "half a rep"]]),
		cursor: { epoch: "e1", seq: 7 },
	} satisfies SessionSnapshot;
}

const reply = (id: string, text = id): Item => ({
	kind: "agent_message",
	id,
	text,
	startedAtMs: 1,
});

const encoded = (snapshot: SessionSnapshot, maxChars?: number) => {
	const text = encodeSnapshot(snapshot, maxChars);
	if (text === null) throw new Error("nothing was kept");
	return text;
};

test("a snapshot reads back with its durable state and no live streams", () => {
	const saved = chat([reply("m1"), reply("m2")]);
	expect(decodeSnapshot(encoded(saved))?.snapshot).toEqual({
		...saved,
		liveStreams: new Map(),
	});
});

test("tool bodies and approval links are not written", () => {
	const text = encoded(
		chat([
			{
				kind: "tool_call",
				id: "tool",
				title: "Read env",
				toolKind: "execute",
				toolName: "bash",
				status: "completed",
				content: [{ type: "text", text: "SECRET-content" }],
				rawInput: { command: "SECRET-input" },
				rawOutput: "SECRET-output",
				startedAtMs: 1,
			},
			{
				kind: "approval_request",
				id: "approval",
				targetItemId: null,
				title: "Sign in",
				detail: [{ type: "text", text: "SECRET-detail" }],
				link: { url: "https://auth.test/?state=SECRET-link" },
				status: "pending",
				startedAtMs: 1,
			},
		]),
	);
	expect(text).not.toContain("SECRET");
	expect(decodeSnapshot(text)?.snapshot.items.get("tool")?.item).toMatchObject({
		title: "Read env",
		bodyOmitted: true,
	});
});

test("a chat over the size cap keeps its newest items and their turns", () => {
	const items = Array.from({ length: 50 }, (_, index) =>
		reply(`m${index}`, "x".repeat(100)),
	);
	const text = encoded(
		chat(items, (index) => `t${index}`),
		2_000,
	);
	const saved = decodeSnapshot(text)?.snapshot;
	const ids = [...(saved?.items.keys() ?? [])];

	expect(text.length).toBeLessThanOrEqual(2_000);
	expect(ids.length).toBeGreaterThan(1);
	expect(ids).toEqual(items.slice(-ids.length).map((item) => item.id));
	expect(saved?.turns.size).toBe(ids.length);
});

test("a copy with items dropped has no cursor to stream on from", () => {
	const saved = chat([reply("m1", "x".repeat(500)), reply("m2")]);
	const whole = decodeSnapshot(encoded(saved));
	expect(whole?.snapshot.cursor).toEqual(saved.cursor);
	expect(whole?.cut).toBe(false);

	const newest = decodeSnapshot(encoded(saved, 500));
	expect(newest?.snapshot.cursor).toBeNull();
	expect(newest?.cut).toBe(true);
	expect(newest?.reaches).toEqual(saved.cursor);
});

test("a copy whose pending approval lost its link or detail has no cursor", () => {
	const cursorWith = (approval: object) =>
		decodeSnapshot(
			encoded(
				chat([
					{
						kind: "approval_request",
						id: "approval",
						targetItemId: null,
						title: "Sign in",
						status: "pending",
						startedAtMs: 1,
						...approval,
					},
				]),
			),
		)?.snapshot.cursor;
	const link = { url: "https://auth.test/" };
	const detail = [{ type: "text", text: "rm -r build" }];

	expect(cursorWith({ link })).toBeNull();
	expect(cursorWith({ detail })).toBeNull();
	expect(cursorWith({})).toEqual({ epoch: "e1", seq: 7 });
	expect(cursorWith({ link, detail, status: "answered" })).toEqual({
		epoch: "e1",
		seq: 7,
	});
});

test("nothing is written when the newest item alone is over the cap", () => {
	expect(encodeSnapshot(chat([reply("m1", "x".repeat(500))]), 400)).toBeNull();
});

test("turns with no items count toward the cap", () => {
	const saved = chat([reply("m1")]);
	const turns = new Map(saved.turns);
	for (let index = 0; index < 50; index += 1) {
		const id = `empty${index}`;
		turns.set(id, { id, status: "completed", startedAtMs: 1 });
	}
	const text = encoded({ ...saved, turns }, 1_000);
	const copy = decodeSnapshot(text);

	expect(text.length).toBeLessThanOrEqual(1_000);
	expect(copy?.cut).toBe(true);
	expect(copy?.snapshot.cursor).toBeNull();
	expect(copy?.snapshot.turns.has("t1")).toBe(true);
	expect(copy?.snapshot.turns.has("empty49")).toBe(true);
});

test("a text this app version cannot show is not read", () => {
	const text = encoded(chat([reply("m1")]));
	expect(decodeSnapshot(text)).not.toBeNull();
	expect(decodeSnapshot(text.replace('"v":2', '"v":1'))).toBeNull();
	expect(decodeSnapshot(text.replace('"text":"m1"', '"text":null'))).toBeNull();
	expect(decodeSnapshot("{")).toBeNull();
});
