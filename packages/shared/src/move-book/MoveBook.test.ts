import { Database } from "bun:sqlite";
import { describe, expect, it } from "bun:test";
import type { SqlLike } from "../page-storage-records";
import { MoveBook } from "./MoveBook";
import {
	CLAIM_LEASE_MS,
	type MoveBookOp,
	type MoveBookReplyFor,
	type MoveBookRequest,
	type NewChatMove,
	STALE_MOVE_MS,
} from "./protocol";

function newBook(db = new Database(":memory:")) {
	const sql: SqlLike = {
		exec(query, ...bindings) {
			const rows = db.query(query).all(...(bindings as never[]));
			return { toArray: () => rows as never[] };
		},
	};
	const clock = { now: 1_000_000 };
	let ids = 0;
	const book = new MoveBook(
		sql,
		(fn) => db.transaction(fn)(),
		"org-1",
		() => clock.now,
		() => `id-${++ids}`,
	);
	function ok<R extends MoveBookRequest>(request: R) {
		const response = book.apply(request);
		if (!response.ok) throw new Error(response.message);
		return response as MoveBookReplyFor<R["op"] & MoveBookOp>;
	}
	return { book, clock, ok };
}

function chat(sessionId: string): NewChatMove {
	return {
		sessionId,
		createdBy: "user-1",
		fromWorkspaceId: "laptop",
		fromHostId: "host-1",
		toWorkspaceId: "cloud",
		toHostId: null,
		sourceTurnSeq: 3,
		transcriptId: `transcript-${sessionId}`,
		harnessSessionId: "harness-1",
	};
}

function begin(ok: ReturnType<typeof newBook>["ok"]) {
	return ok({
		op: "begin",
		createdBy: "user-1",
		fromWorkspaceId: "laptop",
		fromHostId: "host-1",
		toHostId: null,
	}).move;
}

describe("MoveBook", () => {
	it("refuses to attach a chat-only move that skipped its only chat", () => {
		const { ok } = newBook();
		const { move } = ok({
			op: "begin",
			createdBy: "user",
			fromWorkspaceId: "source",
			fromHostId: "host",
			toHostId: "host",
			chatsOnly: true,
		});
		expect(() =>
			ok({
				op: "attach",
				workspaceMoveId: move.id,
				toWorkspaceId: "destination",
				branch: "",
				chats: [],
				skippedCount: 1,
			}),
		).toThrow("No chat");
		expect(
			ok({ op: "workspaceMove", id: move.id }).move?.toWorkspaceId,
		).toBeNull();
	});

	it("keeps skipped chats and the source cursor across reopen", () => {
		const db = new Database(":memory:");
		const { ok } = newBook(db);
		const parent = begin(ok);
		const { moves } = ok({
			op: "attach",
			workspaceMoveId: parent.id,
			toWorkspaceId: "cloud",
			branch: "snapshot",
			chats: [{ ...chat("one"), sourceEpoch: "epoch", sourceSeq: 7 }],
			skippedCount: 3,
		});
		const read = newBook(db).ok;
		expect(
			read({
				op: "latestWorkspaceMove",
				workspaceId: "laptop",
				createdBy: "user-1",
			}).chats,
		).toEqual({ total: 1, skipped: 3, ready: 0, failed: 0 });
		if (!moves[0]) throw new Error("move missing");
		expect(read({ op: "chatMove", id: moves[0].id }).move).toMatchObject({
			sourceEpoch: "epoch",
			sourceSeq: 7,
		});
		db.close();
	});

	it("refuses a second move out of a workspace while one is in flight", () => {
		const { book, ok } = newBook();
		begin(ok);
		expect(
			book.apply({
				op: "begin",
				createdBy: "user-1",
				fromWorkspaceId: "laptop",
				fromHostId: null,
				toHostId: null,
			}),
		).toEqual({
			ok: false,
			code: "conflict",
			message: "This workspace is already moving",
		});
	});

	it("refuses to move a workspace while chats are still moving into it", () => {
		const { book, ok } = newBook();
		const parent = begin(ok);
		ok({
			op: "attach",
			workspaceMoveId: parent.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a")],
		});
		expect(
			book.apply({
				op: "begin",
				createdBy: "user-1",
				fromWorkspaceId: "cloud",
				fromHostId: null,
				toHostId: "host-2",
			}),
		).toEqual({
			ok: false,
			code: "conflict",
			message: "Chats are still moving into this workspace",
		});
	});

	it("ends an abandoned move with a destination only when asked, and leaves a switching chat to finish", () => {
		const { ok } = newBook();
		const parent = begin(ok);
		const [waiting, switching] = ok({
			op: "attach",
			workspaceMoveId: parent.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a"), chat("b")],
		}).moves;
		ok({ op: "claim", id: switching?.id as string, attempt: "job" });
		ok({ op: "switching", id: switching?.id as string, attempt: "job" });

		ok({ op: "abandon", workspaceMoveId: parent.id, error: "stale cancel" });
		expect(ok({ op: "workspaceMove", id: parent.id }).move?.status).toBe(
			"moving",
		);

		expect(
			ok({
				op: "abandon",
				workspaceMoveId: parent.id,
				error: "gone",
				withDestination: true,
			}).movedSessionIds,
		).toEqual(["b"]);
		expect(ok({ op: "chatMove", id: waiting?.id as string }).move?.status).toBe(
			"failed",
		);
		ok({ op: "finish", id: switching?.id as string, attempt: "job" });
		expect(ok({ op: "workspaceMove", id: parent.id }).move?.status).toBe(
			"partial",
		);
	});

	it("retries a chat unless it moved again in a later move", () => {
		const { book, ok } = newBook();
		const first = begin(ok);
		expect(
			book.apply({ op: "retry", workspaceMoveId: first.id, chat: chat("a") }),
		).toMatchObject({ ok: false, code: "precondition" });
		const [a] = ok({
			op: "attach",
			workspaceMoveId: first.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a")],
		}).moves;
		ok({ op: "fail", id: a?.id as string, error: "no bundle" });

		const cancelled = begin(ok);
		ok({ op: "abandon", workspaceMoveId: cancelled.id, error: "cancelled" });
		const retried = ok({
			op: "retry",
			workspaceMoveId: first.id,
			chat: chat("a"),
		}).move;
		ok({ op: "fail", id: retried.id, error: "no bundle" });

		const second = begin(ok);
		const [again] = ok({
			op: "attach",
			workspaceMoveId: second.id,
			toWorkspaceId: "cloud-2",
			branch: "move/2",
			chats: [chat("a")],
		}).moves;
		ok({ op: "fail", id: again?.id as string, error: "no bundle" });
		expect(
			book.apply({ op: "retry", workspaceMoveId: first.id, chat: chat("a") }),
		).toMatchObject({ ok: false, code: "precondition" });
	});

	it("lets a caller holding a copy claimed without an attempt finish or fail it", () => {
		const { ok } = newBook();
		const parent = begin(ok);
		const [a, b] = ok({
			op: "attach",
			workspaceMoveId: parent.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a"), chat("b")],
		}).moves;
		ok({ op: "claim", id: a?.id as string });
		ok({ op: "claim", id: b?.id as string });
		expect(
			ok({ op: "switching", id: a?.id as string, attempt: "new" }).switching,
		).toBe(true);
		expect(
			ok({ op: "finish", id: a?.id as string, attempt: "new" }).finished,
		).toBe(true);
		expect(
			ok({ op: "failAttempt", id: b?.id as string, attempt: "new", error: "x" })
				.failed,
		).toBe(false);
		expect(
			ok({
				op: "failAttempt",
				id: b?.id as string,
				attempt: "new",
				error: "x",
				orUnowned: true,
			}).failed,
		).toBe(true);
	});

	it("lets only the attempt that holds a copy finish or fail it, and hands a quiet copy over", () => {
		const { clock, ok } = newBook();
		const parent = begin(ok);
		const [move] = ok({
			op: "attach",
			workspaceMoveId: parent.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a")],
		}).moves;
		const id = move?.id as string;
		expect(
			ok({ op: "failAttempt", id, attempt: "first", error: "lost" }).failed,
		).toBe(false);
		expect(ok({ op: "chatMove", id }).move?.status).toBe("pending");

		expect(ok({ op: "claim", id, attempt: "first" }).move?.id).toBe(id);
		expect(ok({ op: "claim", id, attempt: "first" }).move?.id).toBe(id);
		expect(ok({ op: "claim", id, attempt: "second" }).move).toBeNull();
		expect(ok({ op: "claim", id }).move).toBeNull();

		clock.now += CLAIM_LEASE_MS + 1;
		expect(ok({ op: "claim", id, attempt: "second" }).move?.id).toBe(id);
		expect(ok({ op: "finish", id, attempt: "first" }).finished).toBe(false);
		expect(
			ok({ op: "failAttempt", id, attempt: "first", error: "late" }).failed,
		).toBe(false);
		expect(ok({ op: "finish", id, attempt: "second" }).finished).toBe(true);
		expect(ok({ op: "workspaceMove", id: parent.id }).move?.status).toBe(
			"ready",
		);
	});

	it("records a switched chat as ready even after the sweep failed its quiet move", () => {
		const { clock, ok } = newBook();
		const parent = begin(ok);
		const [move] = ok({
			op: "attach",
			workspaceMoveId: parent.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a")],
		}).moves;
		const id = move?.id as string;
		ok({ op: "claim", id, attempt: "first" });
		expect(ok({ op: "switching", id, attempt: "other" }).switching).toBe(false);
		expect(ok({ op: "switching", id, attempt: "first" }).switching).toBe(true);
		expect(ok({ op: "chatMove", id }).move?.status).toBe("restoring");

		clock.now += STALE_MOVE_MS + 1;
		expect(ok({ op: "chatMove", id }).move?.status).toBe("failed");
		expect(ok({ op: "reconcile", id }).ready).toBe(true);
		expect(ok({ op: "chatMove", id }).move).toMatchObject({
			status: "ready",
			error: null,
		});
		expect(ok({ op: "workspaceMove", id: parent.id }).move?.status).toBe(
			"ready",
		);
	});

	it("reconciles only the chat's newest move", () => {
		const { ok } = newBook();
		const first = begin(ok);
		const [old] = ok({
			op: "attach",
			workspaceMoveId: first.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a")],
		}).moves;
		ok({ op: "fail", id: old?.id as string, error: "no bundle" });
		const retried = ok({
			op: "retry",
			workspaceMoveId: first.id,
			chat: chat("a"),
		}).move;
		ok({ op: "fail", id: retried.id, error: "no bundle" });
		expect(ok({ op: "reconcile", id: old?.id as string }).ready).toBe(false);
		expect(ok({ op: "reconcile", id: retried.id }).ready).toBe(true);
	});

	it("records that a move takes chats only, and reads a book written before that as a move of the workspace", () => {
		const db = new Database(":memory:");
		db.run(`CREATE TABLE workspace_moves (
			id TEXT PRIMARY KEY, created_by TEXT NOT NULL, from_workspace_id TEXT NOT NULL,
			from_host_id TEXT, to_workspace_id TEXT, to_host_id TEXT, branch TEXT, status TEXT NOT NULL,
			error TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, finished_at INTEGER
		)`);
		db.run(`INSERT INTO workspace_moves (id, created_by, from_workspace_id, status, created_at, updated_at)
			VALUES ('old', 'user', 'ws-old', 'ready', 1, 1)`);
		const { ok } = newBook(db);

		expect(ok({ op: "workspaceMove", id: "old" }).move?.chatsOnly).toBe(false);
		const { move } = ok({
			op: "begin",
			createdBy: "user",
			fromWorkspaceId: "ws-1",
			fromHostId: "laptop",
			toHostId: "laptop",
			chatsOnly: true,
		});
		expect(move.chatsOnly).toBe(true);
	});

	it("adds the attempt column to a book written before it existed", () => {
		const db = new Database(":memory:");
		db.run(`CREATE TABLE chat_moves (
			id TEXT PRIMARY KEY, workspace_move_id TEXT NOT NULL, session_id TEXT NOT NULL,
			created_by TEXT NOT NULL, from_workspace_id TEXT, from_host_id TEXT,
			to_workspace_id TEXT NOT NULL, to_host_id TEXT, source_turn_seq INTEGER,
			transcript_id TEXT NOT NULL, harness_session_id TEXT NOT NULL, status TEXT NOT NULL,
			error TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, finished_at INTEGER
		)`);
		const { ok } = newBook(db);
		const parent = begin(ok);
		const [move] = ok({
			op: "attach",
			workspaceMoveId: parent.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a")],
		}).moves;
		expect(
			ok({ op: "claim", id: move?.id as string, attempt: "first" }).move,
		).not.toBeNull();
	});

	it("settles a workspace move from the newest attempt of each chat", () => {
		const { ok } = newBook();
		const parent = begin(ok);
		const [a, b] = ok({
			op: "attach",
			workspaceMoveId: parent.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a"), chat("b")],
		}).moves;
		ok({ op: "claim", id: a?.id as string });
		ok({ op: "finish", id: a?.id as string });
		ok({ op: "fail", id: b?.id as string, error: "no bundle" });
		expect(ok({ op: "workspaceMove", id: parent.id }).move?.status).toBe(
			"partial",
		);

		const retried = ok({
			op: "retry",
			workspaceMoveId: parent.id,
			chat: chat("b"),
		}).move;
		expect(ok({ op: "workspaceMove", id: parent.id }).move?.status).toBe(
			"moving",
		);
		ok({ op: "claim", id: retried.id });
		ok({ op: "finish", id: retried.id });
		const latest = ok({
			op: "latestWorkspaceMove",
			workspaceId: "cloud",
			createdBy: "user-1",
		});
		expect(latest.move?.status).toBe("ready");
		expect(latest.chats).toEqual({ total: 2, ready: 2, failed: 0 });
	});

	it("rolls back an attach when one of its chats is already moving", () => {
		const { book, ok } = newBook();
		const first = begin(ok);
		ok({
			op: "attach",
			workspaceMoveId: first.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a")],
		});
		const other = ok({
			op: "begin",
			createdBy: "user-1",
			fromWorkspaceId: "desk",
			fromHostId: null,
			toHostId: null,
		}).move;
		expect(
			book.apply({
				op: "attach",
				workspaceMoveId: other.id,
				toWorkspaceId: "cloud-2",
				branch: "move/2",
				chats: [chat("a")],
			}),
		).toMatchObject({ ok: false, code: "conflict" });
		expect(ok({ op: "workspaceMove", id: other.id }).move).toMatchObject({
			status: "pending",
			toWorkspaceId: null,
		});
	});

	it("fails moves that stopped answering and says when the next one goes stale", () => {
		const { book, clock, ok } = newBook();
		const parent = begin(ok);
		const [move] = ok({
			op: "attach",
			workspaceMoveId: parent.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a")],
		}).moves;
		expect(book.nextStaleAt()).toBe(clock.now + STALE_MOVE_MS);

		clock.now += STALE_MOVE_MS + 1;
		book.sweep();
		expect(ok({ op: "chatMove", id: move?.id as string }).move).toMatchObject({
			status: "failed",
			error: "The move stopped answering",
		});
		expect(ok({ op: "workspaceMove", id: parent.id }).move?.status).toBe(
			"failed",
		);
		expect(book.nextStaleAt()).toBeNull();
	});

	it("ages a chat waiting its turn by its workspace move, so the next stale time is never past", () => {
		const { book, clock, ok } = newBook();
		const parent = begin(ok);
		const [first] = ok({
			op: "attach",
			workspaceMoveId: parent.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a"), chat("b")],
		}).moves;
		clock.now += STALE_MOVE_MS / 2;
		ok({ op: "claim", id: first?.id as string });
		clock.now += STALE_MOVE_MS / 2 + 1;
		book.sweep();
		expect(book.nextStaleAt()).toBeGreaterThan(clock.now);
	});

	it("keeps a move that is still being worked on from going stale", () => {
		const { book, clock, ok } = newBook();
		const parent = begin(ok);
		clock.now += STALE_MOVE_MS - 1;
		expect(ok({ op: "touchWorkspaceMove", id: parent.id }).alive).toBe(true);
		const [move] = ok({
			op: "attach",
			workspaceMoveId: parent.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a")],
		}).moves;
		const id = move?.id as string;
		ok({ op: "claim", id });
		clock.now += STALE_MOVE_MS - 1;
		expect(ok({ op: "touchChatMove", id }).alive).toBe(true);
		clock.now += STALE_MOVE_MS - 1;
		book.sweep();
		expect(ok({ op: "chatMove", id }).move?.status).toBe("copying");
		clock.now += STALE_MOVE_MS;
		expect(ok({ op: "touchChatMove", id }).alive).toBe(false);
	});

	it("fails a ready move only when asked to", () => {
		const { ok } = newBook();
		const parent = begin(ok);
		const [move] = ok({
			op: "attach",
			workspaceMoveId: parent.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a")],
		}).moves;
		const id = move?.id as string;
		ok({ op: "claim", id });
		ok({ op: "finish", id });
		ok({ op: "fail", id, error: "late" });
		expect(ok({ op: "chatMove", id }).move?.status).toBe("ready");
		ok({ op: "fail", id, error: "switch failed", evenIfReady: true });
		expect(ok({ op: "chatMove", id }).move?.status).toBe("failed");
		expect(ok({ op: "workspaceMove", id: parent.id }).move).toMatchObject({
			status: "failed",
			error: "switch failed",
		});
	});

	it("includes claimed chats only when the destination requests in-flight moves", () => {
		const { ok } = newBook();
		const [copying, pending] = ok({
			op: "attach",
			workspaceMoveId: begin(ok).id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [chat("a"), chat("b")],
		}).moves;
		if (!copying || !pending) throw new Error("Missing test moves");
		ok({ op: "claim", id: copying.id });
		const lookup = { op: "pendingInto", toWorkspaceId: "cloud" } as const;
		expect(ok(lookup).ids).toEqual([pending.id]);
		expect(ok({ ...lookup, includeInFlight: true }).ids).toEqual([
			copying.id,
			pending.id,
		]);
	});

	it("ends the moves into a destination that will never answer", () => {
		const { ok } = newBook();
		const empty = begin(ok);
		ok({
			op: "attach",
			workspaceMoveId: empty.id,
			toWorkspaceId: "cloud",
			branch: "move/1",
			chats: [],
		});
		expect(ok({ op: "pendingInto", toWorkspaceId: "cloud" }).ids).toEqual([]);
		expect(
			ok({ op: "pendingInto", toWorkspaceId: "cloud", includeInFlight: true })
				.emptyWorkspaceMoveIds,
		).toEqual([empty.id]);
		ok({ op: "failInto", toWorkspaceId: "cloud", error: "gone" });
		expect(ok({ op: "workspaceMove", id: empty.id }).move).toMatchObject({
			status: "failed",
			error: "gone",
		});
	});

	it("lists the moves still waiting for a computer, oldest first, per person", () => {
		const { ok } = newBook();
		const parent = begin(ok);
		const toLaptop = (sessionId: string, createdBy = "user-1") => ({
			...chat(sessionId),
			createdBy,
			toHostId: "laptop-host",
		});
		const [first, second] = ok({
			op: "attach",
			workspaceMoveId: parent.id,
			toWorkspaceId: "laptop-2",
			branch: "move/1",
			chats: [toLaptop("a"), toLaptop("b"), toLaptop("c", "user-2")],
		}).moves;
		ok({ op: "claim", id: first?.id ?? "" });
		ok({ op: "finish", id: first?.id ?? "" });
		expect(
			ok({ op: "waitingOnHost", toHostId: "laptop-host", createdBy: "user-1" })
				.ids,
		).toEqual([second?.id ?? ""]);
	});

	it("shows the newest move to anyone when asked without a person", () => {
		const { ok } = newBook();
		const parent = begin(ok);
		expect(
			ok({
				op: "latestWorkspaceMove",
				workspaceId: "laptop",
				createdBy: "user-2",
			}).move,
		).toBeNull();
		expect(
			ok({ op: "latestWorkspaceMove", workspaceId: "laptop", createdBy: null })
				.move?.id,
		).toBe(parent.id);
	});
});
