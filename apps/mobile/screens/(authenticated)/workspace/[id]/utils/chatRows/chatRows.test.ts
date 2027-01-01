import { describe, expect, test } from "bun:test";
import {
	deriveTimeline,
	type OutboxEntry,
	type StoredItem,
	type TurnGroup,
} from "@superset/chat/core";
import type { Item, Turn, TurnError } from "@superset/chat/protocol";
import { chatRows, groupActivity, groupPositions } from "./chatRows";

const LIVE = { awaitingBackground: false, live: true };

const turn = (id: string, status: "running" | "completed") => ({
	id,
	status,
	startedAtMs: 1,
});

const user = (id: string, clientId: string) => ({
	id,
	kind: "user_message" as const,
	clientId,
	content: [{ type: "text" as const, text: "hi" }],
	startedAtMs: 1,
});

const outbox = (clientId: string): OutboxEntry => ({
	commandId: `c-${clientId}`,
	clientId,
	content: [{ type: "text", text: "hi" }],
	state: "inflight",
	attempts: 1,
	lastError: null,
});

describe("chatRows", () => {
	test("the working line says whether the turn works, waits on the user or on background work", () => {
		const working = (
			questions: boolean[],
			awaitingBackground = false,
			live = true,
		) => {
			const row = chatRows(
				[
					{
						turn: turn("t1", "running"),
						turnId: "t1",
						entries: questions.map((nonBlocking, index) => ({
							kind: "item" as const,
							item: {
								kind: "approval_request",
								id: `q${index}`,
								targetItemId: null,
								title: "Name?",
								status: "pending",
								startedAtMs: 2,
								form: { message: "Name?", fields: [], nonBlocking },
							},
						})),
					},
				],
				[],
				{ awaitingBackground, live },
			).at(-1);
			return row?.kind === "working" ? row.working : null;
		};
		const state = (phase: string, inputRequested = false, live = true) => ({
			startedAtMs: 1,
			live,
			phase,
			inputRequested,
		});
		expect(working([])).toEqual(state("working"));
		expect(working([true])).toEqual(state("working", true));
		expect(working([false, true])).toEqual(state("input"));
		expect(working([], true)).toEqual(state("background"));
		expect(working([false], true)).toEqual(state("input"));
		expect(working([], false, false)).toEqual(state("working", false, false));
	});

	test("a finished turn ends with how long it took", () => {
		const end = (over: Partial<Turn>) =>
			chatRows(
				[
					{
						turn: { ...turn("t1", "completed"), ...over },
						turnId: "t1",
						entries: [],
					},
				],
				[],
				LIVE,
			);
		expect(end({ completedAtMs: 8001 })).toEqual([
			{ kind: "turn_end", key: "end:t1", durationMs: 8000, stopped: false },
		]);
		expect(end({ completedAtMs: 900 })).toEqual([]);
		expect(end({})).toEqual([]);
		expect(
			end({
				status: "failed",
				completedAtMs: 8001,
				error: { message: "Internal error" },
			}).map((row) => row.kind),
		).toEqual(["turn_end", "turn_status"]);
	});

	test("an echoed prompt replaces its outbox bubble under the same key", () => {
		const groups: TurnGroup[] = [
			{
				turn: turn("t1", "completed"),
				turnId: "t1",
				entries: [{ kind: "item", item: user("u1", "client-1") }],
			},
		];
		const rows = chatRows(
			groups,
			[outbox("client-1"), outbox("client-2")],
			LIVE,
		);
		expect(rows.map((row) => [row.kind, row.key])).toEqual([
			["item", "client-1"],
			["outbox", "client-2"],
		]);
	});

	test("prompts that share a client id still get distinct keys", () => {
		const groups: TurnGroup[] = [
			{
				turn: turn("t1", "completed"),
				turnId: "t1",
				entries: [{ kind: "item", item: user("u1", "shared") }],
			},
			{
				turn: turn("t2", "completed"),
				turnId: "t2",
				entries: [{ kind: "item", item: user("u2", "shared") }],
			},
		];
		expect(chatRows(groups, [], LIVE).map((row) => row.key)).toEqual([
			"shared",
			"u2",
		]);
	});

	test("a running turn with nothing live ends with a working line", () => {
		const groups: TurnGroup[] = [
			{
				turn: turn("t1", "running"),
				turnId: "t1",
				entries: [{ kind: "item", item: user("u1", "client-1") }],
			},
		];
		expect(chatRows(groups, [], LIVE).at(-1)?.kind).toBe("working");
	});

	test("a streaming reply keeps the working line under it until the turn ends", () => {
		const reply = {
			id: "a1",
			kind: "agent_message",
			text: "Hi",
			startedAtMs: 1,
		};
		const groups = [
			{
				turn: turn("t1", "running"),
				turnId: "t1",
				entries: [{ kind: "item", item: reply }],
			},
		] as unknown as TurnGroup[];
		expect(chatRows(groups, [], LIVE).map((row) => row.kind)).toEqual([
			"item",
			"working",
		]);
	});

	test("a stop recorded in the agent's history is a stopped line where it happened", () => {
		const groups: TurnGroup[] = [
			{
				turn: turn("t1", "completed"),
				turnId: "t1",
				entries: [
					{
						kind: "user_stop",
						item: {
							id: "s1",
							kind: "user_message",
							startedAtMs: 1,
							content: [
								{ type: "text", text: "[Request interrupted by user]" },
							],
						},
						stop: "response",
					},
					{ kind: "item", item: user("u1", "client-1") },
				],
			},
		];
		expect(
			chatRows(groups, [], LIVE).map((row) => [row.kind, row.key]),
		).toEqual([
			["turn_status", "stop:s1"],
			["item", "client-1"],
		]);
	});

	test("a stopped turn whose stop the agent recorded says so once", () => {
		const groups = (completedAtMs?: number): TurnGroup[] => [
			{
				turn: {
					id: "t1",
					status: "interrupted",
					startedAtMs: 1,
					completedAtMs,
				},
				turnId: "t1",
				entries: [
					{ kind: "item", item: user("u1", "client-1") },
					{
						kind: "user_stop",
						item: {
							id: "s1",
							kind: "user_message",
							startedAtMs: 2,
							content: [
								{ type: "text", text: "[Request interrupted by user]" },
							],
						},
						stop: "response",
					},
				],
			},
		];
		const kinds = (completedAtMs?: number) =>
			chatRows(groups(completedAtMs), [], LIVE).map((row) => row.kind);
		expect(kinds()).toEqual(["item", "turn_status"]);
		expect(kinds(8001)).toEqual(["item", "turn_end"]);
	});
});

describe("a turn that ended without the user", () => {
	const notice = (text: string) => ({
		kind: "item" as const,
		item: {
			id: "n1",
			kind: "notice" as const,
			noticeKind: "error" as const,
			text,
			startedAtMs: 2,
		},
	});

	test("a new turn clears the sign-in failure and its repeated notice", () => {
		const error = { kind: "auth" as const, message: "Authentication required" };
		const failed: TurnGroup = {
			turn: { id: "t1", status: "failed", startedAtMs: 1, error },
			turnId: "t1",
			entries: [notice(error.message)],
		};
		expect(chatRows([failed], [], LIVE).map((row) => row.kind)).toEqual([
			"turn_status",
		]);
		const retry: TurnGroup = {
			turn: turn("t2", "completed"),
			turnId: "t2",
			entries: [{ kind: "item", item: user("u2", "client-2") }],
		};
		expect(chatRows([failed, retry], [], LIVE).map((row) => row.kind)).toEqual([
			"item",
		]);
	});

	test("a turn Paradev's shutdown paused reads as paused, once, without the red notice or a duration", () => {
		const groups: TurnGroup[] = [
			{
				turn: {
					id: "t1",
					status: "interrupted",
					startedAtMs: 1,
					completedAtMs: 36_120_001,
					error: {
						message: "Commands the agent was running were stopped.",
						kind: "host_stopped",
					},
				},
				turnId: "t1",
				entries: [
					{ kind: "item", item: user("u1", "client-1") },
					notice("Commands the agent was running were stopped."),
				],
			},
		];
		expect(
			chatRows(groups, [], LIVE).map((row) =>
				row.kind === "turn_status" ? row.status : row.kind,
			),
		).toEqual(["item", "paused"]);
	});

	test("a spend limit reads as stopped by the usage limit, also from hosts that send it as unknown", () => {
		const limit =
			"Internal error: You've hit your org's monthly spend limit · ask your admin to raise it at https://claude.ai/admin-settings/usage · your session limit resets 4:30am (UTC)";
		const statusOf = (error: TurnError) =>
			chatRows(
				[
					{
						turn: { id: "t1", status: "failed", startedAtMs: 1, error },
						turnId: "t1",
						entries: [notice(error.message)],
					},
				],
				[],
				LIVE,
			).map((row) => (row.kind === "turn_status" ? row.status : row.kind));

		expect(statusOf({ message: limit, kind: "usage_limit" })).toEqual([
			"limited",
		]);
		expect(statusOf({ message: limit, kind: "unknown" })).toEqual(["limited"]);
		expect(statusOf({ message: limit })).toEqual(["limited"]);
		expect(statusOf({ message: limit, kind: "auth" })).toEqual(["failed"]);
		expect(
			statusOf({ message: "not-a-model", kind: "model_unavailable" }),
		).toEqual(["model_unavailable"]);
		expect(statusOf({ message: "Internal error", kind: "unknown" })).toEqual([
			"failed",
		]);
	});

	test("a failed turn's notice folds into its status line, keeping the detail", () => {
		const groups: TurnGroup[] = [
			{
				turn: {
					id: "t1",
					status: "failed",
					startedAtMs: 1,
					error: { message: "The agent exited", kind: "crashed" },
				},
				turnId: "t1",
				entries: [notice("The agent exited\nexit code 1")],
			},
		];
		expect(chatRows(groups, [], LIVE)).toEqual([
			{
				kind: "turn_status",
				key: "status:t1",
				status: "failed",
				message: "The agent exited\nexit code 1",
			},
		]);
	});
});

describe("groupPositions", () => {
	test("consecutive rows from one side join, and system rows break the run", () => {
		const groups: TurnGroup[] = [
			{
				turnId: "t1",
				turn: turn("t1", "completed"),
				entries: [
					{ kind: "item", item: user("u1", "c1") },
					{ kind: "item", item: user("u2", "c2") },
					{
						kind: "item",
						item: {
							id: "a1",
							kind: "agent_message",
							text: "a",
							startedAtMs: 1,
						},
					},
					{
						kind: "item",
						item: {
							id: "n1",
							kind: "notice",
							noticeKind: "info",
							text: "n",
							startedAtMs: 1,
						},
					},
					{
						kind: "item",
						item: {
							id: "a2",
							kind: "agent_message",
							text: "b",
							startedAtMs: 1,
						},
					},
				],
			} as unknown as TurnGroup,
		];
		expect(groupPositions(chatRows(groups, [], LIVE))).toEqual([
			"first",
			"last",
			"single",
			"single",
			"single",
		]);
	});
});

describe("groupActivity", () => {
	const reasoning = (id: string) => ({
		kind: "item" as const,
		key: id,
		item: { id, kind: "reasoning", startedAtMs: 1, completedAtMs: 2 },
	});
	const message = (id: string) => ({
		kind: "item" as const,
		key: id,
		item: { id, kind: "agent_message", text: "", startedAtMs: 1 },
	});
	const prompt = (id: string) => ({
		kind: "item" as const,
		key: id,
		item: { id, kind: "user_message" },
	});
	const keys = (rows: unknown[]) =>
		groupActivity(rows as Parameters<typeof groupActivity>[0]).map(
			(row) => row.key,
		);

	test("the work before the latest message folds into one row, the steps after it into another", () => {
		expect(
			keys([
				prompt("u1"),
				reasoning("r1"),
				{ kind: "tool_run", key: "t1", items: [] },
				message("m1"),
				reasoning("r2"),
				message("m2"),
				reasoning("r3"),
				prompt("u2"),
				message("m3"),
			]),
		).toEqual(["u1", "activity:r1", "m2", "activity:r3", "u2", "m3"]);
	});

	test("a live step takes the working line, and a waiting turn keeps its own", () => {
		const live = {
			kind: "item" as const,
			key: "tool",
			item: { id: "tool", kind: "tool_call", status: "running" },
		};
		const working = (phase: string) => ({
			kind: "working" as const,
			key: "working",
			working: { startedAtMs: 1, live: true, phase, inputRequested: false },
		});
		expect(keys([live, working("working")])).toEqual(["activity:tool"]);
		expect(keys([live, working("background")])).toEqual([
			"activity:tool",
			"working",
		]);
		expect(keys([reasoning("r1"), working("working")])).toEqual([
			"activity:r1",
			"working",
		]);
	});

	test("messages with no steps between them stay on screen", () => {
		expect(keys([message("m1"), message("m2")])).toEqual(["m1", "m2"]);
	});

	test("an approval knows when the row above shows its title", () => {
		const tool = (id: string) => ({ id, kind: "tool_call", title: id });
		const run = (...ids: string[]) => ({
			kind: "tool_run",
			key: ids[0],
			items: ids.map(tool),
		});
		const approval = {
			kind: "item",
			key: "approval",
			item: {
				id: "approval",
				kind: "approval_request",
				targetItemId: "t2",
				title: "t2",
			},
		};
		const titleAbove = (...above: unknown[]) => {
			const row = groupActivity([...above, approval] as Parameters<
				typeof groupActivity
			>[0]).at(-1);
			return row?.kind === "item" && row.titleAbove === true;
		};
		expect(titleAbove(run("t1", "t2"))).toBe(true);
		expect(titleAbove(run("t2"), reasoning("r1"))).toBe(true);
		expect(titleAbove(run("t2", "t3"))).toBe(false);
		expect(titleAbove(run("t2"), message("m1"))).toBe(false);
		expect(titleAbove(prompt("u1"))).toBe(false);
	});
});

describe("subagent approvals", () => {
	test("a pending approval from a subagent is a top-level row", () => {
		const items: Item[] = [
			{
				id: "subagent:c1",
				kind: "tool_call",
				title: "Explore",
				toolKind: "think",
				toolName: "subagent",
				status: "running",
				content: [],
				startedAtMs: 1,
				subagent: true,
			},
			{
				id: "approval:sub:c1:bash-1",
				kind: "approval_request",
				targetItemId: "sub:c1:bash-1",
				title: "Allow Bash?",
				status: "pending",
				startedAtMs: 2,
				parentItemId: "subagent:c1",
			},
		];
		const groups = deriveTimeline(
			{
				items: new Map<string, StoredItem>(
					items.map((item) => [item.id, { item, turnId: "t1" }]),
				),
				turns: new Map([["t1", turn("t1", "running")]]),
			},
			{ nestChildItems: true },
		);
		const rows = groupActivity(chatRows(groups, [], LIVE));
		expect(
			rows.some(
				(row) =>
					row.kind === "item" && row.item.id === "approval:sub:c1:bash-1",
			),
		).toBe(true);
	});
});
