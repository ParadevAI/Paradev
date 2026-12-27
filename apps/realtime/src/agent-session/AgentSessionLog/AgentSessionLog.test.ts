import { Database } from "bun:sqlite";
import { describe, expect, it } from "bun:test";
import type { Cursor } from "@superset/chat/protocol";
import {
	type AcpUpdate,
	AgentSessionLog,
	ARCHIVED_LOG_KEPT_MS,
	MAX_PAGE_CHARS,
	type Sql,
} from "./AgentSessionLog";

function sqlOf(db: Database): Sql {
	return {
		exec<T>(query: string, ...bindings: unknown[]) {
			const rows = db.query(query).all(...(bindings as never[])) as T[];
			return { toArray: () => rows };
		},
	};
}

function newLog(db = new Database(":memory:"), now = () => 1_000) {
	const log = new AgentSessionLog(
		sqlOf(db),
		(fn) => db.transaction(fn)(),
		"s1",
		now,
	);
	return { db, log };
}

const toolStart: AcpUpdate = {
	sessionUpdate: "tool_call_update",
	toolCallId: "call_1",
	name: "bash",
	title: "bun test",
	kind: "execute",
	status: "in_progress",
	rawInput: { command: "bun test" },
};
const toolEnd: AcpUpdate = {
	sessionUpdate: "tool_call_update",
	toolCallId: "call_1",
	status: "completed",
	content: [{ type: "content", content: { type: "text", text: "12 pass" } }],
};

const delta = (
	sessionUpdate: "agent_message_chunk" | "agent_thought_chunk",
	text: string,
	extra: Record<string, unknown> = {},
): AcpUpdate => ({ sessionUpdate, content: { type: "text", text }, ...extra });

const acpRows = (db: Database) =>
	db
		.query<{ turn_id: string; update_json: string }, []>(
			"SELECT turn_id, update_json FROM acp ORDER BY seq",
		)
		.all()
		.map((row) => ({
			turnId: row.turn_id,
			update: JSON.parse(row.update_json) as AcpUpdate,
		}));

const turnEnd = (id: string) => ({
	stepKey: `${id}/end`,
	turnId: id,
	turnEnd: {
		id,
		status: "completed" as const,
		startedAtMs: 1_000,
		completedAtMs: 2_000,
	},
});

const eventsOf = (log: AgentSessionLog, since: Cursor | null = null) => {
	const page = log.eventsSince(since);
	if ("reset" in page) throw new Error(`unexpected reset: ${page.reset}`);
	return page.envelopes;
};

describe("AgentSessionLog", () => {
	it("keeps the committed title when replaying a truncated update", () => {
		const { db, log } = newLog();
		log.append({
			stepKey: "start",
			turnId: "t1",
			turnStart: { startedAtMs: 1 },
			acp: [
				{ sessionUpdate: "session_info_update", title: "Initial" },
				{
					sessionUpdate: "session_info_update",
					title: "Updated",
					metadata: "x".repeat(1_500_001),
				},
			],
		});
		const reopened = newLog(db).log;
		expect(reopened.head().session?.title).toBe("Updated");
		reopened.append({
			stepKey: "finish",
			turnId: "t1",
			turnEnd: {
				id: "t1",
				status: "completed",
				startedAtMs: 1,
				completedAtMs: 2,
			},
		});
		expect(reopened.head().session).toMatchObject({
			title: "Updated",
			status: "idle",
		});
	});

	it("keeps live and stored state consistent after an oversized title", () => {
		const { db, log } = newLog();
		const { envelopes } = log.append({
			stepKey: "large",
			turnId: "t1",
			turnStart: { startedAtMs: 1 },
			acp: [
				{ sessionUpdate: "session_info_update", title: "Build" },
				{ sessionUpdate: "session_info_update", title: "x".repeat(1_500_001) },
			],
			turnEnd: {
				id: "t1",
				status: "completed",
				startedAtMs: 1,
				completedAtMs: 2,
			},
		});
		const reopened = newLog(db).log;
		expect(reopened.head().session).toMatchObject({
			title: "Build",
			status: "idle",
		});
		expect(reopened.eventsSince(null)).toMatchObject({ envelopes });
	});

	it("streams agent title updates and retains the latest name across turns and reloads", () => {
		const { db, log } = newLog();
		const name = (title: string) => ({
			sessionUpdate: "session_info_update",
			title,
		});
		log.append({
			stepKey: "start",
			turnId: "t1",
			turnStart: { startedAtMs: 1_000 },
			acp: [name("Check build")],
		});
		expect(log.head().session?.title).toBe("Check build");
		const update = log.append({
			stepKey: "rename",
			turnId: "t1",
			acp: [name("Fix missing build inputs"), name("   ")],
			turnEnd: {
				id: "t1",
				status: "completed",
				startedAtMs: 1_000,
				completedAtMs: 2_000,
			},
		});
		expect(update.envelopes[0]?.event).toMatchObject({
			type: "session",
			session: { title: "Fix missing build inputs", status: "running" },
		});
		expect(log.head().session).toMatchObject({
			title: "Fix missing build inputs",
			status: "idle",
		});
		log.append({
			stepKey: "late",
			turnId: "t1",
			acp: [name("Restore build inputs")],
		});
		expect(log.head().session).toMatchObject({
			title: "Restore build inputs",
			status: "idle",
		});
		const reopened = newLog(db).log;
		reopened.append({
			stepKey: "next",
			turnId: "t2",
			turnStart: { startedAtMs: 3_000 },
		});
		expect(reopened.head().session?.title).toBe("Restore build inputs");
	});

	it("appends each step once and maps ACP updates to chat-v3 events", () => {
		const { log } = newLog();
		const first = log.append({
			stepKey: "t1/start",
			turnId: "t1",
			turnStart: { startedAtMs: 1_000 },
			acp: [toolStart],
			transcript: [{ role: "user", content: "run the tests" }],
		});
		expect(first.duplicate).toBe(false);
		expect(first.envelopes.map((e) => e.event.type)).toEqual([
			"turn",
			"session",
			"item",
		]);
		expect(
			log.append({ stepKey: "t1/start", turnId: "t1", acp: [toolStart] })
				.duplicate,
		).toBe(true);

		const second = log.append({
			stepKey: "t1/tool",
			turnId: "t1",
			acp: [toolEnd],
		});
		const item = second.envelopes.find((e) => e.event.type === "item");
		expect(item?.event).toMatchObject({
			type: "item",
			item: { kind: "tool_call", title: "bun test", status: "completed" },
		});
		expect(log.transcript()).toEqual([
			{
				seq: 1,
				stepKey: "t1/start",
				entry: { role: "user", content: "run the tests" },
			},
		]);
		expect(log.transcript({ stepKey: "t1/start" })).toHaveLength(1);
		expect(log.transcript({ stepKey: "t1/missing" })).toEqual([]);
	});

	it("rebuilds the open turn from stored ACP rows after the object restarts", () => {
		const { db, log } = newLog();
		log.append({
			stepKey: "a",
			turnId: "t1",
			turnStart: { startedAtMs: 1_000 },
			acp: [toolStart],
		});

		const restarted = newLog(db).log;
		const out = restarted.append({
			stepKey: "b",
			turnId: "t1",
			acp: [toolEnd],
		});
		const item = out.envelopes.find((e) => e.event.type === "item");
		expect(item?.event).toMatchObject({
			item: { title: "bun test", toolName: "bash", status: "completed" },
		});
	});

	it("serves events after a cursor and resets on a cursor from another epoch", () => {
		const { log } = newLog();
		log.append({
			stepKey: "a",
			turnId: "t1",
			turnStart: { startedAtMs: 1_000 },
			acp: [toolStart],
		});
		const all = log.eventsSince(null);
		if ("reset" in all) throw new Error("unexpected reset");
		expect(all.envelopes).toHaveLength(3);
		const last = all.envelopes.at(-1)?.cursor;
		if (!last) throw new Error("no cursor");
		log.append({ stepKey: "b", turnId: "t1", acp: [toolEnd] });
		const after = log.eventsSince(last);
		if ("reset" in after) throw new Error("unexpected reset");
		expect(after.envelopes.map((e) => e.cursor.seq)).toEqual([last.seq + 1]);
		expect(log.eventsSince({ epoch: "other", seq: 0 })).toEqual({
			reset: "epoch_changed",
		});
	});

	it("pages backwards from the newest event and reports the session head", () => {
		const { log } = newLog();
		expect(log.head()).toMatchObject({ cursor: null, session: null });
		log.append({
			stepKey: "a",
			turnId: "t1",
			turnStart: { startedAtMs: 1_000 },
			acp: [toolStart],
		});
		log.append({ stepKey: "b", turnId: "t1", acp: [toolEnd] });
		const newest = log.eventsBefore(null, 2);
		if ("reset" in newest) throw new Error("unexpected reset");
		expect(newest.envelopes.map((e) => e.cursor.seq)).toEqual([3, 4]);
		expect(newest.nextBefore?.seq).toBe(3);
		const older = log.eventsBefore(newest.nextBefore, 2);
		if ("reset" in older) throw new Error("unexpected reset");
		expect(older.envelopes.map((e) => e.cursor.seq)).toEqual([1, 2]);
		expect(older.nextBefore).toBeNull();
		expect(log.head()).toMatchObject({
			cursor: { seq: 4 },
			session: { status: "running", queueControls: false },
		});
	});

	it("refuses appends once deleted, so a step still at work does not bring the log back", () => {
		const { log } = newLog();
		log.markDeleted();
		const late = log.append({
			stepKey: "t1/retry",
			turnId: "t1",
			turnStart: { startedAtMs: 1_000 },
			transcript: [{ role: "user", content: "run the tests" }],
		});
		expect(late).toEqual({
			duplicate: false,
			deleted: true,
			envelopes: [],
			deltas: [],
		});
		expect(log.transcript({})).toEqual([]);
		expect(log.head().cursor).toBeNull();
	});

	it("keeps a message sent from outside a step once by its id, unread until a step reads it", () => {
		const { log } = newLog();
		expect(
			log.appendMessage({ messageId: "m1", text: "check 2024 too" }),
		).toEqual({
			duplicate: false,
		});
		expect(
			log.appendMessage({ messageId: "m1", text: "check 2024 too" }),
		).toEqual({
			duplicate: true,
		});
		log.appendMessage({ messageId: "m2", text: "and 2023" });
		expect(log.inbox()).toEqual([
			{ id: "m1", text: "check 2024 too" },
			{ id: "m2", text: "and 2023" },
		]);
		log.markRead(["m1"]);
		log.markRead(["m1"]);
		expect(log.inbox()).toEqual([{ id: "m2", text: "and 2023" }]);
		expect(log.transcript()).toEqual([]);
	});

	it("refuses messages once deleted and says it is deleted", () => {
		const { log } = newLog();
		expect(log.isDeleted()).toBe(false);
		log.markDeleted();
		expect(log.isDeleted()).toBe(true);
		expect(log.appendMessage({ messageId: "m1", text: "late" })).toEqual({
			duplicate: false,
			deleted: true,
		});
		expect(log.inbox()).toEqual([]);
	});

	it("stores a turn's 1,600 deltas in 30 rows, sends every one of them, and keeps no row once the turn ends", () => {
		const { db, log } = newLog();
		const answers = 8;
		const deltasEach = 100;
		let sent = 0;
		for (let answer = 0; answer < answers; answer++) {
			const call = `call_${answer}`;
			const { deltas } = log.append({
				stepKey: `t1:0:1:${answer}`,
				turnId: "t1",
				...(answer === 0 ? { turnStart: { startedAtMs: 1_000 } } : {}),
				acp: [
					...(answer > 0
						? [
								{ ...toolStart, toolCallId: call },
								{ ...toolEnd, toolCallId: call },
							]
						: []),
					...Array.from({ length: deltasEach }, (_, i) =>
						delta("agent_thought_chunk", `hmm${i} `),
					),
					...Array.from({ length: deltasEach }, (_, i) =>
						delta("agent_message_chunk", `word${i} `),
					),
				],
			});
			sent += deltas.length;
		}
		expect(sent).toBe(answers * deltasEach * 2);
		expect(acpRows(db)).toHaveLength(30);

		log.append(turnEnd("t1"));
		expect(acpRows(db)).toEqual([]);
	});

	it("rebuilds a message still open from its merged rows after the object restarts", () => {
		const { db, log } = newLog();
		log.append({
			stepKey: "a",
			turnId: "t1",
			turnStart: { startedAtMs: 1_000 },
			acp: [
				delta("agent_message_chunk", "12 "),
				delta("agent_message_chunk", "pass"),
			],
		});
		const out = newLog(db).log.append({
			stepKey: "b",
			turnId: "t1",
			acp: [delta("agent_message_chunk", ", 0 fail"), toolStart],
		});
		expect(out.envelopes[0]?.event).toMatchObject({
			item: { kind: "agent_message", text: "12 pass, 0 fail" },
		});
	});

	it("resumes from a cursor inside a turn whose rows were trimmed, with nothing missing", () => {
		const { log } = newLog();
		const start = log.append({
			stepKey: "a",
			turnId: "t1",
			turnStart: { startedAtMs: 1_000 },
			acp: [toolStart],
		});
		log.append({
			stepKey: "b",
			turnId: "t1",
			acp: [toolEnd, delta("agent_message_chunk", "All pass.")],
		});
		log.append(turnEnd("t1"));
		const all = eventsOf(log);
		const cursor = start.envelopes.at(-1)?.cursor;
		if (!cursor) throw new Error("no cursor");
		expect(eventsOf(log, cursor)).toEqual(all.slice(3));
		expect(all.map((e) => e.cursor.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
	});

	it("keeps what a late step of an ended turn adds to until the next turn ends", () => {
		const { db, log } = newLog();
		log.append({
			stepKey: "a",
			turnId: "t1",
			turnStart: { startedAtMs: 1_000 },
			acp: [
				delta("agent_message_chunk", "Before.", { messageId: "m1" }),
				toolStart,
				delta("agent_message_chunk", "Running ", { messageId: "m2" }),
			],
		});
		log.append(turnEnd("t1"));
		expect(acpRows(db).map((row) => row.update)).toEqual([
			toolStart,
			delta("agent_message_chunk", "Running ", { messageId: "m2" }),
		]);
		const late = log.append({
			stepKey: "late",
			turnId: "t1",
			acp: [
				delta("agent_message_chunk", "them.", { messageId: "m2" }),
				toolEnd,
			],
		});
		expect(late.envelopes.map((e) => e.event)).toMatchObject([
			{ item: { text: "Running them." } },
			{ item: { title: "bun test", status: "completed" } },
		]);

		log.append({
			stepKey: "c",
			turnId: "t2",
			turnStart: { startedAtMs: 3_000 },
			acp: [toolStart],
		});
		log.append(turnEnd("t2"));
		expect(acpRows(db).map((row) => row.turnId)).toEqual(["t2"]);
	});

	it("expires an archived log after its last write, and never one whose session is open", () => {
		const clock = { now: 1_000 };
		const { log } = newLog(undefined, () => clock.now);
		log.append({ stepKey: "r1:0", turnId: "r1" });
		expect(log.expiresAt()).toBeNull();

		clock.now = 5_000;
		log.archive();
		expect(log.expiresAt()).toBe(5_000 + ARCHIVED_LOG_KEPT_MS);

		clock.now = 7_000;
		log.appendMessage({ messageId: "m1", text: "check 2024 too" });
		expect(log.expiresAt()).toBe(7_000 + ARCHIVED_LOG_KEPT_MS);
		clock.now = 8_000;
		log.append({ stepKey: "r2:0", turnId: "r2" });
		expect(log.expiresAt()).toBe(8_000 + ARCHIVED_LOG_KEPT_MS);

		clock.now = 9_000;
		log.archive();
		expect(log.expiresAt()).toBe(9_000 + ARCHIVED_LOG_KEPT_MS);

		log.markDeleted();
		log.archive();
		expect(log.expiresAt()).toBeNull();
	});

	it("reads one turn's transcript, page by page", () => {
		const { log } = newLog();
		for (const stepKey of ["t1:0:1:0", "t10:0:1:0", "t2:0:1:0", "t1:1:1:0"])
			log.append({ stepKey, turnId: "t", transcript: [stepKey] });
		const page = log.transcript({ turnId: "t1", limit: 1 });
		expect(page.map((row) => row.entry)).toEqual(["t1:0:1:0"]);
		expect(
			log
				.transcript({ turnId: "t1", afterSeq: page[0]?.seq })
				.map((row) => row.entry),
		).toEqual(["t1:1:1:0"]);
	});

	it("cuts a page where its rows together pass the size one reply may have, and goes on from there", () => {
		const { log } = newLog();
		const text = "x".repeat(MAX_PAGE_CHARS / 8);
		for (let n = 0; n < 20; n++)
			log.append({
				stepKey: `t1:0:0:${n}`,
				turnId: "t1",
				...(n === 0 ? { turnStart: { startedAtMs: 1 } } : {}),
				transcript: [{ id: `e${n}`, text }],
				acp: [{ ...toolEnd, toolCallId: `call_${n}`, title: text }],
			});
		const size = (value: unknown) => JSON.stringify(value).length;
		const LIMIT = MAX_PAGE_CHARS * 1.5;

		const read: number[] = [];
		for (;;) {
			const page = log.transcript({ afterSeq: read.at(-1) ?? 0 });
			if (page.length === 0) break;
			expect(size(page)).toBeLessThan(LIMIT);
			read.push(...page.map((row) => row.seq));
		}
		expect(read).toHaveLength(20);

		const forward: number[] = [];
		let since: Cursor | null = null;
		for (let more = true; more; ) {
			const page = log.eventsSince(since);
			if ("reset" in page) throw new Error(page.reset);
			expect(size(page)).toBeLessThan(LIMIT);
			forward.push(...page.envelopes.map(({ cursor }) => cursor.seq));
			since = page.envelopes.at(-1)?.cursor ?? since;
			more = page.more;
		}
		const back: number[] = [];
		let before: Cursor | null = null;
		do {
			const page = log.eventsBefore(before);
			if ("reset" in page) throw new Error(page.reset);
			expect(size(page)).toBeLessThan(LIMIT);
			back.unshift(...page.envelopes.map(({ cursor }) => cursor.seq));
			before = page.nextBefore;
		} while (before);
		expect(forward.length).toBeGreaterThan(20);
		expect(back).toEqual(forward);
	});
});
