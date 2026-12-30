import { describe, expect, test } from "bun:test";
import {
	collapseWorkLog,
	continuePrompt,
	deriveTimeline,
	emptySnapshot,
	type OutboxEntry,
	reduceMany,
	type TurnGroup,
} from "@superset/chat/core";
import type {
	ApprovalRequest,
	DurableEnvelope,
	Item,
	ToolCall,
	UserMessage,
} from "@superset/chat/protocol";
import { pageLinkFinder } from "../../../../../../utils/pageLinks";
import { transcriptRows } from "./transcriptRows";

const WEB_URL = "https://app.superset.sh";
const REPORT = `${WEB_URL}/page/quarterly-report-a3f9k`;
const find = pageLinkFinder(WEB_URL);

const prompt: UserMessage = {
	id: "item-1",
	kind: "user_message",
	clientId: "client-1",
	startedAtMs: 1,
	content: [{ type: "text", text: "hi" }],
};

const sending: OutboxEntry = {
	commandId: "command-1",
	clientId: "client-1",
	content: prompt.content,
	state: "inflight",
	attempts: 1,
	lastError: null,
};

function group(turnId: string, running: boolean): TurnGroup {
	return {
		turnId,
		turn: running ? { id: turnId, status: "running", startedAtMs: 2 } : null,
		entries: [{ kind: "item", item: prompt }],
	};
}

function publish(id: string, startedAtMs: number): ToolCall {
	return {
		id,
		kind: "tool_call",
		title: "superset pages publish report.html",
		toolKind: "execute",
		toolName: "execute",
		status: "completed",
		content: [{ type: "text", text: `Published ${REPORT}\n` }],
		startedAtMs,
	};
}

describe("transcriptRows", () => {
	test("a failed turn's error is said once, by the status row", () => {
		const message = "You've hit your usage limit.";
		const rows = transcriptRows(
			[
				{
					turnId: "turn-1",
					turn: {
						id: "turn-1",
						status: "failed",
						error: { message },
						startedAtMs: 2,
						completedAtMs: 3,
					},
					entries: [
						{ kind: "item", item: prompt },
						{
							kind: "item",
							item: {
								id: "notice-1",
								kind: "notice",
								noticeKind: "error",
								text: message,
								startedAtMs: 3,
							},
						},
						{
							kind: "item",
							item: {
								id: "notice-2",
								kind: "notice",
								noticeKind: "error",
								text: "Something else went wrong",
								startedAtMs: 3,
							},
						},
					],
				},
			],
			[],
			new Set(),
			find,
		);
		expect(rows.map((row) => row.kind)).toEqual([
			"item",
			"item",
			"working",
			"turn_status",
		]);
		expect(rows.at(-1)).toMatchObject({
			status: "failed",
			error: { message },
		});
	});

	test("a turn cut off when Paradev closed says why once, on its card", () => {
		const error = {
			message: "Commands the agent was running were stopped.",
			kind: "host_stopped" as const,
		};
		const rows = transcriptRows(
			[
				{
					turnId: "turn-1",
					turn: {
						id: "turn-1",
						status: "interrupted",
						error,
						startedAtMs: 3,
						completedAtMs: 3,
					},
					entries: [
						{
							kind: "item",
							item: {
								id: "notice-1",
								kind: "notice",
								noticeKind: "error",
								text: error.message,
								startedAtMs: 3,
							},
						},
					],
				},
			],
			[],
			new Set(),
			find,
		);
		expect(rows.some((row) => row.kind === "item")).toBe(false);
		expect(rows.at(-1)).toMatchObject({ kind: "turn_status", error });
	});

	test("a turn the user stopped says so once, on its clock", () => {
		const rows = transcriptRows(
			[
				{
					turnId: "turn-1",
					turn: {
						id: "turn-1",
						status: "interrupted",
						startedAtMs: 0,
						completedAtMs: 30_000,
					},
					entries: [{ kind: "item", item: prompt }],
				},
			],
			[],
			new Set(),
			find,
		);
		expect(rows.find((row) => row.kind === "working")).toMatchObject({
			stopped: true,
		});
		expect(rows.some((row) => row.kind === "turn_status")).toBe(false);
	});

	test("a quick stop the agent recorded says so once", () => {
		const stop = {
			id: "stop",
			kind: "user_message",
			startedAtMs: 100,
			content: [{ type: "text", text: "[Request interrupted by user]" }],
		} as UserMessage;
		const rows = transcriptRows(
			[
				{
					turnId: "turn-1",
					turn: {
						id: "turn-1",
						status: "interrupted",
						startedAtMs: 0,
						completedAtMs: 200,
					},
					entries: [
						{ kind: "item", item: prompt },
						{ kind: "user_stop", item: stop, stop: "response" },
					],
				},
			],
			[],
			new Set(),
			find,
		);
		expect(rows.filter((row) => row.kind === "turn_status")).toHaveLength(1);
	});

	test("a stop too quick for a clock still gets its line", () => {
		const rows = transcriptRows(
			[
				{
					turnId: "turn-1",
					turn: {
						id: "turn-1",
						status: "interrupted",
						startedAtMs: 0,
						completedAtMs: 200,
					},
					entries: [{ kind: "item", item: prompt }],
				},
			],
			[],
			new Set(),
			find,
		);
		expect(rows.at(-1)).toMatchObject({
			kind: "turn_status",
			status: "interrupted",
		});
	});

	test("an approval is after its target only when the target row is right above", () => {
		const approval: ApprovalRequest = {
			id: "approval:tool-1",
			kind: "approval_request",
			targetItemId: "tool-1",
			title: "superset pages publish report.html",
			status: "answered",
			startedAtMs: 6,
		};
		const between = {
			id: "a1",
			kind: "agent_message" as const,
			text: "ok",
			startedAtMs: 5,
		};
		const rowsFor = (entries: TurnGroup["entries"]) =>
			transcriptRows(
				[{ turnId: "t1", turn: null, entries }],
				[],
				new Set(),
				find,
			).find((row) => row.kind === "item" && row.item.id === approval.id);

		const adjacent = rowsFor([
			{ kind: "tool_run", items: [publish("tool-1", 4)] },
			{ kind: "item", item: approval },
		]);
		const separated = rowsFor([
			{ kind: "tool_run", items: [publish("tool-1", 4)] },
			{ kind: "item", item: between },
			{ kind: "item", item: approval },
		]);

		expect(adjacent).toMatchObject({ afterTarget: true });
		expect(separated).not.toHaveProperty("afterTarget");
	});

	test("a prompt keeps one key from sending, through its echo, into its turn", () => {
		const pending = transcriptRows([], [sending], new Set(), find);
		const echoed = transcriptRows(
			[group("minted", false)],
			[sending],
			new Set(),
			find,
		);
		const attributed = transcriptRows([group("t1", true)], [], new Set(), find);

		expect(pending.map((row) => row.key)).toEqual(["client-1"]);
		expect(echoed.map((row) => row.key)).toEqual(["client-1"]);
		expect(
			attributed.filter((row) => row.kind === "item").map((row) => row.key),
		).toEqual(["client-1"]);
	});

	test("the turn clock sits at the end of the turn, under the agent's work", () => {
		const turn: TurnGroup = {
			turnId: "t1",
			turn: { id: "t1", status: "running", startedAtMs: 2 },
			entries: [
				{ kind: "item", item: prompt },
				{
					kind: "item",
					item: { id: "a1", kind: "agent_message", text: "ok", startedAtMs: 3 },
				},
			],
		};
		const rows = transcriptRows([turn], [], new Set(), find);
		expect(rows.map((row) => row.kind)).toEqual(["item", "item", "working"]);
		expect(rows[0]?.groupStart).toBe(true);
	});

	test("only blocking requests pause the turn clock", () => {
		const approval: ApprovalRequest = {
			id: "ap1",
			kind: "approval_request",
			targetItemId: null,
			title: "Allow this tool call?",
			status: "pending",
			startedAtMs: 3,
		};
		const held = (...items: ApprovalRequest[]) =>
			transcriptRows(
				[
					{
						turnId: "t1",
						turn: { id: "t1", status: "running", startedAtMs: 2 },
						entries: [
							{ kind: "item", item: prompt },
							...items.map((item) => ({ kind: "item" as const, item })),
						],
					},
				],
				[],
				new Set(),
				find,
			).find((row) => row.kind === "working");
		const question = {
			...approval,
			id: "q1",
			form: { message: "Which color?", fields: [], nonBlocking: true },
		};
		expect(held(approval)).toMatchObject({
			running: true,
			inputState: "waiting",
		});
		expect(held(question)).toMatchObject({
			running: true,
			inputState: "requested",
		});
		expect(held(question, approval)?.inputState).toBe("waiting");
		const answered = held({ ...approval, status: "answered" });
		expect(answered?.running).toBe(true);
		expect(answered?.inputState).toBeUndefined();
	});

	test("a running turn with nothing in flight has been thinking since its last step ended", () => {
		const read = (status: ToolCall["status"]): ToolCall => ({
			id: "c1",
			kind: "tool_call",
			title: "Read src/cart.ts",
			toolKind: "read",
			toolName: "Read",
			status,
			content: [],
			startedAtMs: 3,
			...(status === "running" ? {} : { completedAtMs: 9 }),
		});
		const working = (status: ToolCall["status"]) =>
			transcriptRows(
				[
					{
						turnId: "t1",
						turn: { id: "t1", status: "running", startedAtMs: 2 },
						entries: [
							{ kind: "item", item: prompt },
							{ kind: "item", item: read(status) },
						],
					},
				],
				[],
				new Set(),
				find,
			).find((row) => row.kind === "working");
		expect(working("completed")).toMatchObject({ thinkingSinceMs: 9 });
		expect(working("running")).not.toHaveProperty("thinkingSinceMs");
	});

	test("thinking between tool calls folds into one run, and a lone call stays a row", () => {
		const thought = (id: string, startedAtMs: number) => ({
			id,
			kind: "reasoning" as const,
			text: "thinking",
			startedAtMs,
		});
		const steps = (items: Item[]) =>
			transcriptRows(
				[
					{
						turnId: "t1",
						turn: { id: "t1", status: "completed", startedAtMs: 1 },
						entries: collapseWorkLog(items),
					},
				],
				[],
				new Set(),
				find,
			).flatMap((row) =>
				row.kind === "tool_run"
					? [row.steps.map((step) => step.id).join(" ")]
					: row.kind === "item"
						? [row.item.id]
						: [],
			);

		expect(
			steps([
				thought("r1", 2),
				publish("b1", 3),
				thought("r2", 4),
				publish("b2", 5),
				thought("r3", 6),
			]),
		).toEqual(["r1", "b1 r2 b2 r3"]);
		expect(steps([publish("b1", 3)])).toEqual(["b1"]);
	});

	test("a tool run starts collapsed unless it waits on an approval", () => {
		const running = { id: "t1", status: "running" as const, startedAtMs: 2 };
		const collapsedFlags = (pendingApprovalTargets: ReadonlySet<string>) =>
			transcriptRows(
				[
					{
						turnId: "t1",
						turn: running,
						entries: [
							{
								kind: "tool_run",
								items: [
									{
										id: "b1",
										kind: "tool_call",
										title: "b1",
										toolKind: "execute",
										toolName: "Bash",
										status: "running",
										content: [],
										startedAtMs: 3,
									},
									publish("b2", 4),
								],
							},
						],
					},
				],
				[],
				pendingApprovalTargets,
				find,
			)
				.filter((row) => row.kind === "tool_run")
				.map((row) => row.kind === "tool_run" && row.defaultCollapsed);

		expect(collapsedFlags(new Set())).toEqual([true]);
		expect(collapsedFlags(new Set(["b1"]))).toEqual([false]);
	});

	test("only a running turn's last row, when it is a tool run, is active", () => {
		const activeFlags = (
			status: "running" | "completed",
			after: TurnGroup["entries"],
		) =>
			transcriptRows(
				[
					{
						turnId: "t1",
						turn: { id: "t1", status, startedAtMs: 2 },
						entries: [
							{ kind: "tool_run", items: [publish("b1", 3), publish("b2", 4)] },
							...after,
						],
					},
				],
				[],
				new Set(),
				find,
			)
				.filter((row) => row.kind === "tool_run")
				.map((row) => row.kind === "tool_run" && row.active === true);
		const reply: TurnGroup["entries"][number] = {
			kind: "item",
			item: {
				id: "a1",
				kind: "agent_message",
				text: "done",
				startedAtMs: 5,
			},
		};

		expect(activeFlags("running", [])).toEqual([true]);
		expect(activeFlags("completed", [])).toEqual([false]);
		expect(activeFlags("running", [reply])).toEqual([false]);
	});

	test("a settled turn shows a page its tool run printed and its reply did not link", () => {
		const turn = (status: "running" | "completed"): TurnGroup => ({
			turnId: "t1",
			turn: { id: "t1", status, startedAtMs: 2 },
			entries: [
				{ kind: "item", item: prompt },
				{ kind: "tool_run", items: [publish("c1", 3), publish("c2", 4)] },
				{
					kind: "item",
					item: {
						id: "a1",
						kind: "agent_message",
						text: "Published.",
						startedAtMs: 5,
					},
				},
			],
		});
		const pagesOf = (status: "running" | "completed") =>
			transcriptRows([turn(status)], [], new Set(), find).flatMap((row) =>
				row.kind === "tool_run" ? [row.pages] : [],
			);

		expect(pagesOf("running")).toEqual([undefined]);
		expect(pagesOf("completed")).toEqual([
			[{ slug: "quarterly-report-a3f9k", url: REPORT }],
		]);
	});

	test("a page the reply links is left to the reply, once", () => {
		const turn: TurnGroup = {
			turnId: "t1",
			turn: { id: "t1", status: "completed", startedAtMs: 2 },
			entries: [
				{ kind: "item", item: publish("c1", 3) },
				{
					kind: "item",
					item: {
						id: "a1",
						kind: "agent_message",
						text: `Here it is: ${REPORT}`,
						startedAtMs: 4,
					},
				},
				{
					kind: "item",
					item: {
						id: "a2",
						kind: "agent_message",
						text: `As I said, ${REPORT}`,
						startedAtMs: 5,
					},
				},
			],
		};
		const rows = transcriptRows([turn], [], new Set(), find);
		const byId = Object.fromEntries(
			rows.flatMap((row) => (row.kind === "item" ? [[row.item.id, row]] : [])),
		);
		expect(byId.c1).not.toHaveProperty("pages");
		expect(byId.a1).not.toHaveProperty("pagesShownEarlier");
		expect(byId.a2).toHaveProperty(
			"pagesShownEarlier",
			"quarterly-report-a3f9k",
		);
	});
});

test("a subagent's task call leaves its tool run", () => {
	const tool = (id: string): ToolCall => ({
		id,
		kind: "tool_call",
		title: id,
		toolKind: "read",
		toolName: "read",
		status: "completed",
		content: [],
		startedAtMs: 1,
	});
	const rows = transcriptRows(
		[
			{
				turnId: "t1",
				turn: null,
				entries: [
					{
						kind: "tool_run",
						items: [tool("r1"), tool("r2"), tool("task-1"), tool("r3")],
					},
				],
			},
		],
		[],
		new Set(),
		find,
		new Set(),
		(each) => each.id === "task-1",
	);
	expect(
		rows.map((row) =>
			row.kind === "tool_run"
				? row.items.map((each) => each.id)
				: row.kind === "item"
					? row.item.id
					: row.kind,
		),
	).toEqual([["r1", "r2"], "task-1", "r3"]);
});

test("a call shown on its own row says when no turn came after its turn", () => {
	const turn = (turnId: string): TurnGroup => ({
		...group(turnId, false),
		entries: [{ kind: "item", item: publish(`call-${turnId}`, 2) }],
	});
	const latest = (groups: TurnGroup[]) =>
		transcriptRows(groups, [], new Set(), find, new Set(), () => true).map(
			(row) => row.kind === "item" && row.latest === true,
		);
	expect(latest([turn("t1")])).toEqual([true]);
	expect(latest([turn("t1"), turn("t2")])).toEqual([false, true]);
});

test("a call is not the latest once the user sent a message later in its turn", () => {
	const later: UserMessage = { ...prompt, id: "item-2", clientId: "client-2" };
	const rows = transcriptRows(
		[
			{
				...group("t1", false),
				entries: [
					{ kind: "item", item: prompt },
					{ kind: "item", item: publish("before", 2) },
					{ kind: "item", item: later },
					{ kind: "item", item: publish("after", 3) },
				],
			},
		],
		[],
		new Set(),
		find,
		new Set(),
		() => true,
	);
	expect(
		rows.flatMap((row) =>
			row.kind === "item" && row.item.kind === "tool_call"
				? [[row.item.id, row.latest === true]]
				: [],
		),
	).toEqual([
		["before", false],
		["after", true],
	]);
});

test("a failed turn says its failure once, on the turn's own row, keeping the stderr an older host put only in the notice", () => {
	const notice = (id: string, text: string): Item => ({
		id,
		kind: "notice",
		noticeKind: "error",
		text,
		startedAtMs: 3,
	});
	const failed: TurnGroup = {
		turnId: "t1",
		turn: {
			id: "t1",
			status: "failed",
			error: { message: "acp agent exited (code 1)" },
			startedAtMs: 2,
			completedAtMs: 4,
		},
		entries: collapseWorkLog([
			prompt,
			notice("n1", "acp agent exited (code 1)\n\nSegmentation fault"),
			notice("n2", "Could not read report.pdf"),
		]),
	};
	const rows = transcriptRows([failed], [], new Set(), find);
	expect(
		rows.map((row) => (row.kind === "item" ? row.item.id : row.kind)),
	).toEqual(["item-1", "n2", "working", "turn_status"]);
	expect(rows.at(-1)).toMatchObject({
		kind: "turn_status",
		turnId: "t1",
		error: {
			message: "acp agent exited (code 1)",
			detail: "Segmentation fault",
		},
		latest: true,
	});
});

describe("the changed-files card", () => {
	const edit: ToolCall = {
		id: "edit-1",
		kind: "tool_call",
		title: "Edit /repo/a.ts",
		toolKind: "edit",
		toolName: "Edit",
		status: "completed",
		content: [{ type: "diff", path: "/repo/a.ts", oldText: "1", newText: "2" }],
		startedAtMs: 3,
	};
	const reply = {
		id: "reply-1",
		kind: "agent_message" as const,
		text: "Done.",
		startedAtMs: 4,
		completedAtMs: 5,
	};
	const later = publish("tool-later", 6);
	const turnGroup = (
		status: "running" | "completed" | "interrupted",
		tools: ToolCall[],
	): TurnGroup => ({
		turnId: "t1",
		turn: { id: "t1", status, startedAtMs: 2 },
		entries: [
			{ kind: "item", item: prompt },
			{ kind: "tool_run", items: tools },
			{ kind: "item", item: reply },
			{ kind: "tool_run", items: [later] },
		],
	});
	const kinds = (groups: TurnGroup[]) =>
		transcriptRows(groups, [], new Set(), find).map((row) =>
			row.kind === "item" ? row.item.id : row.kind,
		);

	test("sits right under the last reply of a settled turn that edited files", () => {
		expect(kinds([turnGroup("completed", [edit])])).toEqual([
			"item-1",
			"edit-1",
			"reply-1",
			"changed_files",
			"tool-later",
			"working",
		]);
		expect(kinds([turnGroup("interrupted", [edit])])).toContain(
			"changed_files",
		);
	});

	test("only the newest card offers Undo, and none while a turn runs", () => {
		const second = { ...turnGroup("completed", [edit]), turnId: "t2" };
		const newest = (groups: TurnGroup[]) =>
			transcriptRows(groups, [], new Set(), find).flatMap((row) =>
				row.kind === "changed_files" ? [[row.turnId, row.newest === true]] : [],
			);

		expect(newest([turnGroup("completed", [edit]), second])).toEqual([
			["t1", false],
			["t2", true],
		]);
		expect(
			newest([
				turnGroup("completed", [edit]),
				{ ...turnGroup("running", [edit]), turnId: "t3" },
			]),
		).toEqual([["t1", false]]);
	});

	test("waits for the turn to settle, and for an edit or a command that may have made one", () => {
		const readOnly = (status: "completed" | "running"): TurnGroup => ({
			turnId: "t2",
			turn: { id: "t2", status, startedAtMs: 2 },
			entries: [
				{ kind: "item", item: prompt },
				{ kind: "tool_run", items: [{ ...edit, status: "failed" }] },
				{ kind: "item", item: reply },
			],
		});

		expect(kinds([turnGroup("running", [edit])])).not.toContain(
			"changed_files",
		);
		expect(kinds([readOnly("completed")])).not.toContain("changed_files");
		const commandOnly = transcriptRows(
			[turnGroup("completed", [{ ...edit, status: "failed" }])],
			[],
			new Set(),
			find,
		).find((row) => row.kind === "changed_files");
		expect(commandOnly).toMatchObject({ files: [] });
	});
});

test("a stop replayed from Claude Code history is a stopped row where it happened, not a prompt", () => {
	const replayed = (id: string, text: string, startedAtMs: number): Item => ({
		id,
		kind: "user_message",
		startedAtMs,
		content: [{ type: "text", text }],
	});
	const reply = (id: string, startedAtMs: number): Item => ({
		id,
		kind: "agent_message",
		text: id,
		startedAtMs,
		completedAtMs: startedAtMs,
	});
	const stored: DurableEnvelope[] = [
		["h1", replayed("p1", "delete the build folder", 10)],
		["h1", reply("asks-to-run", 11)],
		["h2", replayed("stop", "[Request interrupted by user for tool use]", 12)],
		["h2", replayed("p2", "keep it, clean the cache", 13)],
		["h2", reply("done", 14)],
	].map(([turnId, item], index) => ({
		v: 1,
		sessionId: "s1",
		ts: index,
		cursor: { epoch: "e1", seq: index + 1 },
		event: { type: "item", item: item as Item, turnId: turnId as string },
	}));

	const rows = transcriptRows(
		deriveTimeline(reduceMany(emptySnapshot(), stored), {
			harness: "claude-acp",
		}),
		[],
		new Set(),
		find,
	);

	expect(rows.map((row) => row.key)).toEqual([
		"p1",
		"asks-to-run",
		"stop:stop",
		"p2",
		"done",
	]);
	expect(rows[2]).toMatchObject({
		kind: "turn_status",
		status: "interrupted",
		userStop: "tool_use",
	});
});

test("a replayed interruption before a resume does not add a user stop divider", () => {
	const stop: UserMessage = {
		id: "stop",
		kind: "user_message",
		startedAtMs: 1,
		content: [
			{ type: "text", text: "[Request interrupted by user for tool use]" },
		],
	};
	const resume = { ...prompt, content: continuePrompt("after_update") };
	const rows = transcriptRows(
		[
			{
				turnId: "old",
				turn: null,
				entries: collapseWorkLog([stop], "claude-acp"),
			},
			{
				turnId: "new",
				turn: null,
				entries: collapseWorkLog([resume], "claude-acp"),
			},
		],
		[],
		new Set(),
		find,
	);
	expect(rows).toMatchObject([{ kind: "item", item: resume }]);
});
