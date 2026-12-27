import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { MoveBook, type MoveBookRequest } from "@superset/shared/move-book";
import { stub } from "../../../../../test/stub";
import { callMoves } from "../../../../lib/moves";
import { failChatMovesTo } from "./failChatMovesTo";

const workspace = {
	id: "cloud",
	organizationId: "org",
	providerSandboxId: "box-1",
};
let sqlite: Database;
let book: MoveBook;
afterEach(() => sqlite.close());
beforeEach(() => {
	sqlite = new Database(":memory:");
	book = new MoveBook(
		{
			exec(query, ...bindings) {
				const rows = sqlite.query(query).all(...(bindings as never[]));
				return { toArray: () => rows as never[] };
			},
		},
		(fn) => sqlite.transaction(fn)(),
		"org",
		() => 1000,
	);
});
let current: { status: string; providerSandboxId: string };
let beforeDelivery: (request: MoveBookRequest) => Promise<void>;
stub(db.query.cloudWorkspaces, { findFirst: async () => current });
stub(globalThis, {
	fetch: async (_url: string, init: RequestInit) => {
		const request = JSON.parse(String(init.body)) as MoveBookRequest;
		await beforeDelivery(request);
		return Response.json(book.apply(request));
	},
});
beforeEach(() => {
	current = { status: "failed", providerSandboxId: "box-1" };
	beforeDelivery = async () => {};
});

async function attach(fromWorkspaceId: string, empty = false) {
	const source = {
		createdBy: "user",
		fromWorkspaceId,
		fromHostId: "host",
		toHostId: null,
	};
	const { move } = await callMoves("org", { op: "begin", ...source });
	const { moves } = await callMoves("org", {
		op: "attach",
		workspaceMoveId: move.id,
		toWorkspaceId: "cloud",
		branch: "move",
		chats: empty
			? []
			: [
					{
						...source,
						sessionId: fromWorkspaceId,
						toWorkspaceId: "cloud",
						sourceTurnSeq: null,
						transcriptId: "transcript",
						harnessSessionId: "harness",
					},
				],
	});
	return { parent: move.id, id: moves[0]?.id };
}

async function status(id: string) {
	return (await callMoves("org", { op: "workspaceMove", id })).move?.status;
}

test("a delayed failure at MoveBook leaves moves added after undo alone", async () => {
	const old = await attach("old");
	const empty = await attach("empty", true);
	if (!old.id) throw new Error("missing chat");
	await callMoves("org", { op: "claim", id: old.id });
	let restored = "";
	let restoredEmpty = "";
	beforeDelivery = async (request) => {
		if (request.op === "pendingInto") return;
		beforeDelivery = async () => {};
		current = { status: "awake", providerSandboxId: "box-2" };
		restored = (await attach("new")).parent;
		restoredEmpty = (await attach("new-empty", true)).parent;
	};
	await failChatMovesTo(workspace, "failed");
	expect(await status(old.parent)).toBe("failed");
	expect(await status(empty.parent)).toBe("failed");
	expect(await status(restored)).toBe("moving");
	expect(await status(restoredEmpty)).toBe("pending");
});

test("undo before the move lookup lands protects new moves on the same box", async () => {
	let restored = "";
	beforeDelivery = async () => {
		beforeDelivery = async () => {};
		current = { status: "awake", providerSandboxId: "box-1" };
		restored = (await attach("restored")).parent;
	};
	await failChatMovesTo(workspace, "failed");
	expect(await status(restored)).toBe("moving");
});

test("a retry of the same chat survives a delayed failure of its previous move", async () => {
	const old = await attach("retry");
	if (!old.id) throw new Error("missing chat");
	const { move } = await callMoves("org", { op: "chatMove", id: old.id });
	if (!move) throw new Error("missing move");
	beforeDelivery = async (request) => {
		if (request.op !== "fail") return;
		beforeDelivery = async () => {};
		await callMoves("org", { op: "fail", id: move.id, error: "prior failure" });
		await callMoves("org", {
			op: "retry",
			workspaceMoveId: old.parent,
			chat: move,
		});
	};
	await failChatMovesTo(workspace, "failed");
	expect(await status(old.parent)).toBe("moving");
});

test("an older move store returning only pending IDs still fails those moves", async () => {
	const pending = await attach("legacy");
	beforeDelivery = async (request) => {
		if (request.op === "pendingInto") delete request.includeInFlight;
	};
	await failChatMovesTo(workspace, "failed");
	expect(await status(pending.parent)).toBe("failed");
});
