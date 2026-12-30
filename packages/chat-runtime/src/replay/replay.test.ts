import { beforeEach, describe, expect, test } from "bun:test";
import type { DurableEnvelope } from "@superset/chat/protocol";
import { chatJournal } from "../db";
import type { ChatRuntime } from "../index";
import { ChatJournal } from "../journal";
import { agentMessage } from "../testing/fixtures";
import { createTestRuntime } from "../testing/testRuntime";
import { journalRowsSince, readPage, readSince } from "./replay";

const SESSION = "session-1";

function init() {
	return { sessionId: SESSION, scopeId: "workspace-1", harness: "fake" };
}

function seed(runtime: ChatRuntime, count: number) {
	for (let index = 1; index <= count; index += 1) {
		runtime.journal.append(SESSION, {
			type: "item",
			item: agentMessage(`item-${index}`, `text ${index}`),
			turnId: "turn-1",
		});
	}
}

function itemIds(envelopes: readonly DurableEnvelope[]): string[] {
	return envelopes.map((envelope) =>
		envelope.event.type === "item"
			? envelope.event.item.id
			: envelope.event.type,
	);
}

describe("readSince", () => {
	let runtime: ChatRuntime;

	beforeEach(() => {
		runtime = createTestRuntime();
	});

	test("returns only events after the cursor", () => {
		const opened = runtime.journal.open(init());
		seed(runtime, 5);
		const replay = readSince(runtime.db, SESSION, {
			epoch: opened.epoch,
			seq: 3,
		});
		expect(replay.ok).toBe(true);
		if (!replay.ok) return;
		expect(replay.envelopes.map((envelope) => envelope.cursor.seq)).toEqual([
			4, 5,
		]);
		expect(replay.envelopes[0]).toMatchObject({ v: 1, sessionId: SESSION });
	});

	test("reads a chat longer than one batch in order", () => {
		const opened = runtime.journal.open(init());
		for (let i = 1; i <= 25; i++) {
			runtime.journal.append(SESSION, {
				type: "item",
				item: agentMessage(`m${i}`, `m${i}`),
				turnId: "turn-1",
			});
		}
		const replay = readSince(runtime.db, SESSION, {
			epoch: opened.epoch,
			seq: 3,
		});
		expect(
			replay.ok && replay.envelopes.map((envelope) => envelope.cursor.seq),
		).toEqual(Array.from({ length: 22 }, (_, i) => i + 4));
	});

	test("reads rows only when they are asked for", () => {
		const { epoch } = runtime.journal.open(init());
		seed(runtime, 10);
		const rows = journalRowsSince(runtime.db, SESSION, { epoch, seq: 0 });
		rows.next();
		seed(runtime, 5);
		expect([...rows].at(-1)?.seq).toBe(runtime.journal.cursor(SESSION).seq);
	});

	test("cuts a tool result stored before results had a limit", () => {
		const opened = runtime.journal.open(init());
		const text = "x".repeat(1_000_000);
		runtime.journal.append(SESSION, {
			type: "item",
			turnId: "turn-1",
			item: {
				id: "call-1",
				kind: "tool_call",
				title: "neon: run_sql",
				toolKind: "other",
				toolName: "neon/run_sql",
				status: "completed",
				startedAtMs: 1,
				content: [{ type: "text", text }],
				rawOutput: { content: [{ type: "text", text }] },
			},
		});
		const replay = readSince(runtime.db, SESSION, {
			epoch: opened.epoch,
			seq: 0,
		});
		expect(replay).toMatchObject({
			ok: true,
			envelopes: [{ event: { item: { id: "call-1", status: "completed" } } }],
		});
		expect(JSON.stringify(replay).length).toBeLessThan(110_000);
	});

	test("signals session_not_found for an unknown session", () => {
		expect(readSince(runtime.db, "nope", { epoch: "e", seq: 0 })).toEqual({
			ok: false,
			reset: "session_not_found",
		});
	});

	test("signals epoch_changed for a stale-epoch cursor", () => {
		runtime.journal.open(init());
		seed(runtime, 2);
		expect(
			readSince(runtime.db, SESSION, { epoch: "stale-epoch", seq: 1 }),
		).toEqual({ ok: false, reset: "epoch_changed" });
	});

	test("signals invalid_cursor for a cursor ahead of the journal", () => {
		const opened = runtime.journal.open(init());
		seed(runtime, 2);
		expect(
			readSince(runtime.db, SESSION, { epoch: opened.epoch, seq: 9 }),
		).toEqual({ ok: false, reset: "invalid_cursor" });
	});

	test("signals journal_missing when the epoch's rows are gone", () => {
		const opened = runtime.journal.open(init());
		seed(runtime, 3);
		runtime.db.delete(chatJournal).run();
		expect(
			readSince(runtime.db, SESSION, { epoch: opened.epoch, seq: 2 }),
		).toEqual({ ok: false, reset: "journal_missing" });
	});

	test("a reopened session whose journal was lost mints a new epoch", () => {
		const opened = runtime.journal.open(init());
		seed(runtime, 3);
		runtime.db.delete(chatJournal).run();

		const reopened = new ChatJournal(runtime.db).open(init());
		expect(reopened.epoch).not.toBe(opened.epoch);
		expect(reopened.lastSeq).toBe(0);
		expect(
			readSince(runtime.db, SESSION, { epoch: opened.epoch, seq: 1 }),
		).toEqual({ ok: false, reset: "epoch_changed" });
	});

	test("an existing journal keeps its epoch across reopen", () => {
		const opened = runtime.journal.open(init());
		seed(runtime, 2);
		expect(new ChatJournal(runtime.db).open(init()).epoch).toBe(opened.epoch);
	});
});

describe("readPage", () => {
	let runtime: ChatRuntime;

	beforeEach(() => {
		runtime = createTestRuntime();
	});

	test("pages backwards from newest and reports the next bound", () => {
		const opened = runtime.journal.open(init());
		seed(runtime, 5);

		const newest = readPage(runtime.db, SESSION, { limit: 2 });
		expect(newest.ok).toBe(true);
		if (!newest.ok) return;
		expect(itemIds(newest.envelopes)).toEqual(["item-4", "item-5"]);
		expect(newest.nextBefore).toEqual({ epoch: opened.epoch, seq: 4 });

		const older = readPage(runtime.db, SESSION, {
			before: newest.nextBefore ?? undefined,
			limit: 2,
		});
		if (!older.ok) return;
		expect(itemIds(older.envelopes)).toEqual(["item-2", "item-3"]);
		expect(older.nextBefore).toEqual({ epoch: opened.epoch, seq: 2 });

		const oldest = readPage(runtime.db, SESSION, {
			before: older.nextBefore ?? undefined,
			limit: 2,
		});
		if (!oldest.ok) return;
		expect(itemIds(oldest.envelopes)).toEqual(["item-1"]);
		expect(oldest.nextBefore).toBeNull();
	});

	test("returns an empty page for an empty journal", () => {
		runtime.journal.open(init());
		expect(readPage(runtime.db, SESSION, { limit: 10 })).toEqual({
			ok: true,
			envelopes: [],
			nextBefore: null,
		});
	});

	test("signals epoch_changed for a stale-epoch bound", () => {
		runtime.journal.open(init());
		seed(runtime, 2);
		expect(
			readPage(runtime.db, SESSION, {
				before: { epoch: "stale", seq: 2 },
				limit: 2,
			}),
		).toEqual({ ok: false, reset: "epoch_changed" });
	});
});
