import { describe, expect, test } from "bun:test";
import type { SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { attachedFilesBlock } from "../../attachedFiles";
import type { AdapterEvent, ResolveAttachment } from "../../types";
import {
	ClaudeAdapter,
	type ClaudeAdapterOptions,
	type ClaudeQuery,
	type ClaudeQueryOptions,
	type ClaudeSession,
} from "./claudeAdapter";

type Harness = {
	adapter: ClaudeAdapter;
	iterator: AsyncIterator<AdapterEvent>;
	emit: (message: unknown) => void;
	crash: (error: Error) => void;
	exit: () => void;
	interrupts: number;
	aborted: () => boolean;
	options: () => ClaudeQueryOptions | null;
	sent: SDKUserMessage[];
};

function messageStart(id: string): unknown {
	return {
		type: "stream_event",
		event: { type: "message_start", message: { id } },
	};
}

function result(): unknown {
	return {
		type: "result",
		subtype: "success",
		is_error: false,
		usage: { input_tokens: 1, output_tokens: 1 },
		total_cost_usd: 0.01,
	};
}

function createHarness(
	options: Pick<ClaudeAdapterOptions, "launch" | "resolveAttachment"> = {},
	initializationResult: () => Promise<unknown> = async () => ({}),
): Harness {
	const pending: unknown[] = [];
	let notify: (() => void) | null = null;
	let aborted = false;
	let queryOptions: ClaudeQueryOptions | null = null;
	let crashed: Error | null = null;
	let exited = false;
	const state = { interrupts: 0 };
	const sent: SDKUserMessage[] = [];

	const stream: ClaudeSession = {
		initializationResult,
		async *[Symbol.asyncIterator]() {
			while (true) {
				if (crashed) throw crashed;
				if (exited) return;
				const next = pending.shift();
				if (next !== undefined) {
					yield next;
					continue;
				}
				await new Promise<void>((resolve) => {
					notify = resolve;
				});
			}
		},
		interrupt: async () => {
			state.interrupts += 1;
		},
	};

	const query: ClaudeQuery = ({ prompt, options }) => {
		queryOptions = options;
		options.abortController?.signal.addEventListener("abort", () => {
			aborted = true;
		});
		void (async () => {
			for await (const message of prompt as AsyncIterable<SDKUserMessage>)
				sent.push(message);
		})();
		return stream;
	};

	const adapter = new ClaudeAdapter({ ...options, query });
	const iterator = adapter.start({ cwd: "/workspace" })[Symbol.asyncIterator]();

	return {
		adapter,
		iterator,
		emit: (message: unknown) => {
			pending.push(message);
			const resume = notify;
			notify = null;
			resume?.();
		},
		crash: (error: Error) => {
			crashed = error;
			const resume = notify;
			notify = null;
			resume?.();
		},
		exit: () => {
			exited = true;
			const resume = notify;
			notify = null;
			resume?.();
		},
		get interrupts() {
			return state.interrupts;
		},
		aborted: () => aborted,
		options: () => queryOptions,
		sent,
	};
}

async function tick(): Promise<void> {
	await new Promise((resolve) => setImmediate(resolve));
}

const screenshot = {
	type: "attachment",
	attachmentId: "a",
	name: "a.png",
	mimeType: "image/png",
} as const;

async function expectDropped(harness: Harness): Promise<void> {
	expect(await nextTurn(harness.iterator)).toMatchObject({
		turn: { status: "running" },
	});
	expect(await untilStatus(harness.iterator)).toMatchObject([
		{ turn: { status: "interrupted" } },
		{ session: { status: "idle" } },
	]);
	await tick();
	expect(harness.sent).toEqual([]);
	expect(harness.interrupts).toBe(0);
	expect(harness.aborted()).toBe(false);
}

async function expectNextPromptRuns(harness: Harness): Promise<void> {
	harness.adapter.cancelTurn();
	harness.adapter.prompt([{ type: "text", text: "next" }]);
	harness.emit(messageStart("msg_next"));
	harness.emit(result());
	await nextTurn(harness.iterator);
	expect(await nextTurn(harness.iterator)).toMatchObject({
		turn: { status: "completed" },
	});
	expect(harness.sent.map((message) => message.message.content)).toEqual([
		"next",
	]);
	expect(harness.interrupts).toBe(0);
}

async function untilStatus(
	iterator: AsyncIterator<AdapterEvent>,
): Promise<AdapterEvent[]> {
	const seen: AdapterEvent[] = [];
	for (let index = 0; index < 20; index += 1) {
		const next = await iterator.next();
		if (next.done) throw new Error("stream ended");
		seen.push(next.value);
		if (next.value.kind === "session" && next.value.session.status) return seen;
	}
	throw new Error("no session status");
}

function lastStatus(events: AdapterEvent[]): string | undefined {
	const last = events.at(-1);
	return last?.kind === "session" ? last.session.status : undefined;
}

async function nextTurn(
	iterator: AsyncIterator<AdapterEvent>,
): Promise<AdapterEvent> {
	for (let index = 0; index < 20; index += 1) {
		const next = await iterator.next();
		if (next.done) throw new Error("stream ended");
		if (next.value.kind === "turn") return next.value;
	}
	throw new Error("no turn event");
}

describe("ClaudeAdapter", () => {
	test("a canceled turn interrupts the session without killing it, and the next prompt runs", async () => {
		const harness = createHarness();

		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.emit(messageStart("msg_1"));
		const firstTurn = await nextTurn(harness.iterator);
		expect(firstTurn).toMatchObject({ turn: { status: "running" } });

		harness.adapter.cancelTurn();
		expect(harness.interrupts).toBe(1);
		expect(harness.aborted()).toBe(false);

		harness.emit(result());
		const canceled = await nextTurn(harness.iterator);
		expect(canceled).toMatchObject({ turn: { status: "interrupted" } });

		harness.adapter.prompt([{ type: "text", text: "second" }]);
		harness.emit(messageStart("msg_2"));
		const secondTurn = await nextTurn(harness.iterator);
		expect(secondTurn).toMatchObject({ turn: { status: "running" } });
		expect(
			secondTurn.kind === "turn" && firstTurn.kind === "turn"
				? secondTurn.turn.id !== firstTurn.turn.id
				: false,
		).toBe(true);
	});

	test("a Stop after the turn ended does not interrupt the next turn", async () => {
		const harness = createHarness();

		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.emit(messageStart("msg_1"));
		harness.emit(result());
		await nextTurn(harness.iterator);
		expect(await nextTurn(harness.iterator)).toMatchObject({
			turn: { status: "completed", usage: { costUsd: 0.01, outputTokens: 1 } },
		});

		harness.adapter.cancelTurn();
		harness.adapter.prompt([{ type: "text", text: "second" }]);
		harness.emit(messageStart("msg_2"));
		harness.emit(result());
		await nextTurn(harness.iterator);
		expect(await nextTurn(harness.iterator)).toMatchObject({
			turn: { status: "completed", usage: { costUsd: 0.01, outputTokens: 1 } },
		});
	});

	test("a Stop interrupts a turn Claude started without a prompt", async () => {
		const harness = createHarness();

		harness.emit(messageStart("msg_1"));
		expect(await nextTurn(harness.iterator)).toMatchObject({
			turn: { status: "running" },
		});

		harness.adapter.cancelTurn();
		expect(harness.interrupts).toBe(1);
	});

	test("a Stop before the first token still ends the turn", async () => {
		const harness = createHarness();
		await tick();

		harness.adapter.prompt([{ type: "text", text: "first" }]);
		await tick();
		harness.adapter.cancelTurn();
		harness.adapter.cancelTurn();
		expect(harness.sent).toHaveLength(1);
		expect(harness.interrupts).toBe(1);
		harness.emit(result());

		expect(await nextTurn(harness.iterator)).toMatchObject({
			turn: { status: "running" },
		});
		expect(await nextTurn(harness.iterator)).toMatchObject({
			turn: { status: "interrupted" },
		});
	});

	test("an interrupted stream that throws before the first token settles once", async () => {
		const harness = createHarness();
		harness.adapter.prompt([{ type: "text", text: "first" }]);
		await tick();
		harness.adapter.cancelTurn();
		harness.crash(new Error("aborted"));
		expect(await nextTurn(harness.iterator)).toMatchObject({
			turn: { status: "running" },
		});
		expect(await nextTurn(harness.iterator)).toMatchObject({
			turn: { status: "interrupted" },
		});
		expect((await harness.iterator.next()).done).toBe(true);
	});

	test("a synchronous attachment failure cannot carry a Stop into another prompt", async () => {
		const harness = createHarness({
			resolveAttachment: () => {
				throw new Error("disk gone");
			},
		});
		harness.adapter.prompt([screenshot]);
		harness.adapter.cancelTurn();
		await expectDropped(harness);
		await expectNextPromptRuns(harness);
	});

	test("a same-tick Stop on a live session drops input the SDK has not read", async () => {
		const harness = createHarness();
		await tick();
		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.adapter.cancelTurn();
		await expectDropped(harness);
		await expectNextPromptRuns(harness);
	});

	test("a cancelled attachment cannot block the next prompt or send after it", async () => {
		const read = Promise.withResolvers<null>();
		const harness = createHarness({ resolveAttachment: () => read.promise });
		harness.adapter.prompt([screenshot]);
		harness.adapter.cancelTurn();
		await tick();
		harness.adapter.prompt([{ type: "text", text: "next" }]);
		await tick();
		expect(harness.sent.map((message) => message.message.content)).toEqual([
			"next",
		]);
		read.resolve(null);
		await tick();
		expect(harness.sent).toHaveLength(1);
	});

	test("a Stop while Claude launches drops the prompt before it is sent", async () => {
		const launch = Promise.withResolvers<void>();
		const harness = createHarness({
			launch: async () => {
				await launch.promise;
				return {};
			},
		});

		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.adapter.cancelTurn();
		launch.resolve();

		await expectDropped(harness);
		await expectNextPromptRuns(harness);
	});

	test("Claude can read and interrupt the next prompt before initialization resolves", async () => {
		const initialized = Promise.withResolvers<void>();
		const harness = createHarness({}, () => initialized.promise);
		harness.adapter.prompt([{ type: "text", text: "drop" }]);
		harness.adapter.cancelTurn();
		await nextTurn(harness.iterator);
		expect(await nextTurn(harness.iterator)).toMatchObject({
			turn: { status: "interrupted" },
		});
		harness.adapter.prompt([{ type: "text", text: "next" }]);
		await tick();
		expect(harness.sent.map((message) => message.message.content)).toEqual([
			"next",
		]);
		harness.adapter.cancelTurn();
		expect(harness.interrupts).toBe(1);
		initialized.resolve();
		await tick();
		harness.emit(result());
		expect(await untilStatus(harness.iterator)).toMatchObject([
			{ turn: { status: "running" } },
			{ turn: { status: "interrupted" } },
			{ session: { status: "idle" } },
		]);
		harness.exit();
		await harness.adapter.dispose();
	});

	test("a Stop while an attachment resolves drops the prompt before it is sent", async () => {
		const read = Promise.withResolvers<null>();
		const harness = createHarness({ resolveAttachment: () => read.promise });
		harness.adapter.prompt([screenshot]);
		harness.adapter.cancelTurn();
		read.resolve(null);

		await expectDropped(harness);
		await expectNextPromptRuns(harness);
	});

	test("a Stop while an attachment resolves on a later turn drops only that prompt", async () => {
		const read = Promise.withResolvers<null>();
		const harness = createHarness({ resolveAttachment: () => read.promise });
		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.emit(messageStart("msg_1"));
		harness.emit(result());
		await nextTurn(harness.iterator);
		await untilStatus(harness.iterator);
		harness.sent.length = 0;

		harness.adapter.prompt([screenshot]);
		harness.adapter.cancelTurn();
		read.resolve(null);

		await expectDropped(harness);
		await expectNextPromptRuns(harness);
	});

	test("a Stop held through a failed attachment read drops the prompt", async () => {
		const read = Promise.withResolvers<null>();
		const harness = createHarness({ resolveAttachment: () => read.promise });
		harness.adapter.prompt([screenshot]);
		harness.adapter.cancelTurn();
		read.reject(new Error("unreadable"));

		await expectDropped(harness);
		await expectNextPromptRuns(harness);
	});

	test("reports the session id the stream carries, once", async () => {
		const harness = createHarness();
		const reported: string[] = [];
		const collect = async () => {
			for (let index = 0; index < 20; index += 1) {
				const next = await harness.iterator.next();
				if (next.done) return;
				if (next.value.kind === "turn") return;
				if (
					next.value.kind === "session" &&
					next.value.session.harnessSessionId
				)
					reported.push(next.value.session.harnessSessionId);
			}
		};

		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.emit({ type: "system", subtype: "init", session_id: "session-1" });
		harness.emit({
			...(messageStart("msg_1") as object),
			session_id: "session-1",
		});
		await collect();

		expect(reported).toEqual(["session-1"]);
	});

	test("an open approval reports the session awaiting input until answered", async () => {
		const harness = createHarness();
		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.emit(messageStart("msg_1"));
		await nextTurn(harness.iterator);

		const canUseTool = harness.options()?.canUseTool;
		void canUseTool?.(
			"Bash",
			{ command: "ls" },
			{
				signal: new AbortController().signal,
				toolUseID: "tool-1",
				requestId: "request-1",
			},
		);
		const raised = await untilStatus(harness.iterator);
		expect(lastStatus(raised)).toBe("awaiting_input");

		const approval = raised.find((event) => event.kind === "item");
		const approvalId = approval?.kind === "item" ? approval.item.id : "";
		harness.adapter.respondToApproval(approvalId, { type: "accept" });
		expect(lastStatus(await untilStatus(harness.iterator))).toBe("running");
	});

	test("an approval carries the reason Claude Code gives for asking", async () => {
		const harness = createHarness();
		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.emit(messageStart("msg_1"));
		await nextTurn(harness.iterator);

		void harness.options()?.canUseTool?.(
			"Bash",
			{ command: "rm -rf build" },
			{
				signal: new AbortController().signal,
				toolUseID: "tool-1",
				requestId: "request-1",
				decisionReason: "Deletes files",
			},
		);
		const raised = await untilStatus(harness.iterator);
		const approval = raised.find((event) => event.kind === "item");
		expect(approval?.kind === "item" && approval.item).toMatchObject({
			kind: "approval_request",
			reason: "Deletes files",
		});
	});

	test("AskUserQuestion asks as a form and answers the tool with the picks", async () => {
		const harness = createHarness();
		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.emit(messageStart("msg_1"));
		await nextTurn(harness.iterator);

		const input = {
			questions: [
				{
					question: "Which database?",
					header: "Database",
					multiSelect: false,
					options: [
						{ label: "Postgres", description: "Relational" },
						{ label: "SQLite", description: "Embedded" },
					],
				},
			],
		};
		const result = harness.options()?.canUseTool?.("AskUserQuestion", input, {
			signal: new AbortController().signal,
			toolUseID: "tool-1",
			requestId: "request-1",
			decisionReason: "Asks the user",
		});
		const raised = await untilStatus(harness.iterator);
		const approval = raised.find((event) => event.kind === "item");
		const item = approval?.kind === "item" ? approval.item : undefined;
		expect(item).toMatchObject({
			kind: "approval_request",
			title: "Which database?",
			form: {
				message: "Which database?",
				fields: [
					{ id: "question_0", title: "Database", input: "single" },
					{ id: "question_0_custom", input: "text" },
				],
			},
		});
		expect(item && "reason" in item).toBe(false);

		harness.adapter.respondToApproval(item?.id ?? "", {
			type: "form",
			values: { question_0: "Postgres" },
		});
		expect(await result).toEqual({
			behavior: "allow",
			updatedInput: { ...input, answers: { "Which database?": "Postgres" } },
		});
	});

	test("an approval its turn left open does not hold the next turn awaiting input", async () => {
		const harness = createHarness();
		const ask = (toolUseID: string) =>
			void harness.options()?.canUseTool?.(
				"Bash",
				{ command: "ls" },
				{
					signal: new AbortController().signal,
					toolUseID,
					requestId: toolUseID,
				},
			);
		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.emit(messageStart("msg_1"));
		await nextTurn(harness.iterator);
		ask("tool-1");
		await untilStatus(harness.iterator);
		harness.adapter.cancelTurn();
		harness.emit(result());
		const ended = await untilStatus(harness.iterator);
		expect(
			ended.some(
				(event) => event.kind === "item" && event.item.status === "stale",
			),
		).toBe(true);

		harness.adapter.prompt([{ type: "text", text: "second" }]);
		harness.emit(messageStart("msg_2"));
		await nextTurn(harness.iterator);
		ask("tool-2");
		const raised = await untilStatus(harness.iterator);
		const approval = raised.find((event) => event.kind === "item");
		const approvalId = approval?.kind === "item" ? approval.item.id : "";
		harness.adapter.respondToApproval(approvalId, { type: "accept" });
		expect(lastStatus(await untilStatus(harness.iterator))).toBe("running");
	});

	test("a stream that fails mid-turn fails the turn instead of reading as a stop", async () => {
		const harness = createHarness();
		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.emit(messageStart("msg_1"));
		await nextTurn(harness.iterator);

		harness.crash(new Error("Claude Code process exited with code 1"));

		expect(await nextTurn(harness.iterator)).toMatchObject({
			turn: {
				status: "failed",
				error: {
					kind: "crashed",
					message: "Claude Code process exited with code 1",
				},
			},
		});
		for (let index = 0; index < 20; index++) {
			if ((await harness.iterator.next()).done) return;
		}
		throw new Error("the adapter kept its stream open after the agent died");
	});

	test("a stream the user aborted still reads as a stop", async () => {
		const harness = createHarness();
		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.emit(messageStart("msg_1"));
		await nextTurn(harness.iterator);

		harness.adapter.cancelTurn();
		harness.crash(new Error("aborted"));

		expect(await nextTurn(harness.iterator)).toMatchObject({
			turn: { status: "interrupted" },
		});
	});

	test("an agent that exits ends the adapter's stream", async () => {
		const harness = createHarness();
		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.emit(messageStart("msg_1"));
		await nextTurn(harness.iterator);

		harness.exit();

		let next = await harness.iterator.next();
		while (!next.done) next = await harness.iterator.next();
		expect(next.done).toBe(true);
	});

	test("a stream that fails while an approval waits leaves the session idle", async () => {
		const harness = createHarness();
		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.emit(messageStart("msg_1"));
		await nextTurn(harness.iterator);
		void harness.options()?.canUseTool?.(
			"Bash",
			{ command: "touch x" },
			{
				signal: new AbortController().signal,
				toolUseID: "tool-1",
				requestId: "request-1",
			},
		);
		expect(lastStatus(await untilStatus(harness.iterator))).toBe(
			"awaiting_input",
		);

		harness.crash(new Error("claude exited"));
		expect(lastStatus(await untilStatus(harness.iterator))).toBe("idle");
	});

	test("a stream that fails while an approval waits closes the adapter stream", async () => {
		const harness = createHarness();
		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.emit(messageStart("msg_1"));
		await nextTurn(harness.iterator);
		void harness.options()?.canUseTool?.(
			"Bash",
			{ command: "touch x" },
			{
				signal: new AbortController().signal,
				toolUseID: "tool-1",
				requestId: "request-1",
			},
		);
		expect(lastStatus(await untilStatus(harness.iterator))).toBe(
			"awaiting_input",
		);

		harness.crash(new Error("claude exited"));
		expect(lastStatus(await untilStatus(harness.iterator))).toBe("idle");

		const closed = await Promise.race([
			(async () => {
				for (let index = 0; index < 20; index++) {
					if ((await harness.iterator.next()).done) return true;
				}
				return false;
			})(),
			Bun.sleep(200).then(() => false),
		]);
		expect(closed).toBe(true);
	});

	test("an approval answered while no turn is open leaves the session idle", async () => {
		const harness = createHarness();
		await Promise.resolve();
		void harness.options()?.canUseTool?.(
			"Bash",
			{ command: "touch x" },
			{
				signal: new AbortController().signal,
				toolUseID: "tool-1",
				requestId: "request-1",
			},
		);
		const raised = await untilStatus(harness.iterator);
		expect(lastStatus(raised)).toBe("awaiting_input");
		const approval = raised.find((event) => event.kind === "item");
		const approvalId = approval?.kind === "item" ? approval.item.id : "";
		harness.adapter.respondToApproval(approvalId, { type: "accept" });
		expect(lastStatus(await untilStatus(harness.iterator))).toBe("idle");
	});

	test("dispose aborts the underlying session", async () => {
		const harness = createHarness();
		harness.adapter.prompt([{ type: "text", text: "first" }]);
		harness.emit(messageStart("msg_1"));
		await nextTurn(harness.iterator);

		const disposal = harness.adapter.dispose();
		expect(harness.aborted()).toBe(true);
		harness.emit(result());
		await Promise.race([
			disposal,
			new Promise((resolve) => setTimeout(resolve, 50)),
		]);
	});
});

describe("ClaudeAdapter permission modes", () => {
	test("starts in full access when no mode is requested", async () => {
		let startMode: string | undefined;
		const stream: ClaudeSession = {
			async *[Symbol.asyncIterator]() {
				await new Promise(() => undefined);
			},
		};
		const query: ClaudeQuery = ({ options }) => {
			startMode = options.permissionMode;
			return stream;
		};
		const adapter = new ClaudeAdapter({ query });
		const iterator = adapter
			.start({ cwd: "/workspace" })
			[Symbol.asyncIterator]();

		const first = await iterator.next();
		expect(first.value).toMatchObject({
			kind: "session",
			session: { modeId: "bypassPermissions" },
		});
		await Bun.sleep(0);
		expect(startMode).toBe("bypassPermissions");
	});

	test("resumes without a requested mode in ask-for-approval, not full access", async () => {
		let startMode: string | undefined;
		const stream: ClaudeSession = {
			async *[Symbol.asyncIterator]() {
				await new Promise(() => undefined);
			},
		};
		const query: ClaudeQuery = ({ options }) => {
			startMode = options.permissionMode;
			return stream;
		};
		const adapter = new ClaudeAdapter({ query });
		const iterator = adapter
			.start({ cwd: "/workspace", resume: { harnessSessionId: "s-1" } })
			[Symbol.asyncIterator]();

		const first = await iterator.next();
		expect(first.value).toMatchObject({ session: { modeId: "default" } });
		await Bun.sleep(0);
		expect(startMode).toBe("default");
	});

	test("starts in the requested mode and switches the live session on setMode", async () => {
		const modes: string[] = [];
		let startMode: string | undefined;
		const stream: ClaudeSession = {
			async *[Symbol.asyncIterator]() {
				await new Promise(() => undefined);
			},
			setPermissionMode: async (mode) => {
				modes.push(mode);
			},
		};
		const query: ClaudeQuery = ({ options }) => {
			startMode = options.permissionMode;
			return stream;
		};
		const adapter = new ClaudeAdapter({ query });
		const iterator = adapter
			.start({ cwd: "/workspace", modeId: "acceptEdits" })
			[Symbol.asyncIterator]();

		const first = await iterator.next();
		expect(first.value).toMatchObject({
			kind: "session",
			session: { modeId: "acceptEdits" },
		});
		await Bun.sleep(0);
		expect(startMode).toBe("acceptEdits");

		adapter.setMode("bypassPermissions");
		adapter.setMode("not-a-mode");
		expect(modes).toEqual(["bypassPermissions", "default"]);
	});

	test("reports the previous mode again when the session rejects a switch", async () => {
		const stream: ClaudeSession = {
			async *[Symbol.asyncIterator]() {
				await new Promise(() => undefined);
			},
			setPermissionMode: async () => {
				throw new Error("rejected");
			},
		};
		const adapter = new ClaudeAdapter({ query: () => stream });
		const iterator = adapter
			.start({ cwd: "/workspace", modeId: "default" })
			[Symbol.asyncIterator]();
		await iterator.next();
		await Bun.sleep(0);

		adapter.setMode("bypassPermissions");
		const switched = await iterator.next();
		const reverted = await iterator.next();
		expect(switched.value).toMatchObject({
			session: { modeId: "bypassPermissions" },
		});
		expect(reverted.value).toMatchObject({ session: { modeId: "default" } });
	});
});

describe("ClaudeAdapter attachments", () => {
	function capturePrompts(resolveAttachment: ResolveAttachment) {
		const sent: SDKUserMessage[] = [];
		const stream: ClaudeSession = {
			async *[Symbol.asyncIterator]() {
				await new Promise(() => {});
			},
		};
		const adapter = new ClaudeAdapter({
			resolveAttachment,
			query: ({ prompt }) => {
				void (async () => {
					for await (const message of prompt as AsyncIterable<SDKUserMessage>)
						sent.push(message);
				})();
				return stream;
			},
		});
		adapter.start({ cwd: "/workspace" });
		return { adapter, sent };
	}

	const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
	const part = (name: string, mimeType: string) => ({
		type: "attachment" as const,
		attachmentId: name,
		name,
		mimeType,
	});

	test("sends an image as an image block", async () => {
		const { adapter, sent } = capturePrompts(async () => ({
			path: "/store/a/a.png",
			mimeType: "image/png",
			data: "cG5n",
		}));
		adapter.prompt([
			{ type: "text", text: "what is this" },
			part("shot.png", "image/png"),
		]);
		await flush();
		expect(sent.map((message) => message.message.content)).toEqual([
			[
				{ type: "text", text: "what is this" },
				{
					type: "image",
					source: { type: "base64", media_type: "image/png", data: "cG5n" },
				},
			],
		]);
	});

	test("hands a non-image over as its name and path", async () => {
		const { adapter, sent } = capturePrompts(async () => ({
			path: "/store/b/b.pdf",
			mimeType: "application/pdf",
			data: "cGRm",
		}));
		adapter.prompt([part("spec.pdf", "application/pdf")]);
		await flush();
		expect(sent[0]?.message.content).toEqual([
			{
				type: "text",
				text: attachedFilesBlock([
					{ name: "spec.pdf", path: "/store/b/b.pdf" },
				]),
			},
		]);
	});

	test("drops an empty text part, which the API refuses as a block", async () => {
		const { adapter, sent } = capturePrompts(async () => ({
			path: "/store/a/a.png",
			mimeType: "image/png",
			data: "cG5n",
		}));
		adapter.prompt([{ type: "text", text: "" }, part("shot.png", "image/png")]);
		await flush();
		expect(sent[0]?.message.content).toEqual([
			{
				type: "image",
				source: { type: "base64", media_type: "image/png", data: "cG5n" },
			},
		]);
	});

	test("tells the agent which file it could not read", async () => {
		const { adapter, sent } = capturePrompts(async () => null);
		adapter.prompt([part("gone.png", "image/png")]);
		await flush();
		expect(sent[0]?.message.content).toEqual([
			{ type: "text", text: "[gone.png: could not be read]" },
		]);
	});

	test("a prompt sent while an attachment resolves still goes second", async () => {
		let release: () => void = () => {};
		const { adapter, sent } = capturePrompts(
			() =>
				new Promise((resolve) => {
					release = () =>
						resolve({
							path: "/store/c/c.png",
							mimeType: "image/png",
							data: "",
						});
				}),
		);
		adapter.prompt([part("first.png", "image/png")]);
		adapter.prompt([{ type: "text", text: "second" }]);
		await flush();
		expect(sent).toEqual([]);
		release();
		await flush();
		expect(sent.map((message) => message.message.content)).toEqual([
			[
				{
					type: "image",
					source: { type: "base64", media_type: "image/png", data: "" },
				},
			],
			[{ type: "text", text: "second" }],
		]);
	});
});
