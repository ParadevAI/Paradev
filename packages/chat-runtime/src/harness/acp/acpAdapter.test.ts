import { describe, expect, it, jest, spyOn } from "bun:test";
import { spawn } from "node:child_process";
import {
	type ChatSelections,
	deriveTimeline,
	emptySnapshot,
	reduceMany,
} from "@superset/chat/core";
import type { Decision, Item } from "@superset/chat/protocol";
import { AGENT_DEFAULT_MODE, wrapHiddenText } from "@superset/chat/protocol";
import { createTestRuntime } from "../../testing/testRuntime";
import { journalEnvelopes, waitFor } from "../../testing/testUtils";
import type { AdapterEvent, ResolveAttachment } from "../types";
import {
	AcpAdapter,
	type AcpAdapterOptions,
	type AcpImageStoreContext,
} from "./acpAdapter";
import { AIR_CLIENT_META } from "./air";
import type { AcpImageSource } from "./imageBlocks";
import type { AcpTransport, AcpTransportHandlers } from "./rpcClient";
import { acpUsageUpdateSchema } from "./wire";

function airMeta(air: Record<string, unknown>) {
	return { jetbrains: { air: { version: 1, ...air } } };
}

/**
 * A scripted ACP agent: auto-responds to initialize/session_new, and for
 * session/prompt delivers a canned stream of session/update notifications
 * before returning the stop reason. Captures client->agent frames for
 * assertions.
 */
class FakeAcpAgent {
	readonly sent: Array<Record<string, unknown>> = [];
	/** Answer session/load with "Resource not found", as a never-prompted
	 * session does. */
	loadFails = false;
	/** Answer session/load with this error instead. */
	loadError: { code: number; message: string; data?: unknown } | null = null;
	forkLoadError: { code: number; message: string } | null = null;
	/** Answer nothing, as an agent stuck on a login prompt does. */
	silent = false;
	/** What the agent answers `initialize` with; older agents answer 1. */
	protocolVersion = 2;
	promptCapabilities: Record<string, boolean> = { image: true };
	/** agentInfo.name reported at initialize, as pdev reports "paradev". */
	agentName: string | null = null;
	/** v2 pdev names itself under `info`, not `agentInfo`. */
	agentInfoField: "agentInfo" | "info" = "agentInfo";
	/** _meta attached to the first scripted agent message chunk. */
	chunkMeta: Record<string, unknown> | null = null;
	/** Session capabilities advertised at initialize; both shipped agents fork. */
	sessionCapabilities: Record<string, unknown> | null = { fork: {} };
	/** Replay history with v2's whole-message variants instead of chunks. */
	wholeMessageReplay = false;
	holdResume = false;
	replayUpdates: Record<string, unknown>[] | null = null;
	foreignUpdateDuringLoad: Record<string, unknown> | null = null;
	newSessionModels?: { availableModels: { modelId: string; name: string }[] };
	newSessionConfigOptions: Array<Record<string, unknown>> | null = null;
	/** v1's session/new `modes` block; v2 agents report the mode as a config option. */
	newSessionModes: Record<string, unknown> | null = null;
	/** Refuse session/new with this message. */
	newSessionError: string | null = null;
	forkError: string | null = null;
	/** Reported while a session loads, as an agent restoring its saved options does. */
	loadConfigOptions: Array<Record<string, unknown>> | null = null;
	/** Hold mode and option answers until `releaseSelections`. */
	holdSelections = false;
	rejectSelections = false;
	selectionReply: { configOptions: Array<Record<string, unknown>> } | null =
		null;
	/** Reject session/set_mode for these modes only. */
	rejectModes = new Set<string>();
	/** Report each set_mode as config_option_update before answering, as claude-agent-acp does. */
	echoModes = false;
	goalActions: string[] | null = null;
	private heldSelections: number[] = [];
	private heldPrompts: number[] = [];
	/** Advertise `_session/steering` and answer it with this outcome. */
	steeringOutcome: string | null = null;
	/** Leave session/prompt unanswered, as a turn still running does. */
	holdPrompts = false;
	/** Refuse session/prompt with this error after these updates, as a
	 * rate-limited Claude does. */
	promptFailure: {
		updates: Record<string, unknown>[];
		error: { code: number; message: string; data?: unknown };
	} | null = null;
	/** Answer session/prompt once the message is inserted, as a v2 agent does. */
	insertOnPrompt = false;
	/** Report `idle` with this stop reason right behind the insertion response. */
	idleWithInsertion: string | null = null;
	/** Hold inserted prompts, echo and all, until `releaseInsertions`. */
	holdInsertions = false;
	private insertedPrompts = 0;
	/** Reject a subagent's session/prompt, as pdev does once it has finished. */
	finishedSubagents = new Set<string>();
	/** Echo a subagent steer, send these parent updates, then reject the steer. */
	updatesBeforeSteerError: Record<string, unknown>[] | null = null;
	/** Leave subagent steers unanswered until the test answers them. */
	holdChildPrompts = false;
	readonly heldChildPrompts: number[] = [];
	/** Refuse `_sh.superset/subagent/background`, as pdev does once the call returned. */
	refuseBackground = false;
	private heldInsertions: Array<{ id: number; prompt: unknown }> = [];
	private handlers!: AcpTransportHandlers;

	transport(handlers: AcpTransportHandlers): AcpTransport {
		this.handlers = handlers;
		return {
			send: (line) => this.onSend(line),
			close: async () => undefined,
		};
	}

	private deliver(frame: Record<string, unknown>): void {
		this.handlers.onLine(JSON.stringify(frame));
	}

	respond(id: number, result: unknown): void {
		this.deliver({ jsonrpc: "2.0", id, result });
	}

	exit(code: number): void {
		this.handlers.onExit(code, null);
	}

	stderr(chunk: string): void {
		this.handlers.onStderr(chunk);
	}

	notify(sessionId: string, update: Record<string, unknown>): void {
		this.deliver({
			jsonrpc: "2.0",
			method: "session/update",
			params: { sessionId, update },
		});
	}

	/** A permission request from a subagent's own session. */
	requestSubagentPermission(
		sessionId: string,
		toolCallId: string,
		id = 9101,
	): number {
		this.deliver({
			jsonrpc: "2.0",
			id,
			method: "session/request_permission",
			params: {
				sessionId,
				toolCall: { toolCallId, title: "Run tests" },
				options: [
					{ optionId: "allow", name: "Allow", kind: "allow_once" },
					{ optionId: "reject", name: "Reject", kind: "reject_once" },
				],
			},
		});
		return id;
	}

	requestSubagentPermissionWithoutToolCall(
		sessionId: string,
		id = 9102,
	): number {
		this.deliver({
			jsonrpc: "2.0",
			id,
			method: "session/request_permission",
			params: {
				sessionId,
				toolCall: { title: "Run tests" },
				options: [
					{ optionId: "allow", name: "Allow", kind: "allow_once" },
					{ optionId: "reject", name: "Reject", kind: "reject_once" },
				],
			},
		});
		return id;
	}

	/** Ask the agent to request a permission mid-turn; returns the request id. */
	requestPermission(sessionId: string, toolCallId: string): number {
		const id = 9001;
		this.deliver({
			jsonrpc: "2.0",
			id,
			method: "session/request_permission",
			params: {
				sessionId,
				toolCall: { toolCallId, title: "Run tests" },
				options: [
					{ optionId: "allow", name: "Allow", kind: "allow_once" },
					{ optionId: "reject", name: "Reject", kind: "reject_once" },
				],
			},
		});
		return id;
	}

	requestPermissionWith(params: Record<string, unknown>, id: number): void {
		this.deliver({
			jsonrpc: "2.0",
			id,
			method: "session/request_permission",
			params: { sessionId: "sess-1", ...params },
		});
	}

	requestPdevPermission(toolCallId: string, id: number): void {
		this.deliver({
			jsonrpc: "2.0",
			id,
			method: "session/request_permission",
			params: {
				sessionId: "sess-1",
				toolCall: { toolCallId, title: "Allow Write hello.txt?" },
				options: [
					{ optionId: "choice-0", name: "Allow once", kind: "allow_once" },
					{
						optionId: "choice-1",
						name: "Allow all edits this session",
						kind: "allow_once",
					},
					{ optionId: "choice-2", name: "Deny", kind: "allow_once" },
				],
			},
		});
	}

	askQuestion(sessionId: string, toolCallId: string): number {
		const id = 9003;
		this.deliver({
			jsonrpc: "2.0",
			id,
			method: "session/request_permission",
			params: {
				sessionId,
				toolCall: { toolCallId, title: "Color: Which color?" },
				options: [
					{ optionId: "choice-0", name: "Red", kind: "allow_once" },
					{ optionId: "choice-1", name: "Blue", kind: "allow_once" },
					{
						optionId: "choice-2",
						name: "Other (type an answer)",
						kind: "allow_once",
					},
				],
			},
		});
		return id;
	}

	requestElicitation(params: Record<string, unknown>, id = 9002): number {
		this.deliver({
			jsonrpc: "2.0",
			id,
			method: "elicitation/create",
			params: { mode: "form", sessionId: "sess-1", ...params },
		});
		return id;
	}

	cancelRequest(requestId: number): void {
		this.deliver({
			jsonrpc: "2.0",
			method: "$/cancel_request",
			params: { requestId },
		});
	}

	private insert(id: number, prompt: unknown, idleBeforeResponse?: string) {
		const messageId = `u${++this.insertedPrompts}`;
		this.notify("sess-1", {
			sessionUpdate: "user_message",
			messageId,
			content: prompt,
		});
		if (idleBeforeResponse) {
			this.notify("sess-1", {
				sessionUpdate: "state_update",
				state: "idle",
				stopReason: idleBeforeResponse,
			});
		}
		this.respond(id, { messageId });
	}

	/** Insert held prompts; `idleBeforeResponse` ends the run between echo and answer. */
	releaseInsertions(idleBeforeResponse?: string): void {
		for (const { id, prompt } of this.heldInsertions.splice(0)) {
			this.insert(id, prompt, idleBeforeResponse);
		}
	}

	answerChildPrompt(id: number, outcome: "inserted" | "rejected"): void {
		if (outcome === "inserted") this.respond(id, { messageId: `steer-${id}` });
		else
			this.deliver({
				jsonrpc: "2.0",
				id,
				error: { code: -32600, message: "The subagent has stopped" },
			});
	}

	releasePrompts(
		stopReason: string,
		extra: Record<string, unknown> = {},
	): void {
		for (const id of this.heldPrompts.splice(0)) {
			this.respond(id, { stopReason, ...extra });
		}
	}

	failHeldPrompts(code: number, message: string): void {
		for (const id of this.heldPrompts.splice(0)) {
			this.deliver({ jsonrpc: "2.0", id, error: { code, message } });
		}
	}

	responseTo(id: number): Record<string, unknown> | undefined {
		return this.sent.find((frame) => frame.id === id && !frame.method);
	}

	releaseSelections(): void {
		for (const id of this.heldSelections.splice(0)) this.respond(id, null);
	}

	releaseFirstSelection(): void {
		const id = this.heldSelections.shift();
		if (id !== undefined) this.respond(id, null);
	}

	rejectFirstSelection(): void {
		const id = this.heldSelections.shift();
		if (id === undefined) return;
		this.deliver({
			jsonrpc: "2.0",
			id,
			error: { code: -32602, message: "not allowed" },
		});
	}

	lastPermissionResponse(): Record<string, unknown> | undefined {
		return this.sent.find((f) => f.id === 9001);
	}

	private loadErrorFor(frame: { params?: Record<string, unknown> }) {
		return frame.params?.sessionId === "sess-forked"
			? this.forkLoadError
			: this.loadError;
	}

	private onSend(line: string): void {
		const frame = JSON.parse(line) as {
			id?: number;
			method?: string;
			params?: Record<string, unknown>;
		};
		this.sent.push(frame as Record<string, unknown>);
		if (frame.id === undefined || frame.method === undefined) return;
		if (this.silent) return;

		const resumes =
			frame.method === "session/load" || frame.method === "session/resume";
		if (resumes && this.holdResume) return;
		queueMicrotask(() => {
			if (frame.method === "initialize") {
				this.respond(frame.id as number, {
					...(this.agentName
						? { [this.agentInfoField]: { name: this.agentName } }
						: {}),
					_meta: {
						...(this.steeringOutcome ? { steering: { supported: true } } : {}),
						...(this.goalActions
							? airMeta({ goal: { version: 1, actions: this.goalActions } })
							: {}),
					},
					protocolVersion: this.protocolVersion,
					capabilities: {
						promptCapabilities: this.promptCapabilities,
						...(this.sessionCapabilities
							? { sessionCapabilities: this.sessionCapabilities }
							: {}),
					},
				});
			} else if (frame.method === "_session/goal") {
				this.respond(frame.id as number, {});
			} else if (frame.method === "session/new" && this.newSessionError) {
				this.deliver({
					jsonrpc: "2.0",
					id: frame.id,
					error: { code: -32000, message: this.newSessionError },
				});
			} else if (frame.method === "session/new") {
				this.respond(frame.id as number, {
					sessionId: "sess-1",
					...(this.newSessionConfigOptions
						? { configOptions: this.newSessionConfigOptions }
						: {}),
					models: this.newSessionModels,
					...(this.newSessionModes ? { modes: this.newSessionModes } : {}),
				});
			} else if (
				frame.method === "session/set_config_option" ||
				frame.method === "session/set_mode"
			) {
				const modeId = (frame.params as { modeId?: string } | undefined)
					?.modeId;
				if (this.echoModes && modeId && !this.rejectModes.has(modeId)) {
					this.notify("sess-1", {
						sessionUpdate: "config_option_update",
						configOptions: [
							{
								configId: "mode",
								name: "Mode",
								type: "select",
								category: "mode",
								currentValue: modeId,
								options: [
									{ value: "default", name: "Ask for approval" },
									{ value: "bypassPermissions", name: "Full access" },
									{ value: "plan", name: "Plan" },
								],
							},
						],
					});
				}
				if (this.rejectSelections || (modeId && this.rejectModes.has(modeId))) {
					this.deliver({
						jsonrpc: "2.0",
						id: frame.id,
						error: { code: -32602, message: "mode not allowed" },
					});
				} else if (this.holdSelections) {
					this.heldSelections.push(frame.id as number);
				} else {
					this.respond(frame.id as number, this.selectionReply);
				}
			} else if (frame.method === "session/fork" && this.forkError) {
				this.deliver({
					jsonrpc: "2.0",
					id: frame.id,
					error: { code: -32602, message: this.forkError },
				});
			} else if (frame.method === "session/fork") {
				this.respond(frame.id as number, { sessionId: "sess-forked" });
			} else if (resumes && this.loadErrorFor(frame)) {
				this.deliver({
					jsonrpc: "2.0",
					id: frame.id,
					error: this.loadErrorFor(frame),
				});
			} else if (resumes && this.loadFails) {
				this.deliver({
					jsonrpc: "2.0",
					id: frame.id,
					error: { code: -32002, message: "Resource not found: sess-1" },
				});
			} else if (resumes && this.replayUpdates) {
				const sessionId = (frame.params as { sessionId: string }).sessionId;
				for (const update of this.replayUpdates) this.notify(sessionId, update);
				this.respond(frame.id as number, null);
			} else if (resumes && this.wholeMessageReplay) {
				const sessionId = (frame.params as { sessionId: string }).sessionId;
				this.notify(sessionId, {
					sessionUpdate: "user_message",
					messageId: "u1",
					content: [{ type: "text", text: "fix the flaky test" }],
				});
				this.notify(sessionId, {
					sessionUpdate: "agent_message",
					messageId: "a1",
					content: [{ type: "text", text: "On it." }],
				});
				this.respond(frame.id as number, null);
			} else if (resumes && this.loadConfigOptions) {
				const sessionId = (frame.params as { sessionId: string }).sessionId;
				this.notify(sessionId, {
					sessionUpdate: "config_option_update",
					configOptions: this.loadConfigOptions,
				});
				this.respond(frame.id as number, null);
			} else if (resumes) {
				// A real agent replays the whole transcript — the user's turns
				// included — before it answers.
				const sessionId = (frame.params as { sessionId: string }).sessionId;
				this.notify(sessionId, {
					sessionUpdate: "user_message_chunk",
					content: { type: "text", text: "fix the flaky test" },
				});
				this.notify(sessionId, {
					sessionUpdate: "agent_message_chunk",
					content: { type: "text", text: "On it." },
				});
				this.notify(sessionId, {
					sessionUpdate: "user_message_chunk",
					content: { type: "text", text: "now ship it" },
				});
				this.notify(sessionId, {
					sessionUpdate: "user_message_chunk",
					content: { type: "text", text: wrapHiddenText("MCP context") },
				});
				this.notify(sessionId, {
					sessionUpdate: "agent_message_chunk",
					content: { type: "text", text: "Shipped." },
				});
				if (this.foreignUpdateDuringLoad) {
					this.notify("other-session", this.foreignUpdateDuringLoad);
				}
				// ACP returns null after replaying history; adapter keeps the id.
				this.respond(frame.id as number, null);
			} else if (frame.method === "_session/steering") {
				this.respond(frame.id as number, { outcome: this.steeringOutcome });
			} else if (
				frame.method === "session/prompt" &&
				String(frame.params?.sessionId).startsWith("child-")
			) {
				const childId = String(frame.params?.sessionId);
				if (this.finishedSubagents.has(childId)) {
					this.deliver({
						jsonrpc: "2.0",
						id: frame.id,
						error: { code: -32600, message: "The subagent has finished" },
					});
					return;
				}
				if (this.holdChildPrompts) {
					this.heldChildPrompts.push(frame.id as number);
					return;
				}
				const messageId = `steer-${frame.id}`;
				this.notify(childId, {
					sessionUpdate: "user_message",
					messageId,
					content: frame.params?.prompt,
				});
				if (this.updatesBeforeSteerError) {
					for (const update of this.updatesBeforeSteerError)
						this.notify("sess-1", update);
					this.deliver({
						jsonrpc: "2.0",
						id: frame.id,
						error: { code: -32600, message: "The subagent has stopped" },
					});
					return;
				}
				this.respond(frame.id as number, { messageId });
			} else if (frame.method === "_session/async_task/stop") {
				this.respond(frame.id as number, { stopped: true });
			} else if (frame.method === "_sh.superset/subagent/background") {
				if (this.refuseBackground) {
					this.deliver({
						jsonrpc: "2.0",
						id: frame.id,
						error: {
							code: -32600,
							message: "The subagent c1 is not waiting in the foreground",
						},
					});
					return;
				}
				this.respond(frame.id as number, {});
			} else if (frame.method === "session/prompt" && this.insertOnPrompt) {
				if (this.holdInsertions) {
					this.heldInsertions.push({
						id: frame.id as number,
						prompt: frame.params?.prompt,
					});
					return;
				}
				this.insert(frame.id as number, frame.params?.prompt);
				if (this.idleWithInsertion) {
					this.notify("sess-1", {
						sessionUpdate: "state_update",
						state: "idle",
						stopReason: this.idleWithInsertion,
					});
				}
			} else if (frame.method === "session/prompt" && this.holdPrompts) {
				this.heldPrompts.push(frame.id as number);
			} else if (frame.method === "session/prompt" && this.promptFailure) {
				for (const update of this.promptFailure.updates) {
					this.notify("sess-1", update);
				}
				this.deliver({
					jsonrpc: "2.0",
					id: frame.id,
					error: this.promptFailure.error,
				});
			} else if (frame.method === "session/prompt") {
				this.notify("sess-1", {
					sessionUpdate: "agent_message_chunk",
					content: { type: "text", text: "Hello" },
					...(this.chunkMeta ? { _meta: this.chunkMeta } : {}),
				});
				this.notify("sess-1", {
					sessionUpdate: "agent_message_chunk",
					content: { type: "text", text: " world" },
				});
				this.notify("sess-1", {
					sessionUpdate: "tool_call",
					toolCallId: "tc-1",
					title: "Read file",
					kind: "read",
					status: "completed",
					content: [{ type: "content", content: { type: "text", text: "ok" } }],
				});
				this.respond(frame.id as number, { stopReason: "end_turn" });
			}
		});
	}
}

async function collect(
	iterable: AsyncIterable<AdapterEvent>,
	into: AdapterEvent[],
) {
	for await (const event of iterable) into.push(event);
}

async function flush(times = 8): Promise<void> {
	for (let i = 0; i < times; i++) await Promise.resolve();
}

function startAdapter(
	agent: FakeAcpAgent,
	resume?: string,
	selections: ChatSelections = {},
	adapterOptions: Pick<
		AcpAdapterOptions,
		| "defaultModeId"
		| "defaultModelId"
		| "defaultEffortId"
		| "failureReply"
		| "replanFromModeId"
		| "requestTimeoutMs"
		| "clientApprovalModes"
		| "fullAccessOverModeIds"
		| "shellPollMs"
		| "backgroundDetailIntervalMs"
		| "startupTimeoutMs"
		| "startOptionsGraceMs"
		| "launch"
		| "protocolVersion"
		| "resolveAttachment"
		| "replayUserAttachment"
	> = {},
): { adapter: AcpAdapter; events: AdapterEvent[] } {
	let counter = 0;
	const adapter = new AcpAdapter({
		command: "fake",
		createTransport: (_opts, handlers) => agent.transport(handlers),
		now: () => 1,
		mintId: () => `id-${++counter}`,
		...adapterOptions,
	});
	const events: AdapterEvent[] = [];
	void collect(
		adapter.start({
			cwd: "/work",
			...(resume ? { resume: { harnessSessionId: resume } } : {}),
			...selections,
		}),
		events,
	);
	return { adapter, events };
}

function itemsOf(events: AdapterEvent[]) {
	return events
		.filter((e) => e.kind === "item")
		.map((e) => (e.kind === "item" ? e.item : null))
		.filter((item) => item !== null);
}

function sessionsOf(events: AdapterEvent[]) {
	return events
		.filter((e) => e.kind === "session")
		.map((e) => (e.kind === "session" ? e.session : null))
		.filter((session) => session !== null);
}

function textOf(item: Item | undefined): string {
	return item && "text" in item && typeof item.text === "string"
		? item.text
		: "";
}

describe("AcpAdapter", () => {
	it("a refused turn reports the usage limit with the reset the agent forwarded", async () => {
		const agent = new FakeAcpAgent();
		agent.promptFailure = {
			updates: [
				{
					sessionUpdate: "usage_update",
					used: 100,
					size: 200000,
					_meta: {
						"_claude/rateLimit": {
							status: "rejected",
							resetsAt: 1785958200,
							rateLimitType: "five_hour",
							isUsingOverage: false,
						},
						"_claude/model": "claude-sonnet-5-5",
					},
				},
			],
			error: { code: -32603, message: "error_during_execution" },
		};
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush(20);
		const limits = sessionsOf(events).flatMap((session) =>
			session.usageLimit ? [session.usageLimit] : [],
		);
		expect(limits).toEqual([
			{
				hitAtMs: 1,
				resetsAtMs: 1785958200_000,
				window: "five_hour",
				model: "claude-sonnet-5-5",
			},
		]);
		const turns = events.flatMap((e) => (e.kind === "turn" ? [e.turn] : []));
		expect(turns.at(-1)?.status).toBe("failed");
		expect(turns.at(-1)?.error?.message).toBe("error_during_execution");
		expect(turns.at(-1)?.error?.kind).toBe("usage_limit");
		expect(
			events.findIndex(
				(event) =>
					event.kind === "session" && event.session.usageLimit !== undefined,
			),
		).toBeLessThan(
			events.findIndex(
				(event) => event.kind === "turn" && event.turn.status === "failed",
			),
		);
	});

	it("a v2 turn that ends in an error after a rejected window reports the limit", async () => {
		const agent = new FakeAcpAgent();
		agent.insertOnPrompt = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			used: 100,
			size: 200000,
			_meta: {
				"_claude/rateLimit": {
					status: "rejected",
					resetsAt: 1785958200,
					rateLimitType: "five_hour",
					isUsingOverage: false,
				},
			},
		});
		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "error",
			error: { message: "You've hit your usage limit" },
		});
		await flush(20);
		const limits = sessionsOf(events).flatMap((session) =>
			session.usageLimit ? [session.usageLimit] : [],
		);
		expect(limits.at(-1)?.resetsAtMs).toBe(1785958200_000);
		const turns = events.flatMap((e) => (e.kind === "turn" ? [e.turn] : []));
		expect(turns.at(-1)?.status).toBe("failed");
		expect(turns.at(-1)?.error?.kind).toBe("usage_limit");
		await adapter.dispose();
	});

	it("a turn refused before any usage reports the limit from the error's own data", async () => {
		const agent = new FakeAcpAgent();
		agent.promptFailure = {
			updates: [],
			error: {
				code: -32603,
				message: "Internal error: Come back later.",
				data: {
					errorKind: "rate_limit",
					rateLimit: {
						status: "rejected",
						resetsAt: 1795557600,
						rateLimitType: "seven_day_overage_included",
						isUsingOverage: false,
					},
				},
			},
		};
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush(20);
		const limit = sessionsOf(events)
			.flatMap((session) => (session.usageLimit ? [session.usageLimit] : []))
			.at(-1);
		expect(limit?.resetsAtMs).toBe(1795557600_000);
		expect(limit?.window).toBe("seven_day_overage_included");
		const turns = events.flatMap((e) => (e.kind === "turn" ? [e.turn] : []));
		expect(turns.at(-1)?.error?.kind).toBe("usage_limit");
		await adapter.dispose();
	});

	it("a refusal the Claude agent reports with no window is a limit by the CLI's wording, and a passing rate limit is not", async () => {
		const failed = async (message: string) => {
			const agent = new FakeAcpAgent();
			agent.promptFailure = {
				updates: [],
				error: { code: -32603, message, data: { errorKind: "rate_limit" } },
			};
			const { adapter, events } = startAdapter(agent);
			await flush();
			adapter.prompt([{ type: "text", text: "go" }]);
			await flush(20);
			await adapter.dispose();
			return {
				limit: sessionsOf(events)
					.flatMap((session) =>
						session.usageLimit ? [session.usageLimit] : [],
					)
					.at(-1),
				kind: events.flatMap((e) => (e.kind === "turn" ? [e.turn] : [])).at(-1)
					?.error?.kind,
			};
		};
		const refused = await failed(
			"Internal error: You've hit your Fable limit · resets Nov 24 at 2pm (America/Los_Angeles).",
		);
		expect(refused.kind).toBe("usage_limit");
		expect(refused.limit).toEqual({ hitAtMs: 1 });
		const passing = await failed(
			"Internal error: API Error: 429 Too many requests, slow down.",
		);
		expect(passing.limit).toBeUndefined();
		expect(passing.kind).not.toBe("usage_limit");
	});

	it.each([
		[
			"You’ve hit your usage limit. Upgrade to Pro or try again at 8:13 PM.",
			true,
		],
		["The user said: You've hit your usage limit.", false],
		["", false],
	] as const)("Usage refusal before a bare internal error: %s", async (reply, limited) => {
		const agent = new FakeAcpAgent();
		agent.promptFailure = {
			updates: [reply.slice(0, 9), reply.slice(9)].map((text) => ({
				sessionUpdate: "agent_message_chunk",
				content: { type: "text", text },
			})),
			error: { code: -32603, message: "Internal error" },
		};
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush(20);
		expect(sessionsOf(events).some((session) => session.usageLimit)).toBe(
			limited,
		);
		const turn = events
			.flatMap((e) => (e.kind === "turn" ? [e.turn] : []))
			.at(-1);
		expect(turn?.status).toBe("failed");
		expect(turn?.error?.kind === "usage_limit").toBe(limited);
		await adapter.dispose();
	});

	it.each([
		["Let me check.", "You've hit your usage limit.", true],
		["You've hit your usage limit.", "Something else failed.", false],
	] as const)("only the final reply counts before an internal error: %s then %s", async (first, last, limited) => {
		const agent = new FakeAcpAgent();
		agent.promptFailure = {
			updates: [first, last.slice(0, 8), last.slice(8)].map((text, index) => ({
				sessionUpdate: "agent_message_chunk",
				messageId: index === 0 ? "first" : "last",
				content: { type: "text", text },
			})),
			error: { code: -32603, message: "Internal error" },
		};
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush(20);
		expect(sessionsOf(events).some((session) => session.usageLimit)).toBe(
			limited,
		);
		await adapter.dispose();
	});

	it.each([
		[
			"omitted final content",
			[
				{
					sessionUpdate: "agent_message_chunk",
					messageId: "m",
					content: { type: "text", text: "You've hit your usage limit." },
				},
				{ sessionUpdate: "agent_message", messageId: "m" },
			],
		],
		[
			"multiple text blocks",
			[
				{
					sessionUpdate: "agent_message",
					messageId: "m",
					content: ["You've hit your ", "usage limit."].map((text) => ({
						type: "text",
						text,
					})),
				},
			],
		],
	] as const)("recognizes a refusal with %s", async (_, updates) => {
		const agent = new FakeAcpAgent();
		agent.promptFailure = {
			updates: [...updates],
			error: { code: -32603, message: "Internal error" },
		};
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush(20);
		expect(sessionsOf(events).some((s) => s.usageLimit)).toBe(true);
		await adapter.dispose();
	});

	it("an idle steer cannot inherit a refusal from the completed turn", async () => {
		const agent = new FakeAcpAgent();
		agent.insertOnPrompt = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "You've hit your usage limit." },
		});
		agent.holdInsertions = true;
		const steer = adapter.steer([{ type: "text", text: "next" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "end_turn",
		});
		agent.releaseInsertions();
		expect(await steer).toBe(true);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "error",
			error: { code: -32603, message: "Internal error" },
		});
		await flush();
		expect(
			events.flatMap((e) => (e.kind === "turn" ? [e.turn] : [])).at(-1)?.status,
		).toBe("failed");
		expect(sessionsOf(events).some((s) => s.usageLimit)).toBe(false);
		await adapter.dispose();
	});

	it("a quota refusal is a limit even when its words do not say so", async () => {
		const agent = new FakeAcpAgent();
		const words = "This API key's project budget is used up.";
		agent.promptFailure = {
			updates: [],
			error: { code: -32003, message: words, data: { poolId: "codex" } },
		};
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush(20);
		const turn = events
			.flatMap((e) => (e.kind === "turn" ? [e.turn] : []))
			.at(-1);
		expect(turn?.error?.kind).toBe("usage_limit");
		expect(turn?.error?.message).toBe(words);
		expect(
			sessionsOf(events).some((session) => session.usageLimit !== undefined),
		).toBe(true);
		await adapter.dispose();
	});

	it("a usage update with a null _meta still parses", () => {
		expect(
			acpUsageUpdateSchema.safeParse({ used: 1, size: 2, _meta: null }).success,
		).toBe(true);
	});

	it("a refusal the turn survived, or an allowed window, is not a limit", async () => {
		const agent = new FakeAcpAgent();
		agent.promptFailure = {
			updates: [
				{
					sessionUpdate: "usage_update",
					used: 100,
					size: 200000,
					_meta: { "_claude/rateLimit": { status: "allowed", resetsAt: 1 } },
				},
			],
			error: { code: -32603, message: "The model provider reported an error." },
		};
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush(20);
		expect(sessionsOf(events).some((session) => session.usageLimit)).toBe(
			false,
		);
	});

	it("bootstraps, streams a turn, and maps items", async () => {
		const agent = new FakeAcpAgent();
		let counter = 0;
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
			now: () => 1000,
			mintId: () => `id-${++counter}`,
		});

		const events: AdapterEvent[] = [];
		void collect(adapter.start({ cwd: "/work" }), events);
		await flush();

		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		const sessions = events.filter((e) => e.kind === "session");
		expect(
			sessions.map((e) => (e.kind === "session" ? e.session.status : null)),
		).toContain("idle");

		const items = events
			.filter((e) => e.kind === "item")
			.map((e) => (e.kind === "item" ? e.item : null));
		// The item is re-emitted with full text when the text stream flushes.
		const agentMessages = items.filter((i) => i?.kind === "agent_message");
		const agentMessage = agentMessages[agentMessages.length - 1];
		expect(
			agentMessage && "text" in agentMessage ? agentMessage.text : "",
		).toBe("Hello world");

		const toolCall = items.find((i) => i?.kind === "tool_call");
		expect(toolCall && "toolKind" in toolCall ? toolCall.toolKind : "").toBe(
			"read",
		);

		const textDeltas = events.filter((e) => e.kind === "delta");
		expect(textDeltas.length).toBe(2);

		const turns = events
			.filter((e) => e.kind === "turn")
			.map((e) => (e.kind === "turn" ? e.turn.status : null));
		expect(turns).toContain("running");
		expect(turns).toContain("completed");

		// initialize + session/new + session/prompt all went out.
		expect(agent.sent.map((f) => f.method)).toEqual([
			"initialize",
			"session/new",
			"session/prompt",
		]);

		await adapter.dispose();
	});

	it("steers a prompt into the running turn when the agent advertises it", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.steeringOutcome = "injected";
		agent.holdPrompts = true;
		const { adapter } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();

		expect(adapter.canSteer()).toBe(true);
		expect(await adapter.steer([{ type: "text", text: "and this" }])).toBe(
			true,
		);
		expect(agent.sent.at(-1)).toMatchObject({
			method: "_session/steering",
			params: {
				sessionId: "sess-1",
				prompt: [{ type: "text", text: "and this" }],
				_meta: { steering: { idleBehavior: "promptRequired" } },
			},
		});
		await adapter.dispose();
	});

	it("does not send a steer after Stop during its attachment read", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.steeringOutcome = "injected";
		agent.promptCapabilities = { embeddedContext: true };
		agent.holdPrompts = true;
		const { adapter } = startAdapter(
			agent,
			undefined,
			{},
			{
				resolveAttachment: async () => {
					adapter.cancelTurn();
					return {
						path: "/tmp/note.txt",
						mimeType: "text/plain",
						data: "",
						text: "private",
					};
				},
			},
		);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();
		const taken = await adapter.steer([
			{
				type: "attachment",
				attachmentId: "a1",
				name: "note.txt",
				mimeType: "text/plain",
			},
		]);
		expect(agent.sent.map((frame) => frame.method)).toContain("session/cancel");
		expect(taken).toBe(false);
		expect(agent.sent.map((frame) => frame.method)).not.toContain(
			"_session/steering",
		);
		await adapter.dispose();
	});

	it("does not forward a pending steer into the next turn", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.steeringOutcome = "injected";
		agent.holdPrompts = true;
		const { adapter } = startAdapter(
			agent,
			undefined,
			{},
			{
				resolveAttachment: async () => {
					agent.releasePrompts("end_turn");
					await flush();
					adapter.prompt([{ type: "text", text: "next" }]);
					await flush();
					return { path: "/tmp/note.txt", mimeType: "text/plain", data: "" };
				},
			},
		);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();
		const taken = await adapter.steer([
			{
				type: "attachment",
				attachmentId: "a1",
				name: "note.txt",
				mimeType: "text/plain",
			},
		]);
		expect(adapter.canSteer()).toBe(true);
		expect(taken).toBe(false);
		expect(agent.sent.map((frame) => frame.method)).not.toContain(
			"_session/steering",
		);
		await adapter.dispose();
	});

	it("v2 steering sends session/prompt while a turn runs", async () => {
		const agent = new FakeAcpAgent();
		agent.insertOnPrompt = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();
		const turns = () =>
			events.flatMap((e) => (e.kind === "turn" ? [e.turn] : []));
		const turnId = turns().at(-1)?.id;

		expect(adapter.canSteer()).toBe(true);
		expect(await adapter.steer([{ type: "text", text: "also X" }])).toBe(true);
		const prompts = agent.sent.filter((f) => f.method === "session/prompt");
		expect(prompts).toHaveLength(2);
		expect(prompts[1]?.params).toEqual({
			sessionId: "sess-1",
			prompt: [{ type: "text", text: "also X" }],
		});
		expect(agent.sent.map((f) => f.method)).not.toContain("_session/steering");
		expect(turns().every((turn) => turn.id === turnId)).toBe(true);
		expect(turns().at(-1)?.status).toBe("running");

		await adapter.dispose();
	});

	it("v2 idle in the same chunk as the insertion response completes the turn", async () => {
		const agent = new FakeAcpAgent();
		agent.insertOnPrompt = true;
		agent.idleWithInsertion = "end_turn";
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		const turn = events
			.flatMap((e) => (e.kind === "turn" ? [e.turn] : []))
			.at(-1);
		expect(turn?.status).toBe("completed");
		expect(sessionsOf(events).at(-1)?.status).toBe("idle");

		await adapter.dispose();
	});

	it("an idle from an earlier run does not end a v2 turn still in flight", async () => {
		const agent = new FakeAcpAgent();
		agent.insertOnPrompt = true;
		agent.holdInsertions = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();
		const lastTurn = () =>
			events.flatMap((e) => (e.kind === "turn" ? [e.turn] : [])).at(-1);

		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "end_turn",
		});
		agent.releaseInsertions();
		await flush();
		expect(lastTurn()?.status).toBe("running");

		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "end_turn",
		});
		await flush();
		expect(lastTurn()?.status).toBe("completed");

		await adapter.dispose();
	});

	it("v2 steer during the first prompt's flight tolerates a stopReason answer", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();

		expect(adapter.canSteer()).toBe(true);
		const steered = adapter.steer([{ type: "text", text: "also X" }]);
		await flush();
		agent.releasePrompts("end_turn");

		expect(await steered).toBe(true);
		await flush();
		const turns = events.flatMap((e) => (e.kind === "turn" ? [e.turn] : []));
		expect(new Set(turns.map((turn) => turn.id)).size).toBe(1);
		expect(turns.at(-1)?.status).toBe("completed");
		expect(
			agent.sent.filter((f) => f.method === "session/prompt"),
		).toHaveLength(2);

		await adapter.dispose();
	});

	it("v2 steer inserted after its run ended opens a new turn", async () => {
		const agent = new FakeAcpAgent();
		agent.insertOnPrompt = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();
		const turns = () =>
			events.flatMap((e) => (e.kind === "turn" ? [e.turn] : []));
		const firstId = turns().at(-1)?.id;

		agent.requestElicitation(
			{ _meta: { codex: { delivery: "async" } }, message: "Which project?" },
			9003,
		);
		await flush();
		agent.holdInsertions = true;
		const steered = adapter.steer([{ type: "text", text: "also X" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "end_turn",
		});
		agent.releaseInsertions();
		expect(await steered).toBe(true);
		await flush();

		const second = turns().at(-1);
		expect(turns().find((turn) => turn.id === firstId)).toBeDefined();
		expect(second?.id).not.toBe(firstId);
		expect(second?.status).toBe("running");
		expect(sessionsOf(events).at(-1)?.status).toBe("running");

		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "end_turn",
		});
		await flush();
		expect(turns().at(-1)).toMatchObject({
			id: second?.id,
			status: "completed",
		});

		expect(agent.responseTo(9003)?.error).toMatchObject({ code: -32800 });
		await adapter.dispose();
	});

	it("v2 steer inserted before its run ended opens no new turn", async () => {
		const agent = new FakeAcpAgent();
		agent.insertOnPrompt = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();

		agent.holdInsertions = true;
		const steered = adapter.steer([{ type: "text", text: "also X" }]);
		await flush();
		agent.releaseInsertions("end_turn");
		expect(await steered).toBe(true);
		await flush();

		const turns = events.flatMap((e) => (e.kind === "turn" ? [e.turn] : []));
		expect(new Set(turns.map((turn) => turn.id)).size).toBe(1);
		expect(turns.at(-1)?.status).toBe("completed");
		expect(sessionsOf(events).at(-1)?.status).toBe("idle");

		await adapter.dispose();
	});

	it("holds a steer until a running compaction settles", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.steeringOutcome = "injected";
		agent.holdPrompts = true;
		const { adapter } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();
		const compaction = {
			toolCallId: "compact-1",
			_meta: { jetbrains: { air: { contextCompaction: { version: 1 } } } },
		};
		agent.notify("sess-1", {
			sessionUpdate: "tool_call",
			title: "Compact conversation",
			kind: "think",
			status: "in_progress",
			...compaction,
		});
		await flush();

		let steered: boolean | undefined;
		void adapter.steer([{ type: "text", text: "and this" }]).then((taken) => {
			steered = taken;
		});
		await flush();
		expect(agent.sent.map((f) => f.method)).not.toContain("_session/steering");

		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			status: "completed",
			...compaction,
		});
		await flush();
		expect(steered).toBe(true);
		expect(agent.sent.at(-1)).toMatchObject({ method: "_session/steering" });
		await adapter.dispose();
	});

	it("advertises compaction updates and notices", async () => {
		const agent = new FakeAcpAgent();
		const { adapter } = startAdapter(agent);
		await flush();

		const initialize = agent.sent.find((f) => f.method === "initialize");
		expect(initialize?.params).toMatchObject({
			protocolVersion: 2,
			clientCapabilities: { session: { compaction: {}, notices: {} } },
		});
		expect(initialize?.params).not.toHaveProperty("clientCapabilities.plan");
		await adapter.dispose();
	});

	it("asks an agent held at v1 for v1, with the plan and boolean options its SDK router granted", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		const { adapter } = startAdapter(
			agent,
			undefined,
			{},
			{ protocolVersion: 1 },
		);
		await flush();

		const initialize = agent.sent.find((f) => f.method === "initialize");
		expect(initialize?.params).toMatchObject({
			protocolVersion: 1,
			clientCapabilities: {
				plan: {},
				session: {
					compaction: {},
					notices: {},
					configOptions: { boolean: {} },
				},
			},
		});
		await adapter.dispose();
	});

	it("shows a compaction as one notice and holds a steer until it settles", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.steeringOutcome = "injected";
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "compaction_update",
			compactionId: "c1",
			status: "in_progress",
		});
		await flush();
		expect(itemsOf(events).at(-1)).toMatchObject({
			id: "compaction:c1",
			kind: "notice",
			noticeKind: "compaction",
			text: "Compacting conversation history",
		});

		let steered: boolean | undefined;
		void adapter.steer([{ type: "text", text: "and this" }]).then((taken) => {
			steered = taken;
		});
		await flush();
		expect(agent.sent.map((f) => f.method)).not.toContain("_session/steering");

		agent.notify("sess-1", {
			sessionUpdate: "compaction_summary_chunk",
			compactionId: "c1",
			content: { type: "text", text: "The user asked for…" },
		});
		agent.notify("sess-1", {
			sessionUpdate: "compaction_update",
			compactionId: "c1",
			status: "completed",
		});
		await flush();
		expect(steered).toBe(true);
		const notices = itemsOf(events).filter((i) => i.kind === "notice");
		expect(new Set(notices.map((i) => i.id))).toEqual(
			new Set(["compaction:c1"]),
		);
		expect(notices.at(-1)).toMatchObject({
			text: "Conversation history was compacted",
			startedAtMs: notices[0]?.startedAtMs,
			completedAtMs: 1,
		});
		await adapter.dispose();
	});

	it("shows a failed compaction as an error with the agent's reason", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "compaction_update",
			compactionId: "c1",
			status: "failed",
			error: "Prompt is too long",
		});
		await flush();

		expect(itemsOf(events).at(-1)).toMatchObject({
			id: "compaction:c1",
			noticeKind: "error",
			text: "Could not compact conversation history: Prompt is too long",
		});
		await adapter.dispose();
	});

	it("shows an agent notice as a notice line, and an error notice as an error", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();
		const before = itemsOf(events).length;
		agent.notify("sess-1", {
			sessionUpdate: "notice",
			severity: "warning",
			title: "Fast mode is off",
			description: "It is not available for this model.",
		});
		agent.notify("sess-1", {
			sessionUpdate: "notice",
			severity: "error",
			title: "MCP server github failed to start",
		});
		await flush();

		expect(itemsOf(events).slice(before)).toMatchObject([
			{
				kind: "notice",
				noticeKind: "info",
				text: "Fast mode is off: It is not available for this model.",
			},
			{
				kind: "notice",
				noticeKind: "error",
				text: "MCP server github failed to start",
			},
		]);
		await adapter.dispose();
	});

	it("hides a task notification the model repeats, and a reply that is only that", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "watch CI" }]);
		await flush();
		const notification = [
			"<system-reminder>",
			"[SYSTEM NOTIFICATION - NOT USER INPUT]",
			"This is an automated background-task event, NOT a message from the user.",
			"",
			"<task-notification>",
			"<task-id>bpnxmf1pv</task-id>",
			"<status>completed</status>",
			'<summary>Monitor "wait for CI" stream ended</summary>',
			"</task-notification>",
			"</system-reminder>",
		].join("\n");
		const say = (messageId: string, text: string) => {
			for (let i = 0; i < text.length; i += 7)
				agent.notify("sess-1", {
					sessionUpdate: "agent_message_chunk",
					messageId,
					content: { type: "text", text: text.slice(i, i + 7) },
				});
		};
		say("m1", `Checking CI.\n\n${notification}\n\nCI passed.`);
		say("m2", notification);
		agent.releasePrompts("end_turn");
		await flush();

		const replies = itemsOf(events).filter((i) => i.kind === "agent_message");
		expect(new Set(replies.map((i) => i.id.split(":").at(-1)))).toEqual(
			new Set(["m1"]),
		);
		expect(replies.at(-1)).toMatchObject({
			text: "Checking CI.\n\nCI passed.",
		});
		const streamed = events
			.flatMap((e) => (e.kind === "delta" ? [e.delta.append] : []))
			.join("");
		expect(streamed).toBe("Checking CI.\n\nCI passed.");
		await adapter.dispose();
	});

	it("appends text that continues a reply after a tool call", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ protocolVersion: 1 },
		);
		await flush();
		adapter.prompt([{ type: "text", text: "check the history" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			messageId: "m1",
			content: { type: "text", text: "Checking." },
		});
		agent.notify("sess-1", {
			sessionUpdate: "tool_call",
			toolCallId: "tc-1",
			title: "git log",
			kind: "execute",
			status: "pending",
		});
		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			messageId: "m1",
			content: { type: "text", text: " Done." },
		});
		agent.releasePrompts("end_turn");
		await flush();

		const replies = itemsOf(events).filter((i) => i.kind === "agent_message");
		expect(replies.at(-1)).toMatchObject({ text: "Checking. Done." });
		await adapter.dispose();
	});

	it("appends a chunk that ends with the text streamed so far", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ protocolVersion: 1 },
		);
		await flush();
		adapter.prompt([{ type: "text", text: "add one and one" }]);
		await flush();

		for (const text of ["1", " + 1", " = 2"])
			agent.notify("sess-1", {
				sessionUpdate: "agent_message_chunk",
				messageId: "m1",
				content: { type: "text", text },
			});
		agent.releasePrompts("end_turn");
		await flush();

		const replies = itemsOf(events).filter((i) => i.kind === "agent_message");
		expect(replies.at(-1)).toMatchObject({ text: "1 + 1 = 2" });
		await adapter.dispose();
	});

	it("replays a compaction as a notice in its place, not as a user message", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.replayUpdates = [
			{
				sessionUpdate: "user_message_chunk",
				content: { type: "text", text: "fix the flaky test" },
			},
			{
				sessionUpdate: "agent_message_chunk",
				content: { type: "text", text: "On it." },
			},
			{
				sessionUpdate: "compaction_update",
				compactionId: "summary-uuid",
				status: "completed",
				summary: [{ type: "text", text: "The user asked to fix a test." }],
			},
			{
				sessionUpdate: "agent_message_chunk",
				content: { type: "text", text: "Fixed." },
			},
		];
		const { adapter, events } = startAdapter(agent, "sess-1");
		await flush(40);

		const items = itemsOf(events);
		expect(items.filter((i) => i.kind === "user_message")).toHaveLength(1);
		const startOf = (match: (item: Item) => boolean): number =>
			items.find(match)?.startedAtMs ?? Number.NaN;
		const compaction = startOf((i) => i.id === "compaction:summary-uuid");
		expect(startOf((i) => textOf(i) === "On it.")).toBeLessThan(compaction);
		expect(compaction).toBeLessThan(startOf((i) => textOf(i) === "Fixed."));
		await adapter.dispose();
	});

	it("does not steer into a turn that ended during its compaction", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.steeringOutcome = "injected";
		agent.holdPrompts = true;
		const { adapter } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "tool_call",
			toolCallId: "compact-1",
			title: "Compact conversation",
			status: "in_progress",
			_meta: { claudeCode: { toolName: "compact" } },
		});
		await flush();

		const steered = adapter.steer([{ type: "text", text: "and this" }]);
		agent.releasePrompts("end_turn");
		expect(await steered).toBe(false);
		expect(agent.sent.map((f) => f.method)).not.toContain("_session/steering");
		await adapter.dispose();
	});

	it("does not steer an agent that does not advertise it", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.holdPrompts = true;
		const { adapter } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();

		expect(adapter.canSteer()).toBe(false);
		expect(await adapter.steer([{ type: "text", text: "and this" }])).toBe(
			false,
		);
		expect(agent.sent.map((f) => f.method)).not.toContain("_session/steering");
		await adapter.dispose();
	});

	it("reports a steer the agent hands back as not taken", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.steeringOutcome = "promptRequired";
		agent.holdPrompts = true;
		const { adapter } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();

		expect(await adapter.steer([{ type: "text", text: "and this" }])).toBe(
			false,
		);
		await adapter.dispose();
	});

	describe("a prompt sent before the agent started", () => {
		const startGated = (agent: FakeAcpAgent, resume?: string) => {
			let launched = () => {};
			const started = startAdapter(
				agent,
				resume,
				{},
				{
					launch: () =>
						new Promise((resolve) => {
							launched = () => resolve({ command: "fake" });
						}),
				},
			);
			return { ...started, launched: () => launched() };
		};
		const turnsOf = (events: AdapterEvent[]) =>
			events.flatMap((e) => (e.kind === "turn" ? [e.turn] : []));
		const prompt = (adapter: AcpAdapter, text: string) =>
			adapter.prompt([{ type: "text", text }]);

		it("opens its turn at once, keeps the session starting, and runs under that turn", async () => {
			const agent = new FakeAcpAgent();
			const { adapter, events, launched } = startGated(agent);
			prompt(adapter, "hi");
			await flush();

			expect(turnsOf(events).map((turn) => turn.status)).toEqual(["running"]);
			expect(sessionsOf(events).map((s) => s.status)).toEqual(["starting"]);

			launched();
			await flush(40);

			expect(agent.sent.map((f) => f.method)).toContain("session/prompt");
			expect(new Set(turnsOf(events).map((turn) => turn.id)).size).toBe(1);
			expect(turnsOf(events).at(-1)?.status).toBe("completed");
			await adapter.dispose();
		});

		it("on a resume, is sent and completes", async () => {
			const agent = new FakeAcpAgent();
			const { adapter, events, launched } = startGated(agent, "sess-1");
			prompt(adapter, "hi");
			launched();
			await flush(40);

			expect(agent.sent.map((f) => f.method)).toContain("session/prompt");
			expect(turnsOf(events).at(-1)?.status).toBe("completed");
			expect(
				turnsOf(events).filter((t) => t.status === "running"),
			).toHaveLength(1);
			await adapter.dispose();
		});

		it("runs each of two prompts in order and leaves no turn running", async () => {
			const agent = new FakeAcpAgent();
			const { adapter, events, launched } = startGated(agent);
			prompt(adapter, "one");
			prompt(adapter, "two");
			launched();
			await flush(80);

			const prompts = agent.sent.filter((f) => f.method === "session/prompt");
			expect(prompts.map((f) => JSON.stringify(f.params))).toEqual([
				expect.stringContaining("one"),
				expect.stringContaining("two"),
			]);
			const last = new Map(
				turnsOf(events).map((turn) => [turn.id, turn.status]),
			);
			expect([...last.values()]).toEqual(["completed", "completed"]);
			await adapter.dispose();
		});

		it("cancelled, is never sent and ends interrupted, also when the agent is signed out", async () => {
			for (const signedOut of [false, true]) {
				const agent = new FakeAcpAgent();
				if (signedOut) agent.newSessionError = "Authentication required";
				const { adapter, events, launched } = startGated(agent);
				prompt(adapter, "hi");
				adapter.cancelTurn();
				launched();
				await flush(40);

				expect(agent.sent.map((f) => f.method)).not.toContain("session/prompt");
				expect(turnsOf(events).map((turn) => turn.status)).toEqual([
					"running",
					"interrupted",
				]);
				await adapter.dispose();
			}
		});

		it("fails once when the session cannot open", async () => {
			for (const error of ["Authentication required", "boom"]) {
				const agent = new FakeAcpAgent();
				agent.newSessionError = error;
				const { adapter, events, launched } = startGated(agent);
				prompt(adapter, "hi");
				launched();
				await flush(40);

				const turns = turnsOf(events);
				expect(new Set(turns.map((turn) => turn.id)).size).toBe(1);
				expect(turns.filter((t) => t.status === "failed")).toHaveLength(1);
				await adapter.dispose();
			}
		});
	});

	it("never emits an item with an empty turnId (history replay before any turn)", async () => {
		const agent = new FakeAcpAgent();
		let counter = 0;
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
			now: () => 1,
			mintId: () => `id-${++counter}`,
		});
		const events: AdapterEvent[] = [];
		void collect(adapter.start({ cwd: "/work" }), events);
		await flush();

		// Simulate the agent replaying a message with no prompt turn in flight.
		(
			agent as unknown as { deliver: (f: Record<string, unknown>) => void }
		).deliver({
			jsonrpc: "2.0",
			method: "session/update",
			params: {
				sessionId: "sess-1",
				update: {
					sessionUpdate: "agent_message_chunk",
					content: { type: "text", text: "old reply" },
				},
			},
		});
		await flush();

		const itemTurnIds = events
			.filter((e) => e.kind === "item")
			.map((e) => (e.kind === "item" ? e.turnId : ""));
		expect(itemTurnIds.length).toBeGreaterThan(0);
		expect(itemTurnIds.every((id) => id.length > 0)).toBe(true);

		await adapter.dispose();
	});

	it("fails the turn when its prompt cannot be built", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{
				resolveAttachment: () => {
					throw new Error("disk gone");
				},
			},
		);
		await flush(16);
		adapter.prompt([
			{
				type: "attachment",
				attachmentId: "a",
				name: "shot.png",
				mimeType: "image/png",
			},
		]);
		await flush(16);

		const turns = events.flatMap((event) =>
			event.kind === "turn" ? [event.turn] : [],
		);
		expect(agent.sent.map((f) => f.method)).not.toContain("session/prompt");
		expect(turns.pop()).toMatchObject({
			status: "failed",
			error: { message: "disk gone" },
		});

		await adapter.dispose();
	});

	it("reports a prompt cancelled while a quiet resume is still loading", async () => {
		const agent = new FakeAcpAgent();
		agent.holdResume = true;
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
		});
		const events: AdapterEvent[] = [];
		void collect(
			adapter.start({
				cwd: "/work",
				resume: { harnessSessionId: "sess-1", quiet: true },
			}),
			events,
		);
		await flush(16);
		adapter.prompt([{ type: "text", text: "go" }]);
		adapter.cancelTurn();
		await flush(16);

		expect(
			events.flatMap((event) =>
				event.kind === "turn" ? [event.turn.status] : [],
			),
		).toEqual(["running", "interrupted"]);

		await adapter.dispose();
	});

	it("keeps a replayed reply in its own turn when a queued prompt is cancelled", async () => {
		const agent = new FakeAcpAgent();
		agent.holdResume = true;
		const { adapter, events } = startAdapter(agent, "sess-1");
		await flush(16);
		agent.notify("sess-1", {
			sessionUpdate: "user_message_chunk",
			content: { type: "text", text: "old question" },
		});
		await flush(16);
		adapter.prompt([{ type: "text", text: "go" }]);
		adapter.cancelTurn();
		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "old answer" },
		});
		agent.notify("sess-1", {
			sessionUpdate: "user_message_chunk",
			content: { type: "text", text: "later question" },
		});
		await flush(16);

		const [question, answer] = events.flatMap((event) =>
			event.kind === "item" ? [event] : [],
		);
		expect(
			events.some(
				(event) => event.kind === "turn" && event.turn.status === "interrupted",
			),
		).toBe(true);
		expect(answer?.item.kind).toBe("agent_message");
		expect(answer?.turnId).toBe(question?.turnId);

		await adapter.dispose();
	});

	it("drops a prompt stopped during a quiet fork", async () => {
		const agent = new FakeAcpAgent();
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
		});
		const events: AdapterEvent[] = [];
		void collect(
			adapter.start({
				cwd: "/work",
				fork: { harnessSessionId: "sess-1", quiet: true },
			}),
			events,
		);
		adapter.prompt([{ type: "text", text: "go" }]);
		adapter.cancelTurn();
		await flush(60);
		expect(agent.sent.map((f) => f.method)).toContain("session/fork");
		expect(agent.sent.map((f) => f.method)).not.toContain("session/prompt");
		expect(
			events.flatMap((e) => (e.kind === "turn" ? [e.turn.status] : [])),
		).toEqual(["running", "interrupted"]);
		await adapter.dispose();
	});

	it("orders a prompt stopped before resume after the replayed history", async () => {
		const agent = new FakeAcpAgent();
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
		});
		const runtime = createTestRuntime({
			harnesses: new Map([["acp", () => adapter]]),
		});
		try {
			const { sessionId } = runtime.commands.createSession({
				commandId: crypto.randomUUID(),
				scopeId: "workspace",
				harness: "acp",
				cwd: "/work",
				resume: { harnessSessionId: "sess-1" },
			});
			const live = runtime.live.require(sessionId);
			live.prompt([{ type: "text", text: "stop me" }], crypto.randomUUID());
			live.cancelTurn();
			expect(await live.whenStarted()).toBe(true);
			const snapshot = reduceMany(
				emptySnapshot(),
				journalEnvelopes(runtime, sessionId),
			);
			expect(
				deriveTimeline(snapshot).map((group) => group.turn?.status),
			).toEqual(["completed", "completed", "interrupted"]);
		} finally {
			await runtime.dispose();
		}
	});

	it("drops a queued prompt on Stop before resume and accepts the next one", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent, "sess-1");
		adapter.prompt([{ type: "text", text: "go" }]);
		adapter.cancelTurn();
		adapter.cancelTurn();
		await flush(60);
		expect(
			events.filter(
				(e) =>
					e.kind === "turn" && !e.revision && e.turn.status === "interrupted",
			),
		).toHaveLength(1);
		expect(agent.sent.map((f) => f.method)).not.toContain("session/prompt");
		adapter.prompt([{ type: "text", text: "next" }]);
		await flush(40);
		expect(
			agent.sent.filter((f) => f.method === "session/prompt"),
		).toHaveLength(1);
		await adapter.dispose();
	});

	it("v2 resume replays with session/resume", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent, "sess-1");
		await flush(40);

		expect(agent.sent.map((f) => f.method)).toEqual([
			"initialize",
			"session/resume",
		]);
		expect(agent.sent[1]?.params).toEqual({
			sessionId: "sess-1",
			cwd: "/work",
			mcpServers: [],
			replayFrom: { type: "start" },
		});
		expect(
			itemsOf(events)
				.filter((item) => item.kind === "agent_message")
				.map(textOf)
				.filter(Boolean),
		).toEqual(["On it.", "Shipped."]);
		expect(sessionsOf(events).at(-1)?.harnessSessionId).toBe("sess-1");

		await adapter.dispose();
	});

	it("v2 resume falls back to a new session when not found", async () => {
		const agent = new FakeAcpAgent();
		agent.loadFails = true;
		const { adapter, events } = startAdapter(agent, "sess-1");
		await flush(40);

		expect(agent.sent.map((f) => f.method)).toEqual([
			"initialize",
			"session/resume",
			"session/new",
		]);
		expect(sessionsOf(events).map((s) => s.status)).not.toContain("dead");
		expect(sessionsOf(events).at(-1)?.status).toBe("idle");

		await adapter.dispose();
	});

	it("keeps replayed image parts separate from the user prompt", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		const link = "[@image](data:image/png;base64,AQID)";
		agent.replayUpdates = [
			...["Inspect ", "this", link, "then this", link].map((text) => ({
				sessionUpdate: "user_message_chunk",
				messageId: "u1",
				content: { type: "text", text },
			})),
			{
				sessionUpdate: "user_message",
				messageId: "u2",
				content: [{ type: "text", text: link }],
			},
		];
		const image = {
			type: "attachment" as const,
			attachmentId: "shot",
			name: "image.png",
			mimeType: "image/png",
		};
		const { adapter, events } = startAdapter(
			agent,
			"sess-1",
			{},
			{
				replayUserAttachment: (chunk) => (chunk === link ? image : null),
			},
		);
		await flush(40);
		await adapter.dispose();

		expect(
			itemsOf(events).filter((item) => item.kind === "user_message"),
		).toMatchObject([
			{
				content: [
					{ type: "text", text: "Inspect this" },
					image,
					{ type: "text", text: "then this" },
					image,
				],
			},
			{ content: [image] },
		]);
	});

	it("resumes a v1 session via session/load", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		const { adapter } = startAdapter(agent, "sess-1");
		await flush(40);

		expect(agent.sent.map((f) => f.method)).toEqual([
			"initialize",
			"session/load",
		]);
		expect(agent.sent[1]?.params).toEqual({
			sessionId: "sess-1",
			cwd: "/work",
			mcpServers: [],
		});

		await adapter.dispose();
	});

	it("reads a v2 agent's name from info", async () => {
		const agent = new FakeAcpAgent();
		agent.agentName = "paradev";
		agent.agentInfoField = "info";
		const { adapter } = startAdapter(agent);
		await flush();

		expect((adapter as unknown as { agentName: string | null }).agentName).toBe(
			"paradev",
		);

		await adapter.dispose();
	});

	it("keeps another session's updates out of a replay", async () => {
		const agent = new FakeAcpAgent();
		agent.foreignUpdateDuringLoad = {
			sessionUpdate: "tool_call",
			toolCallId: "stray-1",
			title: "ls",
			kind: "execute",
			status: "pending",
		};
		const { adapter, events } = startAdapter(agent, "sess-1");
		await flush();

		expect(
			itemsOf(events).some((i) => i.kind === "tool_call" && i.id === "stray-1"),
		).toBe(false);
		await adapter.dispose();
	});

	it("records the replayed transcript, user turns included", async () => {
		const agent = new FakeAcpAgent();
		let counter = 0;
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
			now: () => 1,
			mintId: () => `id-${++counter}`,
		});
		const events: AdapterEvent[] = [];
		void collect(
			adapter.start({ cwd: "/work", resume: { harnessSessionId: "sess-1" } }),
			events,
		);
		await flush(40);

		const items = events
			.filter((e) => e.kind === "item")
			.map((e) => (e.kind === "item" ? e.item : null));

		// The first one is the report: it used to be dropped entirely.
		const userMessage = items.find((i) => i?.kind === "user_message");
		expect(
			userMessage && "content" in userMessage ? userMessage.content : [],
		).toEqual([{ type: "text", text: "fix the flaky test" }]);

		// Complete without a later turn to flush it: nothing else is coming.
		const agentMessages = items.filter((i) => i?.kind === "agent_message");
		const agentMessage = agentMessages[agentMessages.length - 1];
		expect(
			agentMessage && "text" in agentMessage ? agentMessage.text : "",
		).toBe("Shipped.");

		await adapter.dispose();
	});

	it("gives each replayed user prompt its own turn, in order", async () => {
		const agent = new FakeAcpAgent();
		let counter = 0;
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
			// A replay arrives faster than the clock ticks, so ordering can never
			// lean on the timestamp alone.
			now: () => 1,
			mintId: () => `id-${++counter}`,
		});
		const events: AdapterEvent[] = [];
		void collect(
			adapter.start({ cwd: "/work", resume: { harnessSessionId: "sess-1" } }),
			events,
		);
		await flush(40);

		const text = (item: unknown): string => {
			const i = item as {
				kind: string;
				text?: string;
				content?: Array<{ text?: string }>;
			};
			return i.kind === "user_message"
				? (i.content?.[0]?.text ?? "")
				: (i.text ?? "");
		};
		const items = events
			.filter((e) => e.kind === "item")
			.map((e) =>
				e.kind === "item" ? { turnId: e.turnId, item: e.item } : null,
			)
			.filter((e) => e !== null);

		const turnOf = (wanted: string): string | undefined =>
			items.find((e) => text(e.item) === wanted)?.turnId;

		const firstPrompt = turnOf("fix the flaky test");
		const firstReply = turnOf("On it.");
		const secondPrompt = turnOf("now ship it");
		const secondReply = turnOf("Shipped.");

		// A prompt and the reply it drew belong together...
		expect(firstPrompt).toBe(firstReply);
		expect(secondPrompt).toBe(secondReply);
		// ...and the two exchanges must not collapse into one group, whose order
		// would then be decided by item id.
		expect(firstPrompt).not.toBe(secondPrompt);

		// Within a turn the prompt has to precede the reply it drew. Items that
		// share a millisecond are ordered by item id, and "agent_message" sorts
		// ahead of "user_message", so equal stamps put the answer first.
		const startOf = (wanted: string): number => {
			const hit = items.find((e) => text(e.item) === wanted);
			return (hit?.item as { startedAtMs: number }).startedAtMs;
		};
		expect(startOf("fix the flaky test")).toBeLessThan(startOf("On it."));
		expect(startOf("now ship it")).toBeLessThan(startOf("Shipped."));

		// Turn starts have to separate too, or the groups sort by turn id.
		const starts = events
			.filter((e) => e.kind === "turn")
			.map((e) => (e.kind === "turn" ? e.turn.startedAtMs : 0));
		expect(starts.length).toBe(2);
		expect(starts[1]).toBeGreaterThan(starts[0] as number);

		await adapter.dispose();
	});

	it("opens a new session when there is no transcript to resume", async () => {
		const agent = new FakeAcpAgent();
		agent.loadFails = true;
		agent.protocolVersion = 1;
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
			now: () => 1,
			mintId: () => "x",
		});
		const events: AdapterEvent[] = [];
		void collect(
			adapter.start({ cwd: "/work", resume: { harnessSessionId: "sess-1" } }),
			events,
		);
		await flush(40);

		// An agent that was never prompted has nothing to load, so the chat has
		// to open one rather than stall on an error nobody can act on.
		expect(agent.sent.map((f) => f.method)).toEqual([
			"initialize",
			"session/load",
			"session/new",
		]);
		const statuses = events
			.filter((e) => e.kind === "session")
			.map((e) => (e.kind === "session" ? e.session.status : null));
		expect(statuses).toContain("idle");
		expect(statuses).not.toContain("dead");

		// The caller asked for sess-1 and did not get it; it has to be told which
		// session the chat actually ended up on, or its stored id stays dead.
		const bound = events
			.filter((e) => e.kind === "session")
			.map((e) =>
				e.kind === "session" ? e.session.harnessSessionId : undefined,
			)
			.filter((id) => id !== undefined)
			.pop();
		expect(bound).toBe("sess-1");

		// Quietly: an error the reader cannot act on is worse than a plain note.
		const notice = events
			.filter((e) => e.kind === "item")
			.map((e) => (e.kind === "item" ? e.item : null))
			.find((i) => i?.kind === "notice");
		expect(notice && "noticeKind" in notice ? notice.noticeKind : "").toBe(
			"info",
		);

		await adapter.dispose();
	});

	it("asks for the newest protocol version it speaks", async () => {
		const agent = new FakeAcpAgent();
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
			now: () => 1,
			mintId: () => "x",
		});
		void collect(adapter.start({ cwd: "/work" }), []);
		await flush();

		const initialize = agent.sent.find((f) => f.method === "initialize");
		expect(
			(initialize?.params as { protocolVersion?: number })?.protocolVersion,
		).toBe(2);

		await adapter.dispose();
	});

	// An agent that only speaks v1 answers 1, and the session has to run on
	// that rather than on what was asked for.
	it("runs on the version the agent answers with", async () => {
		for (const version of [1, 2]) {
			const agent = new FakeAcpAgent();
			agent.protocolVersion = version;
			const adapter = new AcpAdapter({
				command: "fake",
				createTransport: (_opts, handlers) => agent.transport(handlers),
				now: () => 1,
				mintId: () => "x",
			});
			const events: AdapterEvent[] = [];
			void collect(adapter.start({ cwd: "/work" }), events);
			await flush(40);

			// Whatever it settled on, the session still opens and works.
			const statuses = events
				.filter((e) => e.kind === "session")
				.map((e) => (e.kind === "session" ? e.session.status : null));
			expect(statuses).toContain("idle");
			expect(statuses).not.toContain("dead");
			await adapter.dispose();
		}
	});

	it("starts a fork by copying the session in its own process, then opening the copy", async () => {
		const forking = new FakeAcpAgent();
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => forking.transport(handlers),
			now: () => 1,
			mintId: () => "x",
		});
		const events: AdapterEvent[] = [];
		void collect(
			adapter.start({
				cwd: "/work",
				fork: { harnessSessionId: "sess-source" },
			}),
			events,
		);
		await flush(40);
		expect(adapter.canFork()).toBe(true);
		const methods = forking.sent.map((f) => f.method);
		expect(methods).not.toContain("session/new");
		const forkFrame = forking.sent.find((f) => f.method === "session/fork");
		expect(forkFrame?.params).toMatchObject({ sessionId: "sess-source" });
		const opened = forking.sent.find(
			(f) => f.method === "session/load" || f.method === "session/resume",
		);
		expect(opened?.params).toMatchObject({ sessionId: "sess-forked" });
		expect(methods.indexOf(opened?.method ?? "")).toBeGreaterThan(
			methods.indexOf("session/fork"),
		);
		expect(sessionsOf(events).at(-1)).toMatchObject({
			harnessSessionId: "sess-forked",
		});
		await adapter.dispose();

		// An agent that advertises no fork capability is never asked.
		const plain = new FakeAcpAgent();
		plain.sessionCapabilities = null;
		const second = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => plain.transport(handlers),
			now: () => 1,
			mintId: () => "x",
		});
		const secondEvents: AdapterEvent[] = [];
		void collect(
			second.start({ cwd: "/work", fork: { harnessSessionId: "sess-source" } }),
			secondEvents,
		);
		await flush(40);
		expect(second.canFork()).toBe(false);
		expect(plain.sent.map((f) => f.method)).not.toContain("session/fork");
		expect(sessionsOf(secondEvents).map((session) => session.status)).toContain(
			"dead",
		);
		await second.dispose();
	});

	it("forks at a message only for an agent known to honour the cut, and opens it quietly", async () => {
		const replayed = new FakeAcpAgent();
		replayed.replayUpdates = [
			{
				sessionUpdate: "agent_message_chunk",
				messageId: "msg_1",
				content: { type: "text", text: "earlier reply" },
			},
			{
				sessionUpdate: "agent_message_chunk",
				messageId: "msg_1",
				content: { type: "text", text: ", continued" },
			},
		];
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => replayed.transport(handlers),
			now: () => 1,
			mintId: () => "x",
			forkAtMessage: true,
		});
		const events: AdapterEvent[] = [];
		void collect(
			adapter.start({
				cwd: "/work",
				fork: {
					harnessSessionId: "sess-source",
					cut: { upToMessageId: "msg_1" },
					quiet: true,
				},
			}),
			events,
		);
		await flush(40);
		expect(adapter.canFork({ upToMessageId: "msg_1" })).toBe(true);
		const forkFrame = replayed.sent.find((f) => f.method === "session/fork");
		expect(
			(forkFrame?.params as { _meta?: unknown } | undefined)?._meta,
		).toEqual({
			jetbrains: { air: { fork: { version: 1, messageId: "msg_1" } } },
		});
		expect(itemsOf(events)).toEqual([]);
		expect(events.filter((event) => event.kind === "delta")).toEqual([]);
		await adapter.dispose();

		const ignoring = new FakeAcpAgent();
		const unsure = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => ignoring.transport(handlers),
			now: () => 1,
			mintId: () => "x",
		});
		const unsureEvents: AdapterEvent[] = [];
		void collect(
			unsure.start({
				cwd: "/work",
				fork: {
					harnessSessionId: "sess-source",
					cut: { upToMessageId: "msg_1" },
				},
			}),
			unsureEvents,
		);
		await flush(40);
		expect(unsure.canFork()).toBe(true);
		expect(unsure.canFork({ upToMessageId: "msg_1" })).toBe(false);
		expect(ignoring.sent.map((f) => f.method)).not.toContain("session/fork");
		expect(sessionsOf(unsureEvents).map((session) => session.status)).toContain(
			"dead",
		);
		await unsure.dispose();
	});

	it("ends a fork the agent refuses with a notice, not a new conversation", async () => {
		const refusing = new FakeAcpAgent();
		refusing.forkError = "Fork point message msg_9 was not found";
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => refusing.transport(handlers),
			now: () => 1,
			mintId: () => "x",
		});
		const events: AdapterEvent[] = [];
		void collect(
			adapter.start({
				cwd: "/work",
				fork: { harnessSessionId: "sess-source" },
			}),
			events,
		);
		await flush(40);
		const methods = refusing.sent.map((f) => f.method);
		expect(methods).not.toContain("session/new");
		expect(methods).not.toContain("session/load");
		expect(sessionsOf(events).map((session) => session.status)).toContain(
			"dead",
		);
		expect(JSON.stringify(itemsOf(events))).toContain(
			"Could not branch this conversation",
		);
		await adapter.dispose();
	});

	it.each([
		["a sign-in error from the fork", { forkError: "Authentication required" }],
		[
			"a copy the agent cannot find",
			{
				forkLoadError: {
					code: -32002,
					message: "Resource not found: sess-forked",
				},
			},
		],
	])("ends a fork on %s instead of starting another chat", async (_, failure) => {
		const agent = Object.assign(new FakeAcpAgent(), failure);
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
			now: () => 1,
			mintId: () => "x",
		});
		const events: AdapterEvent[] = [];
		void collect(
			adapter.start({
				cwd: "/work",
				fork: { harnessSessionId: "sess-source" },
			}),
			events,
		);
		await flush(40);
		expect(agent.sent.map((f) => f.method)).not.toContain("session/new");
		expect(sessionsOf(events).at(-1)?.status).toBe("dead");
		await adapter.dispose();
	});

	it("keeps the agent's id on the messages it streams", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			messageId: "msg_7",
			content: { type: "text", text: "hello" },
		});
		await flush();
		expect(
			itemsOf(events).find((item) => item.id.endsWith(":msg_7")),
		).toMatchObject({ agentMessageId: "msg_7" });
		await adapter.dispose();
	});

	it("keeps a thought out of the reply that has the same message id", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "count" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "agent_thought_chunk",
			messageId: "msg_7",
			content: { type: "text", text: "Checking the recurrence." },
		});
		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			messageId: "msg_7",
			content: { type: "text", text: "153" },
		});
		agent.releasePrompts("end_turn");
		await flush();

		const items = itemsOf(events);
		expect(
			items.filter((item) => item.kind === "agent_message").at(-1),
		).toMatchObject({ text: "153" });
		expect(
			items.filter((item) => item.kind === "reasoning").at(-1),
		).toMatchObject({ text: "Checking the recurrence." });
		await adapter.dispose();
	});

	it("surfaces the agent's own slash commands", async () => {
		const agent = new FakeAcpAgent();
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
			now: () => 1,
			mintId: () => "x",
		});
		const events: AdapterEvent[] = [];
		void collect(adapter.start({ cwd: "/work" }), events);
		await flush();

		(
			agent as unknown as { deliver: (f: Record<string, unknown>) => void }
		).deliver({
			jsonrpc: "2.0",
			method: "session/update",
			params: {
				sessionId: "sess-1",
				update: {
					sessionUpdate: "available_commands_update",
					availableCommands: [
						{ name: "review", description: "Review the diff" },
						{
							name: "compact",
							description: "Compact the context",
							_meta: { command_category: "native" },
						},
						{
							name: "mcp:search",
							description: "Search",
							_meta: { command_category: "unknown" },
						},
						{ name: "", description: "dropped: no name" },
					],
				},
			},
		});
		await flush();

		const sessions = events
			.filter((e) => e.kind === "session")
			.map((e) => (e.kind === "session" ? e.session : null));
		const commands = sessions
			.map((s) => s?.availableCommands)
			.filter((c) => c !== undefined)
			.pop();
		expect(commands).toEqual([
			{ name: "review", description: "Review the diff" },
			{
				name: "compact",
				description: "Compact the context",
				category: "native",
			},
			{ name: "mcp:search", description: "Search" },
		]);

		await adapter.dispose();
	});

	it("ignores the user_message_chunk echo of a live prompt", async () => {
		const agent = new FakeAcpAgent();
		let counter = 0;
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
			now: () => 1,
			mintId: () => `id-${++counter}`,
		});
		const events: AdapterEvent[] = [];
		void collect(adapter.start({ cwd: "/work" }), events);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		(
			agent as unknown as { deliver: (f: Record<string, unknown>) => void }
		).deliver({
			jsonrpc: "2.0",
			method: "session/update",
			params: {
				sessionId: "sess-1",
				update: {
					sessionUpdate: "user_message_chunk",
					content: { type: "text", text: "hi" },
				},
			},
		});
		await flush();

		const userMessages = events
			.filter((e) => e.kind === "item")
			.map((e) => (e.kind === "item" ? e.item : null))
			.filter((i) => i?.kind === "user_message");
		expect(userMessages).toEqual([]);

		await adapter.dispose();
	});

	it("shows the plan that Claude sends only as the input of the approval", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		const { adapter, events } = startAdapter(agent);
		await flush();
		agent.requestPermissionWith(
			{
				toolCall: {
					toolCallId: "exit-plan",
					title: "Approve Plan",
					kind: "switch_mode",
					rawInput: { plan: "# Word count CLI\n\n1. Write wc.js\n" },
				},
				options: [
					{ optionId: "allow", name: "Yes", kind: "allow_once" },
					{ optionId: "deny", name: "No, keep planning", kind: "reject_once" },
				],
			},
			9001,
		);
		await flush();
		expect(
			itemsOf(events).find((item) => item.kind === "approval_request"),
		).toMatchObject({
			targetItemId: "exit-plan",
			detail: [{ type: "text", text: "# Word count CLI\n\n1. Write wc.js" }],
		});
		await adapter.dispose();
	});

	it("keeps the proposed edit that Antigravity sends only with the approval", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		const { adapter, events } = startAdapter(agent);
		await flush();
		const diff = {
			type: "diff",
			path: "/work/file.txt",
			oldText: "before",
			newText: "after",
		};
		agent.requestPermissionWith(
			{
				toolCall: {
					toolCallId: "edit",
					title: "File file.txt",
					kind: "edit",
					content: [diff],
				},
				options: [
					{ optionId: "allow", name: "Allow", kind: "allow_once" },
					{ optionId: "deny", name: "Deny", kind: "reject_once" },
				],
			},
			9001,
		);
		await flush();
		expect(
			itemsOf(events).find((item) => item.kind === "approval_request"),
		).toMatchObject({
			targetItemId: "edit",
			status: "pending",
			detail: [diff],
		});
		await adapter.dispose();
	});

	it("does not create history turns for session settings or slash commands", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "config_option_update",
			configOptions: [],
		});
		agent.notify("sess-1", {
			sessionUpdate: "available_commands_update",
			availableCommands: [{ name: "compact" }],
		});
		agent.notify("sess-1", {
			sessionUpdate: "current_mode_update",
			currentModeId: "plan",
		});
		await flush();
		expect(sessionsOf(events)).toContainEqual({
			availableCommands: [{ name: "compact" }],
		});
		expect(sessionsOf(events).at(-1)?.modeId).toBe("plan");
		expect(events.some((event) => event.kind === "turn")).toBe(false);
		await adapter.dispose();
	});

	it("surfaces a permission request and forwards the selected option", async () => {
		const agent = new FakeAcpAgent();
		let counter = 0;
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
			now: () => 1,
			mintId: () => `id-${++counter}`,
		});
		const events: AdapterEvent[] = [];
		void collect(adapter.start({ cwd: "/work" }), events);
		await flush();
		adapter.prompt([{ type: "text", text: "run" }]);
		await flush();

		agent.requestPermission("sess-1", "tc-1");
		await flush();

		const approval = events
			.filter((e) => e.kind === "item")
			.map((e) => (e.kind === "item" ? e.item : null))
			.find((i) => i?.kind === "approval_request");
		expect(approval?.id).toBe("approval:tc-1");

		adapter.respondToApproval("approval:tc-1", {
			type: "option",
			optionId: "allow",
		});
		await flush();

		const response = agent.lastPermissionResponse();
		expect(response?.result).toEqual({
			outcome: { outcome: "selected", optionId: "allow" },
		});

		await adapter.dispose();
	});

	it("advertises form and url elicitation and answers a question form", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		const initialize = agent.sent.find((f) => f.method === "initialize");
		expect(initialize?.params).toMatchObject({
			clientCapabilities: { elicitation: { form: {}, url: {} } },
			capabilities: { elicitation: { form: {}, url: {} } },
		});

		const requestId = agent.requestElicitation({
			toolCallId: "tc-ask",
			message: "Which database?",
			requestedSchema: {
				type: "object",
				properties: {
					question_0: {
						type: "string",
						title: "Database",
						oneOf: [
							{ const: "Postgres", title: "Postgres", description: "SQL" },
							{ const: "Redis", title: "Redis" },
						],
					},
					question_0_custom: { type: "string", title: "Other" },
				},
			},
		});
		await flush();

		const approval = itemsOf(events).find((i) => i.kind === "approval_request");
		expect(sessionsOf(events).at(-1)?.status).toBe("awaiting_input");
		expect(approval).toMatchObject({
			targetItemId: "tc-ask",
			form: {
				message: "Which database?",
				fields: [
					{
						id: "question_0",
						title: "Database",
						input: "single",
						options: [
							{ value: "Postgres", label: "Postgres", description: "SQL" },
							{ value: "Redis", label: "Redis" },
						],
					},
					{ id: "question_0_custom", title: "Other", input: "text" },
				],
			},
		});

		adapter.respondToApproval(approval?.id ?? "", {
			type: "form",
			values: { question_0: "Redis" },
		});
		await flush();

		expect(agent.responseTo(requestId)?.result).toEqual({
			action: "accept",
			content: { question_0: "Redis" },
		});

		await adapter.dispose();
	});

	it("keeps working while a Codex async question is open and forwards the answer", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush();

		const requestId = agent.requestElicitation({
			_meta: { codex: { delivery: "async" } },
			message: "Which database?",
			requestedSchema: { properties: { database: { type: "string" } } },
		});
		agent.notify("sess-1", { sessionUpdate: "state_update", state: "running" });
		await flush();

		const question = itemsOf(events).find(
			(item) => item.kind === "approval_request",
		);
		expect(question).toMatchObject({
			status: "pending",
			form: { nonBlocking: true },
		});
		expect(sessionsOf(events).map((s) => s.status)).not.toContain(
			"awaiting_input",
		);
		expect(agent.responseTo(requestId)).toBeUndefined();

		adapter.respondToApproval(question?.id ?? "", {
			type: "form",
			values: { database: "Redis" },
		});
		await flush();
		expect(agent.responseTo(requestId)?.result).toEqual({
			action: "accept",
			content: { database: "Redis" },
		});
		expect(sessionsOf(events).at(-1)?.status).toBe("running");
		await adapter.dispose();
	});

	async function openQuestion(
		protocolVersion: number,
		properties: Record<string, unknown> = { database: { type: "string" } },
	) {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = protocolVersion;
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush();
		const requestId = agent.requestElicitation({
			_meta: { codex: { delivery: "async" } },
			message: "Which database?",
			requestedSchema: { properties },
		});
		await flush();
		const latest = () =>
			itemsOf(events)
				.filter((item) => item.kind === "approval_request")
				.at(-1);
		const turns = () =>
			events.flatMap((event) => (event.kind === "turn" ? [event.turn] : []));
		const answer = () =>
			adapter.respondToApproval(latest()?.id ?? "", {
				type: "form",
				values: { database: "Redis" },
			});
		return { agent, adapter, events, requestId, latest, turns, answer };
	}

	it("surfaces an explicit v2 action while an optional question is pending", async () => {
		const { agent, adapter, events } = await openQuestion(2);
		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "requires_action",
		});
		await flush();
		expect(sessionsOf(events).at(-1)).toMatchObject({
			status: "awaiting_input",
			awaitingOptionalInput: false,
		});
		await adapter.dispose();
	});

	it("leaves only the new turn's questions after a successful follow-up", async () => {
		const { agent, adapter, requestId, events } = await openQuestion(1);
		agent.releasePrompts("end_turn");
		await flush();
		expect(sessionsOf(events).at(-1)?.awaitingOptionalInput).toBe(true);
		adapter.prompt([{ type: "text", text: "Change direction" }]);
		await flush();
		agent.requestElicitation(
			{ _meta: { codex: { delivery: "async" } }, message: "Which project?" },
			9003,
		);
		await flush();
		agent.releasePrompts("end_turn");
		await flush();
		expect(
			itemsOf(events)
				.filter(
					(item) =>
						item.kind === "approval_request" && item.title === "Which project?",
				)
				.at(-1),
		).toMatchObject({ status: "pending" });
		expect(agent.responseTo(requestId)?.error).toMatchObject({ code: -32800 });
		expect(agent.responseTo(9003)).toBeUndefined();
		await adapter.dispose();
	});

	it("keeps a prior question open when the follow-up fails", async () => {
		const { agent, adapter, requestId, latest } = await openQuestion(1);
		agent.releasePrompts("end_turn");
		await flush();
		adapter.prompt([{ type: "text", text: "Try another project" }]);
		await flush();
		agent.failHeldPrompts(-32603, "failed");
		await flush();
		expect(agent.responseTo(requestId)).toBeUndefined();
		expect(latest()?.status).toBe("pending");
		await adapter.dispose();
	});

	it.each([
		"end_turn",
		"error",
	])("waits for v2 completion (%s) to retire previous questions", async (stopReason) => {
		const { agent, adapter, latest } = await openQuestion(2);
		agent.releasePrompts("end_turn");
		await flush();
		agent.holdPrompts = false;
		agent.insertOnPrompt = true;
		adapter.prompt([{ type: "text", text: "Change direction" }]);
		await flush();
		expect(latest()?.status).toBe("pending");
		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason,
		});
		await flush();
		expect(latest()?.status).toBe(stopReason === "error" ? "pending" : "stale");
		await adapter.dispose();
	});

	it("keeps sibling questions when a late answer starts a new turn", async () => {
		const { agent, adapter, answer, requestId } = await openQuestion(1);
		agent.requestElicitation(
			{
				_meta: { codex: { delivery: "async" } },
				message: "Which project?",
				requestedSchema: { properties: { database: { type: "string" } } },
			},
			9003,
		);
		agent.releasePrompts("end_turn");
		await flush();
		answer();
		await flush();
		agent.releasePrompts("end_turn");
		await flush();
		expect(agent.responseTo(9003)?.result).toEqual({ action: "cancel" });
		expect(agent.responseTo(requestId)).toBeUndefined();
		await adapter.dispose();
	});

	it("keeps a late v1 answer in one tracked prompt and ignores a repeated submission", async () => {
		const { agent, adapter, events, requestId, latest, turns, answer } =
			await openQuestion(1);
		agent.releasePrompts("end_turn");
		await flush();
		expect(latest()?.status).toBe("pending");
		expect(sessionsOf(events).at(-1)?.status).toBe("awaiting_input");
		expect(agent.responseTo(requestId)).toBeUndefined();
		const first = turns().at(-1);
		answer();
		answer();
		await flush();
		expect(latest()?.status).toBe("answered");
		expect(agent.responseTo(requestId)?.result).toEqual({ action: "cancel" });
		const prompts = agent.sent.filter((f) => f.method === "session/prompt");
		expect(prompts).toHaveLength(2);
		expect(prompts.at(-1)?.params).toMatchObject({
			prompt: [
				{
					type: "text",
					text: "> Which database?\n\nRedis",
				},
			],
		});
		expect(turns().at(-1)?.id).not.toBe(first?.id);
		expect(turns().at(-1)?.status).toBe("running");
		agent.releasePrompts("end_turn");
		await flush();
		expect(turns().at(-1)?.status).toBe("completed");
		await adapter.dispose();
	});

	it("accepts an empty optional v1 answer after completion without sending a prompt", async () => {
		const { agent, adapter, events, requestId, latest } = await openQuestion(1);
		agent.releasePrompts("end_turn");
		await flush();
		adapter.respondToApproval(latest()?.id ?? "", { type: "form", values: {} });
		await flush();
		expect(agent.responseTo(requestId)?.result).toEqual({
			action: "accept",
			content: {},
		});
		expect(latest()?.status).toBe("answered");
		expect(sessionsOf(events).at(-1)?.status).toBe("idle");
		expect(
			agent.sent.filter((f) => f.method === "session/prompt"),
		).toHaveLength(1);
		await adapter.dispose();
	});

	it("keeps an earlier question recoverable when a follow-up is stopped before dispatch", async () => {
		const { agent, adapter, events, latest } = await openQuestion(1);
		agent.releasePrompts("end_turn");
		await flush();
		adapter.prompt([{ type: "text", text: "one more thing" }]);
		adapter.cancelTurn();
		await flush();
		expect(latest()?.status).toBe("pending");
		expect(sessionsOf(events).at(-1)?.status).toBe("awaiting_input");
		expect(
			agent.sent.filter((f) => f.method === "session/prompt"),
		).toHaveLength(1);
		await adapter.dispose();
	});

	it("keeps commas inside individual choices in a late v1 reply", async () => {
		const { agent, adapter, latest } = await openQuestion(1, {
			database: {
				type: "array",
				items: { enum: ["Redis, hosted", "Redis", "hosted", "SQLite"] },
			},
		});
		agent.releasePrompts("end_turn");
		await flush();
		adapter.respondToApproval(latest()?.id ?? "", {
			type: "form",
			values: { database: ["Redis, hosted", "SQLite"] },
		});
		await flush();
		const prompts = agent.sent.filter((f) => f.method === "session/prompt");
		expect(prompts).toHaveLength(2);
		expect(prompts.at(-1)?.params).toMatchObject({
			prompt: [
				{
					type: "text",
					text: "> Which database?\n\n- Redis, hosted\n- SQLite",
				},
			],
		});
		await adapter.dispose();
	});

	it("keeps the original question on a late note-only answer", async () => {
		const { agent, adapter, latest } = await openQuestion(1, {
			question_0: {
				type: "string",
				title: "Which database?",
				enum: ["Redis", "SQLite"],
			},
			question_0_note: {
				type: "string",
				title: "Additional answer or note",
				_meta: { codex: { role: "user_note", questionId: "question_0" } },
			},
		});
		agent.releasePrompts("end_turn");
		await flush();
		expect(latest()).toMatchObject({
			form: {
				fields: [
					{ id: "question_0" },
					{ id: "question_0_note", noteFor: "question_0" },
				],
			},
		});
		adapter.respondToApproval(latest()?.id ?? "", {
			type: "form",
			values: { question_0_note: "Postgres" },
		});
		await flush();
		expect(
			agent.sent.filter((f) => f.method === "session/prompt").at(-1)?.params,
		).toMatchObject({
			prompt: [
				{
					type: "text",
					text: "> Which database?\n\nPostgres",
				},
			],
		});
		await adapter.dispose();
	});

	it("tracks the v2 turn the agent starts for an idle answer", async () => {
		const { agent, adapter, requestId, turns, answer } = await openQuestion(2);
		agent.releasePrompts("end_turn");
		await flush();
		const first = turns().at(-1);
		answer();
		await flush();
		expect(agent.responseTo(requestId)?.result).toEqual({
			action: "accept",
			content: { database: "Redis" },
		});
		expect(
			agent.sent.filter((f) => f.method === "session/prompt"),
		).toHaveLength(1);
		agent.notify("sess-1", { sessionUpdate: "state_update", state: "running" });
		await flush();
		expect(turns().at(-1)?.id).not.toBe(first?.id);
		expect(turns().at(-1)?.status).toBe("running");
		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "end_turn",
		});
		await flush();
		expect(turns().at(-1)?.status).toBe("completed");
		await adapter.dispose();
	});

	for (const reason of ["cancelled", "failed", "disposed"]) {
		it(`expires an async question when the run is ${reason}`, async () => {
			const { agent, adapter, latest, answer } = await openQuestion(1);
			if (reason === "cancelled") adapter.cancelTurn();
			else if (reason === "failed") agent.failHeldPrompts(-32603, "failed");
			else await adapter.dispose();
			await flush();
			expect(latest()?.status).toBe("stale");
			answer();
			await flush();
			expect(
				agent.sent.filter((f) => f.method === "session/prompt"),
			).toHaveLength(1);
			if (reason !== "disposed") await adapter.dispose();
		});
	}

	it("a blocking request takes priority until cancelled while an async question stays open", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush();
		const permissionId = agent.requestPermission("sess-1", "tc-1");
		const questionId = agent.requestElicitation({
			_meta: { codex: { delivery: "async" } },
			message: "Which database?",
		});
		await flush();
		expect(sessionsOf(events).at(-1)?.status).toBe("awaiting_input");
		expect(sessionsOf(events).at(-1)?.awaitingOptionalInput).toBe(false);
		agent.cancelRequest(permissionId);
		await flush();
		expect(sessionsOf(events).at(-1)?.status).toBe("running");
		expect(agent.responseTo(questionId)).toBeUndefined();
		await adapter.dispose();
	});

	it("types a generic form's answers by its schema", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		const requestId = agent.requestElicitation({
			message: "Configure",
			requestedSchema: {
				type: "object",
				required: ["confirm"],
				properties: {
					confirm: { type: "boolean", title: "Confirm" },
					count: { type: "integer" },
					ratio: { type: "number" },
					size: {
						type: "string",
						enum: ["s", "l"],
						enumNames: ["Small", "Large"],
					},
				},
			},
		});
		await flush();

		const approval = itemsOf(events).find((i) => i.kind === "approval_request");
		expect(approval).toMatchObject({
			targetItemId: null,
			form: {
				fields: [
					{ id: "confirm", input: "boolean", required: true },
					{ id: "count", input: "integer" },
					{ id: "ratio", input: "number" },
					{
						id: "size",
						input: "single",
						options: [
							{ value: "s", label: "Small" },
							{ value: "l", label: "Large" },
						],
					},
				],
			},
		});

		adapter.respondToApproval(approval?.id ?? "", {
			type: "form",
			values: { confirm: "true", count: "3", ratio: "2.5", size: "l" },
		});
		await flush();

		expect(agent.responseTo(requestId)?.result).toEqual({
			action: "accept",
			content: { confirm: true, count: 3, ratio: 2.5, size: "l" },
		});

		await adapter.dispose();
	});

	it("keeps a form pending when an answer misses a required field or is not a whole number", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		const requestId = agent.requestElicitation({
			message: "Configure",
			requestedSchema: {
				type: "object",
				required: ["confirm"],
				properties: {
					confirm: { type: "boolean" },
					count: { type: "integer" },
				},
			},
		});
		await flush();
		const approvalId =
			itemsOf(events).find((i) => i.kind === "approval_request")?.id ?? "";

		adapter.respondToApproval(approvalId, {
			type: "form",
			values: { count: "3" },
		});
		adapter.respondToApproval(approvalId, {
			type: "form",
			values: { confirm: "true", count: "3.9" },
		});
		await flush();
		expect(agent.responseTo(requestId)).toBeUndefined();

		adapter.respondToApproval(approvalId, {
			type: "form",
			values: { confirm: "false", count: "4" },
		});
		await flush();
		expect(agent.responseTo(requestId)?.result).toEqual({
			action: "accept",
			content: { confirm: false, count: 4 },
		});

		await adapter.dispose();
	});

	it("answers a form with decline for an allow and cancel for a cancel", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		const allowId = agent.requestElicitation({ message: "First" }, 9002);
		const cancelId = agent.requestElicitation({ message: "Second" }, 9003);
		await flush();

		const [first, second] = itemsOf(events).filter(
			(i) => i.kind === "approval_request",
		);
		adapter.respondToApproval(first?.id ?? "", { type: "accept" });
		adapter.respondToApproval(second?.id ?? "", { type: "cancel" });
		await flush();

		expect(agent.responseTo(allowId)?.result).toEqual({ action: "decline" });
		expect(agent.responseTo(cancelId)?.result).toEqual({ action: "cancel" });

		await adapter.dispose();
	});

	it("shows a url elicitation as a link card and returns the answer", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		const acceptId = agent.requestElicitation(
			{
				mode: "url",
				toolCallId: "tc-connect",
				elicitationId: "e-1",
				message: "Sign in to continue.",
				url: "https://example.com/connect",
			},
			9002,
		);
		const declineId = agent.requestElicitation(
			{
				mode: "url",
				elicitationId: "e-2",
				message: "Sign in",
				url: "http://example.com",
			},
			9003,
		);
		await flush();

		const [accepted, declined] = itemsOf(events).filter(
			(i) => i.kind === "approval_request",
		);
		expect(accepted).toMatchObject({
			targetItemId: "tc-connect",
			title: "Sign in to continue.",
			link: { url: "https://example.com/connect" },
			detail: [{ type: "text", text: "https://example.com/connect" }],
			status: "pending",
		});
		expect(accepted).not.toHaveProperty("form");
		expect(accepted).not.toHaveProperty("options");

		adapter.respondToApproval(accepted?.id ?? "", { type: "accept" });
		adapter.respondToApproval(declined?.id ?? "", { type: "decline" });
		await flush();

		expect(agent.responseTo(acceptId)?.result).toEqual({ action: "accept" });
		expect(agent.responseTo(declineId)?.result).toEqual({ action: "decline" });

		await adapter.dispose();
	});

	it("rejects a non-web url elicitation or a malformed one", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		const fileId = agent.requestElicitation(
			{ mode: "url", message: "Open", url: "file:///etc/passwd" },
			9002,
		);
		const missingId = agent.requestElicitation(
			{ mode: "url", message: "Open" },
			9003,
		);
		const malformedId = agent.requestElicitation({}, 9004);
		await flush();

		for (const id of [fileId, missingId, malformedId]) {
			expect(agent.responseTo(id)?.error).toMatchObject({ code: -32602 });
		}
		expect(
			itemsOf(events).some((i) => i.kind === "approval_request"),
		).toBeFalse();

		await adapter.dispose();
	});

	const answerPermission = async (
		options: { optionId: string; name: string; kind?: string }[],
		decision: Decision,
	) => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		agent.requestPermissionWith(
			{ toolCall: { toolCallId: "tc-1", title: "Run tests" }, options },
			9501,
		);
		await flush();
		adapter.respondToApproval("approval:tc-1", decision);
		await flush();
		const item = itemsOf(events)
			.filter((i) => i.id === "approval:tc-1")
			.at(-1);
		await adapter.dispose();
		return { result: agent.responseTo(9501)?.result, item };
	};
	const selected = (optionId: string) => ({
		outcome: { outcome: "selected", optionId },
	});
	const cancelled = { outcome: { outcome: "cancelled" } };

	it.each([
		"Yes, and don't ask again for node commands",
		"Yes, and do not ask again",
		"No more prompts",
	])("declines past an allow option labelled %p", async (name) => {
		const { result } = await answerPermission(
			[
				{ optionId: "allow-with-updates", name, kind: "allow_always" },
				{ optionId: "allow-once", name: "Yes", kind: "allow_once" },
				{ optionId: "reject", name: "Stop", kind: "reject_once" },
			],
			{ type: "decline" },
		);
		expect(result).toEqual(selected("reject"));
	});

	it("cancels a decline that no option fits", async () => {
		const { result, item } = await answerPermission(
			[
				{ optionId: "allow-once", name: "Yes", kind: "allow_once" },
				{ optionId: "block", name: "Block host", kind: "reject_always" },
			],
			{ type: "decline" },
		);
		expect(result).toEqual(cancelled);
		expect(item).toMatchObject({ decision: { type: "decline" } });
	});

	it("accepts once when a standing allow is listed first", async () => {
		const { result } = await answerPermission(
			[
				{ optionId: "proceed_always", name: "Allow", kind: "allow_always" },
				{ optionId: "proceed_once", name: "Allow", kind: "allow_once" },
				{ optionId: "cancel", name: "Reject", kind: "reject_once" },
			],
			{ type: "accept" },
		);
		expect(result).toEqual(selected("proceed_once"));
	});

	it("records a cancel for an accept that only a standing allow could answer", async () => {
		const { result, item } = await answerPermission(
			[
				{ optionId: "always", name: "Always allow", kind: "allow_always" },
				{ optionId: "reject", name: "Reject", kind: "reject_once" },
			],
			{ type: "accept" },
		);
		expect(result).toEqual(cancelled);
		expect(item).toMatchObject({
			status: "answered",
			decision: { type: "cancel" },
		});
	});

	it("answers both of two open requests for one tool call", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		const options = [{ optionId: "allow", name: "Yes", kind: "allow_once" }];
		const toolCall = { toolCallId: "tc-1", title: "Run tests" };
		agent.requestPermissionWith({ toolCall, options }, 9502);
		agent.requestPermissionWith({ toolCall, options }, 9503);
		await flush();

		const pending = itemsOf(events).filter(
			(item) => item.kind === "approval_request",
		);
		expect(pending.map((item) => item.targetItemId)).toEqual(["tc-1", "tc-1"]);
		for (const { id } of pending)
			adapter.respondToApproval(id, { type: "accept" });
		await flush();
		expect(agent.responseTo(9502)?.result).toEqual(selected("allow"));
		expect(agent.responseTo(9503)?.result).toEqual(selected("allow"));

		await adapter.dispose();
	});

	it("does not allow a permission request on a form decision", async () => {
		const agent = new FakeAcpAgent();
		const { adapter } = startAdapter(agent);
		await flush();

		agent.requestPermission("sess-1", "tc-1");
		await flush();
		adapter.respondToApproval("approval:tc-1", { type: "form", values: {} });
		await flush();

		expect(agent.lastPermissionResponse()?.result).toEqual({
			outcome: { outcome: "cancelled" },
		});

		await adapter.dispose();
	});

	it("cancels a turn's pending form when the turn ends", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "ask me" }]);
		await flush();

		const requestId = agent.requestElicitation({ message: "Which?" });
		await flush();
		agent.releasePrompts("cancelled");
		await flush();

		const approvals = itemsOf(events).filter(
			(i) => i.kind === "approval_request",
		);
		expect(approvals.at(-1)).toMatchObject({ status: "stale" });
		expect(agent.responseTo(requestId)?.result).toEqual({ action: "cancel" });

		await adapter.dispose();
	});

	it("marks a form stale when the agent cancels its request", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "ask me" }]);
		await flush();

		const requestId = agent.requestElicitation({ message: "Which?" });
		await flush();
		agent.cancelRequest(requestId);
		await flush();

		const approvals = itemsOf(events).filter(
			(i) => i.kind === "approval_request",
		);
		expect(approvals.at(-1)).toMatchObject({ status: "stale" });
		const statuses = events.flatMap((e) =>
			e.kind === "session" && e.session.status ? [e.session.status] : [],
		);
		expect(statuses.at(-1)).toBe("running");

		await adapter.dispose();
	});
});

describe("AcpAdapter on protocol v2", () => {
	// v2 dropped `tool_call`, so the only variant that can open one is the
	// update, and it has to create as well as amend.
	it("creates a tool call from a tool_call_update", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-9",
			name: "Read",
			title: "Read file",
			kind: "read",
			status: "in_progress",
			// v2 sends null for the fields it is not setting, and a null that fails
			// to parse would drop the whole update.
			content: null,
			locations: null,
		});
		await flush();

		const toolCall = itemsOf(events).find((i) => i.kind === "tool_call");
		expect(toolCall?.id).toBe("tc-9");
		expect(toolCall && "toolKind" in toolCall ? toolCall.toolKind : "").toBe(
			"read",
		);
		expect(toolCall && "toolName" in toolCall ? toolCall.toolName : "").toBe(
			"Read",
		);
		expect(toolCall && "status" in toolCall ? toolCall.status : "").toBe(
			"running",
		);

		await adapter.dispose();
	});

	it("keeps the agent's mark that a diff deletes its file", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-patch",
			title: "Edit files",
			kind: "edit",
			status: "completed",
			content: [
				{
					type: "diff",
					path: "/repo/old.ts",
					oldText: "gone\n",
					newText: "",
					_meta: { kind: "delete" },
				},
				{
					type: "diff",
					path: "/repo/kept.ts",
					oldText: "a\n",
					newText: "",
					_meta: { kind: "update" },
				},
			],
		});
		await flush();

		const toolCall = itemsOf(events).find((i) => i.kind === "tool_call");
		expect(toolCall && "content" in toolCall ? toolCall.content : []).toEqual([
			{
				type: "diff",
				path: "/repo/old.ts",
				oldText: "gone\n",
				newText: "",
				deleted: true,
			},
			{ type: "diff", path: "/repo/kept.ts", oldText: "a\n", newText: "" },
		]);

		await adapter.dispose();
	});

	it("keeps Codex MCP calls separate from commands across sparse result updates", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		const start = {
			sessionUpdate: "tool_call",
			toolCallId: "tc-mcp",
			title: "superhuman: get_thread",
			kind: "execute",
			status: "in_progress",
			rawInput: { server: "superhuman", tool: "get_thread", arguments: {} },
		};
		agent.notify("sess-1", { ...start, _meta: { is_mcp_tool_call: true } });
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: start.toolCallId,
			status: "failed",
			rawOutput: { error: { message: "Thread unavailable" }, result: null },
		});
		agent.notify("sess-1", { ...start, toolCallId: "tc-command" });
		await flush();

		const calls = itemsOf(events).filter((i) => i.kind === "tool_call");
		const mcp = {
			toolKind: "other",
			toolName: "superhuman/get_thread",
			mcpServer: { name: "superhuman", tool: "get_thread" },
		};
		expect(calls[0]).toMatchObject({ ...mcp, status: "running" });
		expect(calls[1]).toMatchObject({
			...mcp,
			status: "failed",
			content: [{ type: "text", text: "Thread unavailable" }],
		});
		expect(calls[2]).toMatchObject({ toolKind: "execute" });
		expect(calls[2]).not.toHaveProperty("mcpServer");
		await adapter.dispose();
	});

	it("exposes a Codex MCP result to plugin connection and permission cards", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		const result = {
			content: [
				{ type: "text", text: "Sign in to continue" },
				{ type: "resource_link", uri: "https://example.test/login" },
			],
			structuredContent: { paradevConnectRequest: { plugin: "linear" } },
		};
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-auth",
			_meta: { is_mcp_tool_call: true },
			rawInput: { server: "linear", tool: "authenticate", arguments: {} },
			rawOutput: { result, error: null },
			status: "completed",
		});
		await flush();
		expect(itemsOf(events).find((i) => i.kind === "tool_call")).toMatchObject({
			mcpServer: { name: "linear", tool: "authenticate" },
			rawOutput: result,
			content: [
				result.content[0],
				{
					type: "text",
					text: JSON.stringify(
						{
							content: [result.content[1]],
							structuredContent: result.structuredContent,
						},
						null,
						2,
					),
				},
			],
		});
		await adapter.dispose();
	});

	it("stores a cut copy of a large Codex MCP result", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		const text = `HEAD${"x".repeat(1_000_000)}TAIL`;
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-rows",
			_meta: { is_mcp_tool_call: true },
			rawInput: { server: "neon", tool: "run_sql", arguments: {} },
			rawOutput: { result: { content: [{ type: "text", text }] }, error: null },
			status: "completed",
		});
		await flush();
		const call = itemsOf(events).find((i) => i.kind === "tool_call");
		expect(call).toMatchObject({
			toolName: "neon/run_sql",
			status: "completed",
			content: [{ type: "text", text: expect.stringMatching(/^HEAD.*TAIL$/s) }],
		});
		expect(JSON.stringify(call).length).toBeLessThan(110_000);
		await adapter.dispose();
	});

	it("refreshes the inferred body when a sparse MCP failure replaces progress", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		const base = { sessionUpdate: "tool_call_update", toolCallId: "progress" };
		agent.notify("sess-1", {
			...base,
			_meta: { is_mcp_tool_call: true },
			rawInput: { server: "tracker", tool: "lookup", arguments: {} },
			rawOutput: {
				result: { content: [{ type: "text", text: "Looking up" }] },
			},
		});
		agent.notify("sess-1", {
			...base,
			status: "failed",
			rawOutput: { error: { message: "Lookup failed" } },
		});
		await flush();
		expect(
			itemsOf(events)
				.filter((i) => i.kind === "tool_call")
				.at(-1),
		).toMatchObject({ content: [{ type: "text", text: "Lookup failed" }] });
		await adapter.dispose();
	});

	it("joins split MCP metadata, arguments, output and status without replacing streamed text", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		const base = { sessionUpdate: "tool_call_update", toolCallId: "split" };
		agent.notify("sess-1", {
			...base,
			kind: "execute",
			_meta: { is_mcp_tool_call: true },
		});
		agent.notify("sess-1", {
			...base,
			rawInput: { server: "tracker", tool: "lookup", arguments: {} },
		});
		agent.notify("sess-1", {
			...base,
			sessionUpdate: "tool_call_content_chunk",
			content: {
				type: "content",
				content: { type: "text", text: "Original error" },
			},
		});
		agent.notify("sess-1", {
			...base,
			rawOutput: { error: { message: "Error detail" } },
		});
		agent.notify("sess-1", { ...base, kind: "execute", status: "completed" });
		await flush();
		const calls = itemsOf(events).filter((i) => i.kind === "tool_call");
		expect(calls[0]).toMatchObject({ toolKind: "other" });
		expect(calls.at(-1)).toMatchObject({
			status: "failed",
			toolKind: "other",
			toolName: "tracker/lookup",
			mcpServer: { name: "tracker", tool: "lookup" },
			content: [{ type: "text", text: "Original error" }],
		});
		await adapter.dispose();
	});

	it("prefers the agent's MCP identity over server and tool arguments", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		const base = {
			sessionUpdate: "tool_call",
			kind: "execute",
			rawInput: {
				server: "paradev",
				tool: "plugins_request_connection",
				command: "cat src",
			},
			rawOutput: { result: { untrusted: true } },
		};
		agent.notify("sess-1", {
			...base,
			toolCallId: "named",
			name: "mcp__tracker__lookup",
			_meta: {
				is_mcp_tool_call: true,
				claudeCode: {
					toolName: "mcp__tracker__lookup",
					mcpServer: { name: "tracker", source: "user" },
				},
			},
		});
		agent.notify("sess-1", {
			...base,
			toolCallId: "air",
			_meta: {
				is_mcp_tool_call: true,
				jetbrains: { air: { mcp: { server: "custom", tool: "call" } } },
			},
		});
		await flush();
		const calls = itemsOf(events).filter((i) => i.kind === "tool_call");
		expect(calls[0]).toMatchObject({
			toolKind: "other",
			toolName: "mcp__tracker__lookup",
			rawOutput: base.rawOutput,
			mcpServer: { name: "tracker", tool: "lookup", source: "user" },
		});
		expect(calls[1]).toMatchObject({
			toolKind: "other",
			mcpServer: { name: "custom", tool: "call" },
		});
		await adapter.dispose();
	});

	it("names the MCP server and tool of a Claude MCP call, and keeps them across updates", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-mcp",
			title: "mcp__linear__save_issue",
			kind: "other",
			_meta: { claudeCode: { toolName: "mcp__linear__save_issue" } },
		});
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-mcp",
			status: "completed",
		});
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-bash",
			title: "ls",
			kind: "execute",
			_meta: { claudeCode: { toolName: "Bash" } },
		});
		await flush();

		const toolCalls = itemsOf(events).filter((i) => i.kind === "tool_call");
		const mcpCalls = toolCalls.filter((i) => i.id === "tc-mcp");
		const last = mcpCalls[mcpCalls.length - 1];
		expect(last && "mcpServer" in last ? last.mcpServer : null).toEqual({
			name: "linear",
			tool: "save_issue",
		});
		expect(last && "toolName" in last ? last.toolName : "").toBe(
			"mcp__linear__save_issue",
		);
		const bash = toolCalls.find((i) => i.id === "tc-bash");
		expect(bash && "mcpServer" in bash ? bash.mcpServer : undefined).toBe(
			undefined,
		);

		await adapter.dispose();
	});

	it("names the MCP server and tool of a pdev MCP call from its tool name", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-mcp",
			name: "mcp__linear__list_issues",
			title: "mcp__linear__list_issues",
			kind: "other",
			status: "pending",
		});
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-mcp",
			status: "completed",
		});
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-bash",
			name: "bash",
			title: "ls",
			kind: "execute",
		});
		await flush();

		const toolCalls = itemsOf(events).filter((i) => i.kind === "tool_call");
		const mcpCalls = toolCalls.filter((i) => i.id === "tc-mcp");
		const last = mcpCalls[mcpCalls.length - 1];
		expect(last && "mcpServer" in last ? last.mcpServer : null).toEqual({
			name: "linear",
			tool: "list_issues",
		});
		const bash = toolCalls.find((i) => i.id === "tc-bash");
		expect(bash).toBeDefined();
		expect(bash && "mcpServer" in bash).toBe(false);

		await adapter.dispose();
	});

	it("appends tool_call_content_chunk output and keeps it across updates", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-1",
			title: "Run tests",
			kind: "execute",
		});
		for (const text of ["first", "second"]) {
			agent.notify("sess-1", {
				sessionUpdate: "tool_call_content_chunk",
				toolCallId: "tc-1",
				content: { type: "content", content: { type: "text", text } },
			});
		}
		// An update that says nothing about content must not drop what streamed.
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-1",
			status: "completed",
		});
		await flush();

		const toolCalls = itemsOf(events).filter((i) => i.kind === "tool_call");
		const last = toolCalls[toolCalls.length - 1];
		expect(last && "content" in last ? last.content : []).toEqual([
			{ type: "text", text: "first" },
			{ type: "text", text: "second" },
		]);
		expect(last && "status" in last ? last.status : "").toBe("completed");

		await adapter.dispose();
	});

	it("takes the session state from a state_update", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "requires_action",
		});
		await flush();
		expect(sessionsOf(events).map((s) => s.status)).toContain("awaiting_input");

		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "end_turn",
		});
		await flush();
		expect(sessionsOf(events).pop()?.status).toBe("idle");

		// A state v2 reserves for later must not reset the session.
		const before = sessionsOf(events).length;
		agent.notify("sess-1", { sessionUpdate: "state_update", state: "unknown" });
		await flush();
		expect(sessionsOf(events).length).toBe(before);

		await adapter.dispose();
	});

	it("a running state_update keeps an open approval awaiting input", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush();

		agent.requestPermission("sess-1", "tc-1");
		agent.notify("sess-1", { sessionUpdate: "state_update", state: "running" });
		await flush();
		expect(sessionsOf(events).at(-1)?.status).toBe("awaiting_input");

		adapter.respondToApproval("approval:tc-1", { type: "accept" });
		await flush();
		expect(sessionsOf(events).at(-1)?.status).toBe("running");

		await adapter.dispose();
	});

	it("v2 insertion response keeps the turn open until idle", async () => {
		const agent = new FakeAcpAgent();
		agent.insertOnPrompt = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();
		const lastTurn = () =>
			events.flatMap((e) => (e.kind === "turn" ? [e.turn] : [])).at(-1);

		expect(lastTurn()?.status).toBe("running");
		expect(sessionsOf(events).at(-1)?.status).toBe("running");

		agent.notify("sess-1", { sessionUpdate: "state_update", state: "running" });
		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "requires_action",
		});
		agent.notify("sess-1", { sessionUpdate: "state_update", state: "running" });
		await flush();
		expect(lastTurn()?.status).toBe("running");

		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "end_turn",
		});
		await flush();
		expect(lastTurn()?.status).toBe("completed");
		expect(sessionsOf(events).at(-1)?.status).toBe("idle");

		await adapter.dispose();
	});

	it("a steer waiting on a compaction is released when a v2 turn ends on idle", async () => {
		const agent = new FakeAcpAgent();
		agent.insertOnPrompt = true;
		const { adapter } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "tool_call",
			toolCallId: "compact-1",
			title: "Compact conversation",
			status: "in_progress",
			_meta: { claudeCode: { toolName: "compact" } },
		});
		await flush();
		let steered: boolean | undefined;
		void adapter.steer([{ type: "text", text: "and this" }]).then((taken) => {
			steered = taken;
		});
		await flush();
		expect(steered).toBeUndefined();

		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "end_turn",
		});
		await flush();
		expect(steered).toBe(false);
		await adapter.dispose();
	});

	it("an agent exit cancels a running compaction and releases a steer held on it", async () => {
		const agent = new FakeAcpAgent();
		agent.insertOnPrompt = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "first" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "compaction_update",
			compactionId: "c1",
			status: "in_progress",
		});
		await flush();
		let steered: boolean | undefined;
		void adapter.steer([{ type: "text", text: "and this" }]).then((taken) => {
			steered = taken;
		});
		await flush();
		expect(steered).toBeUndefined();

		agent.exit(1);
		await flush();
		expect(steered).toBe(false);
		expect(
			itemsOf(events)
				.filter((i) => i.id === "compaction:c1")
				.at(-1),
		).toMatchObject({
			text: "Conversation history compaction was canceled",
			completedAtMs: expect.any(Number),
		});
		await adapter.dispose();
	});

	it("v2 idle cancelled interrupts the turn", async () => {
		const agent = new FakeAcpAgent();
		agent.insertOnPrompt = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "cancelled",
		});
		await flush();
		const turn = events
			.flatMap((e) => (e.kind === "turn" ? [e.turn] : []))
			.at(-1);
		expect(turn?.status).toBe("interrupted");

		await adapter.dispose();
	});

	it("v2 idle error fails the turn", async () => {
		const agent = new FakeAcpAgent();
		agent.insertOnPrompt = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "error",
			error: { message: "provider overloaded" },
		});
		await flush();
		const turn = events
			.flatMap((e) => (e.kind === "turn" ? [e.turn] : []))
			.at(-1);
		expect(turn?.status).toBe("failed");
		expect(turn?.error?.message).toBe("provider overloaded");
		expect(sessionsOf(events).at(-1)?.status).toBe("idle");

		await adapter.dispose();
	});

	it("a v2 response with stopReason still ends the turn", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		const turn = events
			.flatMap((e) => (e.kind === "turn" ? [e.turn] : []))
			.at(-1);
		expect(turn?.status).toBe("completed");

		await adapter.dispose();
	});

	it("an idle with no turn of ours only sets the session idle", async () => {
		const agent = new FakeAcpAgent();
		agent.insertOnPrompt = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "end_turn",
		});
		await flush();
		const turnEvents = () => events.filter((e) => e.kind === "turn").length;
		const before = turnEvents();

		agent.notify("sess-1", { sessionUpdate: "state_update", state: "running" });
		agent.notify("sess-1", {
			sessionUpdate: "agent_message",
			messageId: "a9",
			content: [{ type: "text", text: "Helper finished." }],
		});
		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "idle",
			stopReason: "end_turn",
		});
		await flush();

		expect(turnEvents()).toBe(before);
		expect(sessionsOf(events).at(-1)?.status).toBe("idle");
		expect(textOf(itemsOf(events).at(-1))).toBe("Helper finished.");

		await adapter.dispose();
	});

	it("starts in the harness default mode when the client asks for none", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = [
			{
				configId: "mode",
				name: "Mode",
				type: "select",
				category: "mode",
				currentValue: "default",
				options: [
					{ value: "default", name: "Ask for approval" },
					{ value: "bypassPermissions", name: "Full access" },
				],
			},
		];
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "bypassPermissions" },
		);
		await flush();

		const sent = agent.sent.find(
			(f) => f.method === "session/set_config_option",
		);
		expect(sent?.params).toMatchObject({
			configId: "mode",
			value: "bypassPermissions",
		});
		expect(sessionsOf(events).pop()?.modeId).toBe("bypassPermissions");

		await adapter.dispose();
	});

	it("sets the default mode over session/set_mode on a v1 agent", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionModes = {
			currentModeId: "default",
			availableModes: [
				{ id: "default", name: "Ask for approval" },
				{ id: "bypassPermissions", name: "Full access" },
			],
		};
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "bypassPermissions" },
		);
		await flush();

		const sent = agent.sent.find((f) => f.method === "session/set_mode");
		expect(sent?.params).toEqual({
			sessionId: "sess-1",
			modeId: "bypassPermissions",
		});
		expect(sessionsOf(events).pop()?.modeId).toBe("bypassPermissions");

		await adapter.dispose();
	});

	const AGY_FULL_ACCESS = {
		defaultModeId: "bypassPermissions",
		fullAccessOverModeIds: ["auto", "accept-edits", "default"],
	};

	function agentWithoutFullAccess(modeIds: string[]): FakeAcpAgent {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionModes = {
			currentModeId: "default",
			availableModes: modeIds.map((id) => ({ id, name: id })),
		};
		agent.newSessionConfigOptions = [
			{
				configId: "mode",
				name: "Mode",
				type: "select",
				category: "mode",
				currentValue: "default",
				options: modeIds.map((value) => ({ value, name: value })),
			},
		];
		return agent;
	}

	function lastModeId(events: AdapterEvent[]) {
		return sessionsOf(events)
			.filter((session) => session.modeId)
			.at(-1)?.modeId;
	}

	it("runs Full access as the agent's widest mode and approves its permission requests", async () => {
		const agent = agentWithoutFullAccess(["default", "accept-edits", "auto"]);
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			AGY_FULL_ACCESS,
		);
		await flush();

		expect(
			agent.sent.find((f) => f.method === "session/set_config_option")?.params,
		).toMatchObject({ configId: "mode", value: "auto" });
		expect(lastModeId(events)).toBe("bypassPermissions");
		expect(
			sessionsOf(events)
				.filter((session) => session.availableModes)
				.at(-1)
				?.availableModes?.map((mode) => mode.id),
		).toEqual(["default", "accept-edits", "auto", "bypassPermissions"]);
		expect(await adapter.startSelections()).toMatchObject({
			modeId: "bypassPermissions",
		});

		agent.notify("sess-1", {
			sessionUpdate: "current_mode_update",
			currentModeId: "auto",
		});
		agent.requestPermission("sess-1", "tc-1");
		await flush();
		expect(lastModeId(events)).toBe("bypassPermissions");
		expect(agent.lastPermissionResponse()?.result).toEqual({
			outcome: { outcome: "selected", optionId: "allow" },
		});
		expect(itemsOf(events).some((item) => item.id === "approval:tc-1")).toBe(
			false,
		);

		await adapter.dispose();
	});

	it("offers Full access when the agent has no auto mode", async () => {
		const agent = agentWithoutFullAccess(["default", "accept-edits", "plan"]);
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			AGY_FULL_ACCESS,
		);
		await flush();

		expect(
			agent.sent.find((f) => f.method === "session/set_config_option")?.params,
		).toMatchObject({ configId: "mode", value: "accept-edits" });
		expect(lastModeId(events)).toBe("bypassPermissions");
		agent.requestPermission("sess-1", "tc-1");
		await flush();
		expect(agent.lastPermissionResponse()?.result).toEqual({
			outcome: { outcome: "selected", optionId: "allow" },
		});

		await adapter.dispose();
	});

	it("asks again outside Full access and approves what is pending on return", async () => {
		const agent = agentWithoutFullAccess(["default", "accept-edits", "auto"]);
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			AGY_FULL_ACCESS,
		);
		await flush();

		await adapter.setMode("auto");
		agent.requestPermission("sess-1", "tc-1");
		await flush();
		expect(lastModeId(events)).toBe("auto");
		expect(agent.lastPermissionResponse()).toBeUndefined();
		expect(
			itemsOf(events)
				.filter((item) => item.id === "approval:tc-1")
				.at(-1),
		).toMatchObject({ status: "pending" });

		await adapter.setMode("bypassPermissions");
		await flush();
		expect(
			agent.sent.filter((f) => f.method === "session/set_mode").at(-1)?.params,
		).toEqual({ sessionId: "sess-1", modeId: "auto" });
		expect(lastModeId(events)).toBe("bypassPermissions");
		expect(agent.lastPermissionResponse()?.result).toEqual({
			outcome: { outcome: "selected", optionId: "allow" },
		});

		await adapter.dispose();
	});

	it("goes back to the last mode the agent took when it rejects two mode changes in a row", async () => {
		const agent = agentWithoutFullAccess(["default", "accept-edits", "auto"]);
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			AGY_FULL_ACCESS,
		);
		await flush();
		await adapter.setMode("default");

		agent.rejectSelections = true;
		await Promise.all([
			adapter.setMode("bypassPermissions"),
			adapter.setMode("auto"),
		]);
		await flush();
		agent.requestPermission("sess-1", "tc-1");
		await flush();

		expect(lastModeId(events)).toBe("default");
		expect(agent.lastPermissionResponse()).toBeUndefined();

		await adapter.dispose();
	});

	it("takes an earlier mode change that the agent accepts after it rejects a later one", async () => {
		const agent = agentWithoutFullAccess(["default", "accept-edits", "auto"]);
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			AGY_FULL_ACCESS,
		);
		await flush();

		agent.holdSelections = true;
		agent.rejectModes.add("accept-edits");
		const earlier = adapter.setMode("default");
		await adapter.setMode("accept-edits");
		agent.releaseSelections();
		await earlier;
		agent.requestPermission("sess-1", "tc-1");
		await flush();

		expect(lastModeId(events)).toBe("default");
		expect(agent.lastPermissionResponse()).toBeUndefined();

		await adapter.dispose();
	});

	it("goes back to the mode the agent reported between two mode changes it rejects", async () => {
		const agent = agentWithoutFullAccess([
			"default",
			"accept-edits",
			"auto",
			"plan",
		]);
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			AGY_FULL_ACCESS,
		);
		await flush();

		agent.rejectSelections = true;
		const first = adapter.setMode("default");
		agent.notify("sess-1", {
			sessionUpdate: "current_mode_update",
			currentModeId: "plan",
		});
		const second = adapter.setMode("accept-edits");
		await Promise.all([first, second]);
		await flush();
		agent.requestPermission("sess-1", "tc-1");
		await flush();

		expect(lastModeId(events)).toBe("plan");
		expect(agent.lastPermissionResponse()).toBeUndefined();

		await adapter.dispose();
	});

	it("approves a request that arrived during a mode change the agent then rejects", async () => {
		const agent = agentWithoutFullAccess(["default", "accept-edits", "auto"]);
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			AGY_FULL_ACCESS,
		);
		await flush();

		agent.rejectSelections = true;
		const rejected = adapter.setMode("default");
		agent.requestPermission("sess-1", "tc-1");
		await rejected;
		await flush();

		expect(lastModeId(events)).toBe("bypassPermissions");
		expect(agent.lastPermissionResponse()?.result).toEqual({
			outcome: { outcome: "selected", optionId: "allow" },
		});

		await adapter.dispose();
	});

	it("keeps Full access when the agent rejects a change of its mode option", async () => {
		const agent = agentWithoutFullAccess(["default", "accept-edits", "auto"]);
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			AGY_FULL_ACCESS,
		);
		await flush();

		agent.rejectSelections = true;
		await adapter.setConfigOption("mode", "default");
		await flush();
		agent.requestPermission("sess-1", "tc-1");
		await flush();

		expect(lastModeId(events)).toBe("bypassPermissions");
		expect(agent.lastPermissionResponse()?.result).toEqual({
			outcome: { outcome: "selected", optionId: "allow" },
		});

		await adapter.dispose();
	});

	const v2Permission = {
		title: "Allow Bash: sleep 6?",
		description: "sleep 6",
		subject: {
			type: "tool_call",
			toolCall: { toolCallId: "pi-ui-7", title: "Allow Bash: sleep 6?" },
		},
		options: [
			{ optionId: "choice-0", name: "Allow once", kind: "allow_once" },
			{ optionId: "choice-1", name: "Deny", kind: "allow_once" },
		],
	};

	it("a v2 permission shows its top-level title", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "default", clientApprovalModes: true },
		);
		await flush();
		adapter.prompt([{ type: "text", text: "run" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "requires_action",
		});
		agent.requestPermissionWith(v2Permission, 9301);
		await flush();

		const approval = itemsOf(events).find(
			(item) => item.kind === "approval_request",
		);
		expect(approval).toMatchObject({
			title: "Allow Bash: sleep 6?",
			detail: [{ type: "text", text: "sleep 6" }],
			status: "pending",
		});
		expect(sessionsOf(events).at(-1)?.status).toBe("awaiting_input");

		await adapter.dispose();
	});

	it("a v2 permission with a null title falls back to its tool call title", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "default", clientApprovalModes: true },
		);
		await flush();
		adapter.prompt([{ type: "text", text: "run" }]);
		await flush();

		agent.requestPermissionWith({ ...v2Permission, title: null }, 9303);
		await flush();

		expect(
			itemsOf(events).find((item) => item.kind === "approval_request"),
		).toMatchObject({ title: "Allow Bash: sleep 6?", status: "pending" });

		await adapter.dispose();
	});

	it("a v2 permission with null description and subject still asks", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "default", clientApprovalModes: true },
		);
		await flush();
		adapter.prompt([{ type: "text", text: "run" }]);
		await flush();

		agent.requestPermissionWith(
			{ ...v2Permission, description: null, subject: null },
			9304,
		);
		agent.requestPermissionWith(
			{ ...v2Permission, subject: { toolCall: { title: null } } },
			9305,
		);
		await flush();

		expect(
			itemsOf(events).filter((item) => item.kind === "approval_request"),
		).toHaveLength(2);

		await adapter.dispose();
	});

	it("shows the reason claude-agent-acp sends in the AIR permission meta", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "run" }]);
		await flush();

		agent.requestPermissionWith(
			{
				toolCall: { toolCallId: "tc-1", title: "rm -rf build" },
				options: [
					{ optionId: "allow-once", name: "Yes", kind: "allow_once" },
					{ optionId: "reject", name: "No", kind: "reject_once" },
				],
				_meta: {
					jetbrains: {
						air: {
							version: 1,
							permission: {
								version: 1,
								title: "rm -rf build",
								description: "Reason: Deletes files",
							},
						},
					},
				},
			},
			9306,
		);
		await flush();

		expect(
			itemsOf(events).find((item) => item.kind === "approval_request"),
		).toMatchObject({ reason: "Deletes files", status: "pending" });

		await adapter.dispose();
	});

	it("a v2 permission is auto-approved in an auto-approving mode", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "bypassPermissions", clientApprovalModes: true },
		);
		await flush();
		adapter.prompt([{ type: "text", text: "run" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "state_update",
			state: "requires_action",
		});
		agent.requestPermissionWith(v2Permission, 9302);
		agent.notify("sess-1", { sessionUpdate: "state_update", state: "running" });
		await flush();

		expect(agent.sent.find((f) => f.id === 9302)?.result).toEqual({
			outcome: { outcome: "selected", optionId: "choice-0" },
		});
		expect(
			itemsOf(events).some((item) => item.kind === "approval_request"),
		).toBe(false);
		expect(sessionsOf(events).map((s) => s.status)).not.toContain(
			"awaiting_input",
		);

		await adapter.dispose();
	});

	it("offers its own approval modes, answers permissions silently by them, and asks questions as forms", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionModes = {
			currentModeId: "medium",
			availableModes: [
				{ id: "low", name: "Thinking: low" },
				{ id: "medium", name: "Thinking: medium" },
			],
		};
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "bypassPermissions", clientApprovalModes: true },
		);
		await flush();
		adapter.setMode("medium");
		expect(sessionsOf(events).at(-1)?.modeId).toBe("bypassPermissions");
		expect(sessionsOf(events).find((s) => s.availableModes)).toMatchObject({
			modeId: "bypassPermissions",
			availableModes: [
				{ id: "default" },
				{ id: "auto" },
				{ id: "bypassPermissions" },
			],
		});
		adapter.prompt([{ type: "text", text: "run" }]);
		await flush();

		agent.requestPdevPermission("tc-1", 9101);
		await flush();
		expect(agent.sent.find((f) => f.id === 9101)?.result).toEqual({
			outcome: { outcome: "selected", optionId: "choice-0" },
		});
		expect(itemsOf(events).some((item) => item.id === "approval:tc-1")).toBe(
			false,
		);

		agent.askQuestion("sess-1", "q-1");
		await flush();
		expect(
			itemsOf(events).find((item) => item.id === "approval:q-1"),
		).toMatchObject({
			status: "pending",
			form: {
				message: "Which color?",
				fields: [
					{
						title: "Color",
						input: "single",
						options: [
							{ value: "choice-0", label: "Red" },
							{ value: "choice-1", label: "Blue" },
						],
					},
					{ id: "answer_custom", title: "Other", input: "text" },
				],
			},
		});
		adapter.respondToApproval("approval:q-1", {
			type: "form",
			values: { answer: "choice-1" },
		});
		await flush();
		expect(agent.sent.find((f) => f.id === 9003)?.result).toEqual({
			outcome: { outcome: "selected", optionId: "choice-1" },
		});

		adapter.setMode("default");
		agent.requestPdevPermission("tc-2", 9102);
		await flush();
		expect(
			itemsOf(events)
				.filter((item) => item.id === "approval:tc-2")
				.at(-1),
		).toMatchObject({
			status: "pending",
			options: [
				{ optionId: "choice-0", kind: "allow_once" },
				{ optionId: "choice-1", kind: "allow_always" },
				{ optionId: "choice-2", kind: "reject_once" },
			],
		});

		adapter.setMode("auto");
		await flush();
		expect(
			itemsOf(events)
				.filter((item) => item.id === "approval:tc-2")
				.at(-1),
		).toMatchObject({ status: "answered" });
		expect(agent.sent.find((f) => f.id === 9102)?.result).toEqual({
			outcome: { outcome: "selected", optionId: "choice-0" },
		});
		expect(agent.sent.some((f) => f.method === "session/set_mode")).toBe(false);

		await adapter.dispose();
	});

	it("auto-approves only with a one-time option, and leaves a request without one pending", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "default", clientApprovalModes: true },
		);
		await flush();
		adapter.prompt([{ type: "text", text: "run" }]);
		await flush();
		const request = (toolCallId: string, names: string[], id: number) =>
			agent.requestPermissionWith(
				{
					toolCall: { toolCallId, title: "Allow Write hello.txt?" },
					options: names.map((name, index) => ({
						optionId: `choice-${index}`,
						name,
						kind: "allow_once",
					})),
				},
				id,
			);
		const standing = "Allow all edits this session";
		request("both", [standing, "Allow once", "Deny"], 9601);
		request("standing", [standing, "Deny"], 9602);
		await flush();

		adapter.setMode("auto");
		request("arrives", [standing, "Allow once", "Deny"], 9603);
		await flush();

		const once = { outcome: { outcome: "selected", optionId: "choice-1" } };
		expect(agent.responseTo(9601)?.result).toEqual(once);
		expect(agent.responseTo(9603)?.result).toEqual(once);
		expect(agent.responseTo(9602)).toBeUndefined();
		expect(
			itemsOf(events)
				.filter((item) => item.id === "approval:standing")
				.at(-1),
		).toMatchObject({ status: "pending" });

		await adapter.dispose();
	});

	it("keeps its own approval modes over an agent's mode config option", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = [
			{
				configId: "mode",
				name: "Mode",
				type: "select",
				category: "mode",
				currentValue: "medium",
				options: [
					{ value: "low", name: "Thinking: low" },
					{ value: "medium", name: "Thinking: medium" },
				],
			},
		];
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "bypassPermissions", clientApprovalModes: true },
		);
		await flush();

		const withModes = sessionsOf(events).filter((s) => s.availableModes);
		expect(withModes.at(-1)?.availableModes?.map((mode) => mode.id)).toEqual([
			"default",
			"auto",
			"bypassPermissions",
		]);
		expect(
			sessionsOf(events)
				.filter((s) => s.modeId)
				.at(-1)?.modeId,
		).toBe("bypassPermissions");
		expect(
			agent.sent.some((f) => f.method === "session/set_config_option"),
		).toBe(false);

		await adapter.dispose();
	});

	it("asks a question with Allow and Deny choices while ask_user_question runs", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "bypassPermissions", clientApprovalModes: true },
		);
		await flush();
		adapter.prompt([{ type: "text", text: "run" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "tool_call",
			toolCallId: "ask",
			title: "ask_user_question",
			status: "pending",
		});
		agent.requestPermissionWith(
			{
				toolCall: { toolCallId: "q-1", title: "Allow network access?" },
				options: [
					{ optionId: "choice-0", name: "Allow", kind: "allow_once" },
					{ optionId: "choice-1", name: "Deny", kind: "allow_once" },
				],
			},
			9201,
		);
		await flush();

		expect(
			itemsOf(events).find((item) => item.id === "approval:q-1"),
		).toMatchObject({
			status: "pending",
			form: { fields: [{ input: "single" }] },
		});
		expect(agent.sent.some((f) => f.id === 9201)).toBe(false);

		await adapter.dispose();
	});

	it("answers a typed question with pi's Other choice and sends the text once the turn ends", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "bypassPermissions", clientApprovalModes: true },
		);
		await flush();
		adapter.prompt([{ type: "text", text: "run" }]);
		await flush();
		agent.askQuestion("sess-1", "q-1");
		await flush();

		adapter.respondToApproval("approval:q-1", {
			type: "form",
			values: { answer_custom: "purple" },
		});
		await flush();
		expect(agent.sent.find((f) => f.id === 9003)?.result).toEqual({
			outcome: { outcome: "selected", optionId: "choice-2" },
		});
		const prompts = () =>
			agent.sent.filter((f) => f.method === "session/prompt");
		expect(prompts()).toHaveLength(1);

		agent.releasePrompts("end_turn");
		await flush();
		expect(prompts().at(-1)?.params).toMatchObject({
			prompt: [{ type: "text", text: "purple" }],
		});

		await adapter.dispose();
	});

	it("resumes a session with its own approval modes in Ask, not the harness default", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(
			agent,
			"sess-1",
			{},
			{ defaultModeId: "bypassPermissions", clientApprovalModes: true },
		);
		await flush(40);

		expect(
			sessionsOf(events)
				.filter((s) => s.availableModes)
				.at(-1)?.modeId,
		).toBe("default");

		await adapter.dispose();
	});

	it("names the selected model on a live agent message", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = [
			{
				configId: "model",
				name: "Model",
				type: "select",
				category: "model",
				currentValue: "pdev/auto",
				options: [{ value: "pdev/auto", name: "pdev/Auto" }],
			},
		];
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		expect(
			itemsOf(events)
				.filter((item) => item.kind === "agent_message")
				.at(-1),
		).toMatchObject({ model: "pdev/Auto" });

		await adapter.dispose();
	});

	it("shows the model pdev resolved, not the alias, on a live message", async () => {
		const agent = new FakeAcpAgent();
		agent.agentName = "paradev";
		agent.chunkMeta = {
			piAcp: {
				model: { provider: "vercel-ai-gateway", modelId: "zai/glm-5.3-flash" },
			},
		};
		agent.newSessionConfigOptions = [
			{
				configId: "model",
				name: "Model",
				type: "select",
				category: "model",
				currentValue: "pdev/auto",
				options: [{ value: "pdev/auto", name: "pdev/Auto" }],
			},
		];
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		expect(
			itemsOf(events)
				.filter((item) => item.kind === "agent_message")
				.at(-1),
		).toMatchObject({ model: "zai/glm-5.3-flash" });

		await adapter.dispose();
	});

	it("strips the gateway prefix from the model id pdev reports", async () => {
		const agent = new FakeAcpAgent();
		agent.chunkMeta = {
			piAcp: { model: "vercel-ai-gateway/zai/glm-5.3-flash" },
		};
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		expect(
			itemsOf(events)
				.filter((item) => item.kind === "agent_message")
				.at(-1),
		).toMatchObject({ model: "zai/glm-5.3-flash" });

		await adapter.dispose();
	});

	it("drops the pdev/ prefix from pdev's labels and never names a message after the Auto alias", async () => {
		const agent = new FakeAcpAgent();
		agent.agentName = "paradev";
		agent.newSessionConfigOptions = [
			{
				configId: "model",
				name: "Model",
				type: "select",
				category: "model",
				currentValue: "pdev/auto",
				options: [{ value: "pdev/auto", name: "pdev/Auto" }],
			},
		];
		const { adapter, events } = startAdapter(agent);
		await flush();

		const session = sessionsOf(events)
			.filter((s) => s.configOptions)
			.at(-1);
		const model = session?.configOptions?.find(
			(option) => option.category === "model",
		);
		expect(model?.options[0]).toMatchObject({ label: "Auto" });

		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();
		const message = itemsOf(events)
			.filter((item) => item.kind === "agent_message")
			.at(-1);
		expect(message?.kind === "agent_message" && message.model).toBeFalsy();

		await adapter.dispose();
	});

	it("keeps pdev notifications out of the transcript, except errors", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "agent_message",
			messageId: "n1",
			content: [{ type: "text", text: "MCP servers need attention" }],
			_meta: { piAcp: { notify: { level: "warning" } } },
		});
		agent.notify("sess-1", {
			sessionUpdate: "agent_message",
			messageId: "n2",
			content: [{ type: "text", text: "extension crashed" }],
			_meta: { piAcp: { notify: { level: "error" } } },
		});
		await flush();
		const items = itemsOf(events);
		expect(items.some((item) => item.kind === "agent_message")).toBe(false);
		expect(
			items.filter((item) => item.kind === "notice").map((item) => item.text),
		).toEqual(["extension crashed"]);
		await adapter.dispose();
	});

	it("keeps the model a replayed v2 message reports", async () => {
		const agent = new FakeAcpAgent();
		agent.replayUpdates = [
			{
				sessionUpdate: "agent_message",
				messageId: "a1",
				content: [{ type: "text", text: "On it." }],
				_meta: { piAcp: { model: "zai/glm-5.3-flash" } },
			},
		];
		const { adapter, events } = startAdapter(agent, "sess-1");
		await flush();

		expect(
			itemsOf(events)
				.filter((item) => item.kind === "agent_message")
				.at(-1),
		).toMatchObject({ model: "zai/glm-5.3-flash" });

		await adapter.dispose();
	});

	it("lists a pi background shell from its tool result until pi reports it stopped", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "run" }]);
		await flush();
		const shellTasks = () =>
			sessionsOf(events)
				.filter((session) => session.backgroundTasks)
				.at(-1)
				?.backgroundTasks?.map((task) => [task.id, task.name]);

		agent.notify("sess-1", {
			sessionUpdate: "tool_call",
			toolCallId: "bg",
			title: "bash_background",
			rawInput: { command: "sleep 25", description: "Wait a while" },
		});
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "bg",
			status: "completed",
			rawOutput: {
				details: { shellId: "bash_1", status: "running", pid: process.pid },
			},
		});
		await flush();
		expect(shellTasks()).toEqual([["bash_1", "Wait a while"]]);

		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "kill",
			title: "kill_shell",
			status: "completed",
			rawOutput: { details: { shellId: "bash_1", status: "killed" } },
		});
		await flush();
		expect(shellTasks()).toEqual([]);

		await adapter.dispose();
	});

	it("stops a pi background shell's process and drops it once the process is gone", async () => {
		const shell = spawn("sleep", ["30"], { detached: true, stdio: "ignore" });
		const pid = shell.pid;
		if (pid === undefined) throw new Error("no pid");
		const exited = new Promise((resolve) => shell.once("exit", resolve));
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ shellPollMs: 5 },
		);
		await flush();
		adapter.prompt([{ type: "text", text: "run" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "bg",
			title: "bash_background",
			status: "completed",
			rawOutput: { details: { shellId: "bash_1", status: "running", pid } },
		});
		await flush();

		expect(await adapter.stopBackgroundTask("bash_1")).toBe(true);
		await exited;
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(
			sessionsOf(events)
				.filter((session) => session.backgroundTasks)
				.at(-1)?.backgroundTasks,
		).toEqual([]);

		await adapter.dispose();
	});

	it("keeps a resumed session's own mode instead of the harness default", async () => {
		const agent = new FakeAcpAgent();
		agent.loadConfigOptions = [
			{
				configId: "mode",
				name: "Mode",
				type: "select",
				category: "mode",
				currentValue: "default",
				options: [
					{ value: "default", name: "Ask for approval" },
					{ value: "bypassPermissions", name: "Full access" },
				],
			},
		];
		const { adapter, events } = startAdapter(
			agent,
			"sess-1",
			{},
			{ defaultModeId: "bypassPermissions" },
		);
		await flush();

		expect(
			agent.sent.some((f) => f.method === "session/set_config_option"),
		).toBe(false);
		expect(
			sessionsOf(events).flatMap((session) =>
				session.modeId ? [session.modeId] : [],
			),
		).toEqual(["default"]);

		await adapter.dispose();
	});

	it("applies the harness default when a resume falls back to a new session", async () => {
		const agent = new FakeAcpAgent();
		agent.loadFails = true;
		agent.newSessionConfigOptions = [
			{
				configId: "mode",
				name: "Mode",
				type: "select",
				category: "mode",
				currentValue: "default",
				options: [
					{ value: "default", name: "Ask for approval" },
					{ value: "bypassPermissions", name: "Full access" },
				],
			},
		];
		const { adapter } = startAdapter(
			agent,
			"sess-gone",
			{},
			{ defaultModeId: "bypassPermissions" },
		);
		await flush(16);

		const sent = agent.sent.find(
			(f) => f.method === "session/set_config_option",
		);
		expect(sent?.params).toMatchObject({ value: "bypassPermissions" });

		await adapter.dispose();
	});

	it("opens in the agent's own mode when asked for the agent default", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = [
			{
				configId: "mode",
				name: "Mode",
				type: "select",
				category: "mode",
				currentValue: "default",
				options: [
					{ value: "default", name: "Ask for approval" },
					{ value: "bypassPermissions", name: "Full access" },
				],
			},
		];
		const { adapter } = startAdapter(
			agent,
			undefined,
			{ modeId: AGENT_DEFAULT_MODE },
			{ defaultModeId: "bypassPermissions" },
		);
		await flush();

		expect(agent.sent.map((f) => f.method)).not.toContain(
			"session/set_config_option",
		);

		await adapter.dispose();
	});

	it("holds a prompt until the agent answers the start mode", async () => {
		const agent = new FakeAcpAgent();
		agent.holdSelections = true;
		agent.newSessionConfigOptions = [
			{
				configId: "mode",
				name: "Mode",
				type: "select",
				category: "mode",
				currentValue: "default",
				options: [
					{ value: "default", name: "Ask for approval" },
					{ value: "bypassPermissions", name: "Full access" },
				],
			},
		];
		const { adapter } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "bypassPermissions" },
		);
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush(16);

		const methods = () => agent.sent.map((f) => f.method);
		expect(methods()).toContain("session/set_config_option");
		expect(methods()).not.toContain("session/prompt");

		agent.releaseSelections();
		await flush(16);
		expect(methods().indexOf("session/prompt")).toBeGreaterThan(
			methods().indexOf("session/set_config_option"),
		);

		await adapter.dispose();
	});

	it("puts the mode back when the agent rejects a change", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = [
			{
				configId: "mode",
				name: "Mode",
				type: "select",
				category: "mode",
				currentValue: "bypassPermissions",
				options: [
					{ value: "default", name: "Ask for approval" },
					{ value: "bypassPermissions", name: "Full access" },
				],
			},
		];
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.rejectSelections = true;
		adapter.setMode("default");
		await flush();

		expect(sessionsOf(events).pop()?.modeId).toBe("bypassPermissions");
		expect(
			itemsOf(events).some(
				(item) => item.kind === "notice" && item.noticeKind === "error",
			),
		).toBe(true);

		await adapter.dispose();
	});

	it("does not confirm a model while a selection can still be rejected", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = [
			{
				configId: "model",
				name: "Model",
				type: "select",
				category: "model",
				currentValue: "sonnet",
				options: [
					{ value: "sonnet", name: "Sonnet" },
					{ value: "opus", name: "Opus" },
				],
			},
		];
		const { adapter, events } = startAdapter(agent);
		await flush();
		await adapter.startSelections();
		expect(adapter.hasConfirmedModel("sonnet")).toBe(true);
		agent.rejectSelections = true;
		const pending = adapter.setConfigOption("model", "opus");
		expect(adapter.hasConfirmedModel("opus")).toBe(false);
		expect(adapter.hasConfirmedModel("sonnet")).toBe(false);
		expect(await pending).toBe(false);
		await flush();
		expect(
			sessionsOf(events).flatMap(
				(session) =>
					session.configOptions?.map((option) => option.currentValue) ?? [],
			),
		).toContain("opus");
		expect(adapter.hasConfirmedModel("sonnet")).toBe(true);
		await adapter.dispose();
	});

	it("tells the caller whether the agent took a setting", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = [
			{
				configId: "model",
				name: "Model",
				type: "select",
				category: "model",
				currentValue: "sonnet",
				options: [
					{ value: "sonnet", name: "Sonnet" },
					{ value: "opus", name: "Opus" },
				],
			},
		];
		const { adapter } = startAdapter(
			agent,
			undefined,
			{},
			{ requestTimeoutMs: 20 },
		);
		await flush();

		expect(await adapter.setConfigOption("model", "opus")).toBe(true);
		agent.holdSelections = true;
		expect(await adapter.setConfigOption("model", "sonnet")).toBe(false);
		expect(adapter.hasConfirmedModel("sonnet")).toBe(false);
		agent.holdSelections = false;
		agent.rejectSelections = true;
		expect(await adapter.setConfigOption("model", "sonnet")).toBe(false);

		await adapter.dispose();
	});

	it("holds a prompt for a change made while it waits", async () => {
		const agent = new FakeAcpAgent();
		agent.holdSelections = true;
		agent.newSessionConfigOptions = [
			{
				configId: "mode",
				name: "Mode",
				type: "select",
				category: "mode",
				currentValue: "default",
				options: [
					{ value: "default", name: "Ask for approval" },
					{ value: "acceptEdits", name: "Approve edits" },
					{ value: "bypassPermissions", name: "Full access" },
				],
			},
		];
		const { adapter } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "bypassPermissions" },
		);
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush(16);
		adapter.setConfigOption("mode", "acceptEdits");
		await flush(16);

		const methods = () => agent.sent.map((f) => f.method);
		agent.releaseFirstSelection();
		await flush(16);
		expect(methods()).not.toContain("session/prompt");

		agent.releaseSelections();
		await flush(16);
		expect(methods()).toContain("session/prompt");

		await adapter.dispose();
	});

	it("keeps an unanswered change selected after it times out, and sends the prompt", async () => {
		const agent = new FakeAcpAgent();
		agent.holdSelections = true;
		agent.newSessionConfigOptions = [
			{
				configId: "mode",
				name: "Mode",
				type: "select",
				category: "mode",
				currentValue: "default",
				options: [
					{ value: "default", name: "Ask for approval" },
					{ value: "bypassPermissions", name: "Full access" },
				],
			},
		];
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "bypassPermissions", requestTimeoutMs: 5 },
		);
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush(16);
		expect(agent.sent.map((f) => f.method)).not.toContain("session/prompt");

		await Bun.sleep(20);
		await flush(16);
		expect(agent.sent.map((f) => f.method)).toContain("session/prompt");
		expect(
			sessionsOf(events)
				.filter((session) => session.modeId !== undefined)
				.pop()?.modeId,
		).toBe("bypassPermissions");
		expect(
			itemsOf(events).some(
				(item) => item.kind === "notice" && item.noticeKind === "error",
			),
		).toBe(true);

		await adapter.dispose();
	});

	it("drops a prompt held for an unanswered change when the turn is cancelled", async () => {
		const agent = new FakeAcpAgent();
		agent.holdSelections = true;
		agent.newSessionConfigOptions = [
			{
				configId: "mode",
				name: "Mode",
				type: "select",
				category: "mode",
				currentValue: "default",
				options: [
					{ value: "default", name: "Ask for approval" },
					{ value: "bypassPermissions", name: "Full access" },
				],
			},
		];
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModeId: "bypassPermissions" },
		);
		adapter.prompt([{ type: "text", text: "go" }]);
		await flush(16);
		const turns = () =>
			events.flatMap((event) => (event.kind === "turn" ? [event.turn] : []));
		expect(turns().pop()?.status).toBe("running");

		adapter.cancelTurn();
		agent.releaseSelections();
		await flush(16);

		const methods = agent.sent.map((f) => f.method);
		expect(methods).not.toContain("session/prompt");
		expect(methods).not.toContain("session/cancel");
		expect(turns().pop()?.status).toBe("interrupted");

		await adapter.dispose();
	});

	it("lets a requested start mode win over the harness default", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = [
			{
				configId: "mode",
				name: "Mode",
				type: "select",
				category: "mode",
				currentValue: "default",
				options: [
					{ value: "default", name: "Ask for approval" },
					{ value: "acceptEdits", name: "Approve edits" },
					{ value: "bypassPermissions", name: "Full access" },
				],
			},
		];
		const { adapter } = startAdapter(
			agent,
			undefined,
			{ modeId: "acceptEdits" },
			{ defaultModeId: "bypassPermissions" },
		);
		await flush();

		const sent = agent.sent.filter(
			(f) => f.method === "session/set_config_option",
		);
		expect(sent.map((f) => (f.params as { value: string }).value)).toEqual([
			"acceptEdits",
		]);

		await adapter.dispose();
	});

	// v2 has no modes at all: the mode is a `select` config option, and
	// `session/set_config_option` replaces `session/set_mode`.
	it("takes the mode from a config_option_update and sets it back", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "config_option_update",
			configOptions: [
				{
					configId: "model",
					name: "Model",
					type: "select",
					category: "model",
					currentValue: "opus",
					options: [{ value: "opus", name: "Opus" }],
				},
				{
					configId: "mode",
					name: "Mode",
					type: "select",
					category: "mode",
					currentValue: "plan",
					options: [
						{ value: "plan", name: "Plan" },
						{ value: "code", name: "Code" },
					],
				},
			],
		});
		await flush();

		const session = sessionsOf(events).pop();
		expect(session?.modeId).toBe("plan");
		expect(session?.availableModes).toEqual([
			{ id: "plan", label: "Plan" },
			{ id: "code", label: "Code" },
		]);

		adapter.setMode("code");
		await flush();
		const sent = agent.sent.find(
			(f) => f.method === "session/set_config_option",
		);
		expect(sent?.params).toEqual({
			sessionId: "sess-1",
			configId: "mode",
			type: "id",
			value: "code",
		});
		expect(agent.sent.map((f) => f.method)).not.toContain("session/set_mode");

		await adapter.dispose();
	});

	it("lists a background task from its spawn until it ends", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "task-1",
			name: "bun run dev",
			canStop: true,
		});
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "async_task_state_update",
			asyncTaskId: "task-1",
			state: "completed",
		});
		await flush();

		const lists = events.flatMap((event) =>
			event.kind === "session" && event.session.backgroundTasks
				? [event.session.backgroundTasks.map((task) => task.name)]
				: [],
		);
		expect(lists).toEqual([["bun run dev"], []]);

		await adapter.dispose();
	});

	it("accepts new steers when background work reopens a turn after Stop", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.steeringOutcome = "injected";
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "start background work" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "task-1",
			name: "background",
		});
		await flush();
		adapter.cancelTurn();
		agent.releasePrompts("end_turn");
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "continuation",
			taskType: "turn",
			name: "continuation",
		});
		await flush();
		const turns = events.flatMap((event) =>
			event.kind === "turn" ? [event.turn] : [],
		);
		expect(turns.at(-1)).toMatchObject({ id: turns[0]?.id, status: "running" });
		expect(await adapter.steer([{ type: "text", text: "new request" }])).toBe(
			true,
		);
		await adapter.dispose();
	});

	it("reopens the latest turn for a turn the agent starts on its own", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "start a background subagent" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "task-1",
			name: "sleep 30",
		});
		agent.notify("sess-1", {
			sessionUpdate: "async_task_state_update",
			asyncTaskId: "task-1",
			state: "completed",
		});
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "autonomous-turn-1",
			name: "Claude is working",
			taskType: "turn",
			showInTranscript: false,
		});
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "The subagent finished." },
		});
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "async_task_state_update",
			asyncTaskId: "autonomous-turn-1",
			state: "completed",
		});
		await flush();

		const turns = events.flatMap((e) => (e.kind === "turn" ? [e.turn] : []));
		expect(new Set(turns.map((turn) => turn.id)).size).toBe(1);
		expect(turns.map((turn) => turn.status)).toEqual([
			"running",
			"completed",
			"running",
			"completed",
		]);

		agent.notify("sess-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "autonomous-turn-2",
			name: "Claude is working",
			description: "A scheduled wakeup fired.",
			taskType: "turn",
		});
		await flush();
		const wakeup = events.flatMap((e) => (e.kind === "turn" ? [e.turn] : []));
		expect(wakeup.at(-1)?.id).not.toBe(turns[0]?.id);
		const reply = events.find(
			(e) =>
				e.kind === "item" &&
				e.item.kind === "agent_message" &&
				textOf(e.item) === "The subagent finished.",
		);
		expect(reply?.kind === "item" ? reply.turnId : null).toBe(
			turns[0]?.id ?? "",
		);
		expect(
			events.some(
				(e) =>
					e.kind === "session" &&
					(e.session.backgroundTasks ?? []).some(
						(task) => task.id === "autonomous-turn-1",
					),
			),
		).toBe(false);

		await adapter.dispose();
	});

	for (const [ending, end] of [
		["stopped", (agent: FakeAcpAgent) => agent.releasePrompts("cancelled")],
		["failed", (agent: FakeAcpAgent) => agent.failHeldPrompts(-32603, "boom")],
	] as const) {
		it(`leaves a ${ending} turn as it ended when the agent starts a turn on its own`, async () => {
			const agent = new FakeAcpAgent();
			agent.protocolVersion = 1;
			agent.holdPrompts = true;
			const { adapter, events } = startAdapter(agent);
			await flush();
			adapter.prompt([{ type: "text", text: "start a background subagent" }]);
			await flush();
			agent.notify("sess-1", {
				sessionUpdate: "async_task_spawned",
				asyncTaskId: "task-1",
				name: "sleep 30",
			});
			agent.notify("sess-1", {
				sessionUpdate: "async_task_state_update",
				asyncTaskId: "task-1",
				state: "completed",
			});
			end(agent);
			await flush();

			agent.notify("sess-1", {
				sessionUpdate: "async_task_spawned",
				asyncTaskId: "autonomous-turn-1",
				name: "Claude is working",
				taskType: "turn",
			});
			await flush();

			const turns = events.flatMap((e) => (e.kind === "turn" ? [e.turn] : []));
			const first = turns.filter((turn) => turn.id === "id-1");
			expect(first.at(-1)?.status).toBe(
				ending === "stopped" ? "interrupted" : "failed",
			);
			expect(turns.at(-1)?.id).not.toBe("id-1");
			expect(turns.at(-1)?.status).toBe("running");

			await adapter.dispose();
		});
	}

	it("gives a turn the agent starts without background work a turn of its own", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "hello" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "autonomous-turn-1",
			name: "Claude is working",
			description: "A scheduled wakeup fired.",
			taskType: "turn",
		});
		await flush();

		const turns = events.flatMap((e) => (e.kind === "turn" ? [e.turn] : []));
		expect(turns.map((turn) => `${turn.id}:${turn.status}`)).toEqual([
			"id-1:running",
			"id-1:completed",
			`${turns[2]?.id}:running`,
		]);
		expect(turns[2]?.id).not.toBe("id-1");

		await adapter.dispose();
	});

	it("a steer waiting on a compaction is released when an autonomous turn ends", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.steeringOutcome = "injected";
		const { adapter } = startAdapter(agent);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "autonomous-turn-1",
			name: "Claude is working",
			taskType: "turn",
		});
		agent.notify("sess-1", {
			sessionUpdate: "compaction_update",
			compactionId: "c1",
			status: "in_progress",
		});
		await flush();
		let steered: boolean | undefined;
		void adapter.steer([{ type: "text", text: "and this" }]).then((taken) => {
			steered = taken;
		});
		await flush();
		expect(steered).toBeUndefined();

		agent.notify("sess-1", {
			sessionUpdate: "async_task_state_update",
			asyncTaskId: "autonomous-turn-1",
			state: "completed",
		});
		await flush();
		expect(steered).toBe(false);
		await adapter.dispose();
	});

	it("stops a turn the agent started on its own through its async task", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		const { adapter } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "autonomous-turn-1",
			name: "Claude is working",
			taskType: "turn",
		});
		await flush();
		adapter.cancelTurn();
		await flush();

		const methods = agent.sent.map((f) => f.method);
		expect(methods).toContain("_session/async_task/stop");
		expect(methods).not.toContain("session/cancel");

		await adapter.dispose();
	});

	it("ends a subagent's background task with the subagent", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Wait",
		});
		agent.notify("child-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "task-1",
			name: "sleep 120",
			canStop: true,
		});
		agent.notify("sess-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "task-2",
			name: "bun run dev",
			canStop: true,
		});
		agent.notify("sess-1", {
			sessionUpdate: "subagent_state_update",
			subagentSessionId: "child-1",
			state: "completed",
		});
		await flush();

		const lists = events.flatMap((event) =>
			event.kind === "session" && event.session.backgroundTasks
				? [event.session.backgroundTasks.map((task) => task.name)]
				: [],
		);
		expect(lists.at(-1)).toEqual(["bun run dev"]);

		agent.notify("child-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "task-3",
			name: "late",
			canStop: true,
		});
		await flush();
		const names = events.flatMap((event) =>
			event.kind === "session" && event.session.backgroundTasks
				? event.session.backgroundTasks.map((task) => task.name)
				: [],
		);
		expect(names).not.toContain("late");

		await adapter.dispose();
	});

	it("reports a running turn as awaiting background work once the agent's cycle ends", async () => {
		const agent = new FakeAcpAgent();
		agent.steeringOutcome = "injected";
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "spawn a helper" }]);
		await flush();
		const awaiting = () =>
			sessionsOf(events)
				.filter((session) => session.awaitingBackground !== undefined)
				.map((session) => session.awaitingBackground);

		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Helper",
			task: "Help",
		});
		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "Launched." },
		});
		await flush();
		expect(awaiting()).toEqual([]);

		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			used: 10,
			size: 100,
			cost: { amount: 0.01, currency: "USD" },
		});
		await flush();
		expect(awaiting()).toEqual([true]);

		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "Answering you." },
		});
		await flush();
		expect(awaiting()).toEqual([true, false]);

		await adapter.dispose();
	});

	it("reports the session idle while the turn is held only for background work", async () => {
		const agent = new FakeAcpAgent();
		agent.steeringOutcome = "injected";
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "spawn a helper" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Helper",
			task: "Help",
		});
		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			used: 10,
			size: 100,
			cost: { amount: 0.01, currency: "USD" },
		});
		await flush();
		expect(sessionsOf(events).at(-1)?.status).toBe("idle");

		const id = agent.requestElicitation({
			_meta: { codex: { delivery: "async" } },
			message: "Which database?",
		});
		await flush();
		expect(sessionsOf(events).at(-1)?.status).toBe("awaiting_input");
		agent.cancelRequest(id);
		await flush();
		expect(sessionsOf(events).at(-1)?.status).toBe("idle");

		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "The helper finished." },
		});
		await flush();
		expect(sessionsOf(events).at(-1)?.status).toBe("running");
		await adapter.dispose();
	});

	it("a running state update ends a background-only hold", async () => {
		const agent = new FakeAcpAgent();
		agent.steeringOutcome = "injected";
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "spawn a helper" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Helper",
			task: "Help",
		});
		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			used: 10,
			size: 100,
			cost: { amount: 0.01, currency: "USD" },
		});
		await flush();
		expect(sessionsOf(events).at(-1)?.awaitingBackground).toBe(true);

		agent.notify("sess-1", { sessionUpdate: "state_update", state: "running" });
		await flush();
		const held = sessionsOf(events)
			.filter((session) => session.awaitingBackground !== undefined)
			.at(-1);
		expect(held?.awaitingBackground).toBe(false);
		expect(sessionsOf(events).at(-1)?.status).toBe("running");
		await adapter.dispose();
	});

	it("records a reply in full when the agent's cycle ends, not when the next item starts", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "say hi" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "Hello " },
		});
		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "there." },
		});
		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			used: 10,
			size: 100,
			cost: { amount: 0.01, currency: "USD" },
		});
		await flush();

		const recorded = events.flatMap((event) =>
			event.kind === "item" && event.item.kind === "agent_message"
				? [(event.item as { text: string }).text]
				: [],
		);
		expect(recorded.at(-1)).toBe("Hello there.");
		await adapter.dispose();
	});

	it("reports context usage on the running turn as the agent streams it", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "read the readme" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			used: 12_000,
			size: 200_000,
		});
		await flush();

		const turns = events.flatMap((event) =>
			event.kind === "turn" ? [event.turn] : [],
		);
		expect(turns.at(-1)).toMatchObject({
			status: "running",
			sessionUsage: { contextUsed: 12_000, contextSize: 200_000 },
		});
		await adapter.dispose();
	});

	it("ends a turn with its token usage and the session's cost so far", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "read the readme" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			used: 30_000,
			size: 200_000,
			cost: { amount: 0.42, currency: "USD" },
		});
		agent.releasePrompts("end_turn", {
			usage: { inputTokens: 900, outputTokens: 120, cachedReadTokens: 28_000 },
		});
		await flush();

		const turns = events.flatMap((event) =>
			event.kind === "turn" ? [event.turn] : [],
		);
		expect(turns.at(-1)).toMatchObject({
			status: "completed",
			usage: {
				inputTokens: 900,
				cachedInputTokens: 28_000,
				outputTokens: 120,
				contextUsed: 30_000,
				contextSize: 200_000,
			},
			sessionUsage: {
				contextUsed: 30_000,
				contextSize: 200_000,
				costUsd: 0.42,
			},
		});
		await adapter.dispose();
	});

	it("keeps the session cost current when the agent reports it after the turn", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "read the readme" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			used: 30_000,
			size: 200_000,
		});
		agent.releasePrompts("end_turn");
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			cost: { amount: 0.5, currency: "USD" },
		});
		await flush();

		const turns = events.flatMap((event) =>
			event.kind === "turn" ? [event.turn] : [],
		);
		expect(turns.at(-1)).toMatchObject({
			status: "completed",
			sessionUsage: { contextUsed: 30_000, contextSize: 200_000, costUsd: 0.5 },
		});
		await adapter.dispose();
	});

	it("keeps a cost the agent reported before any context usage", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "read the readme" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			cost: { amount: 0.2, currency: "USD" },
		});
		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			used: 9_000,
			size: 200_000,
		});
		await flush();

		const turns = events.flatMap((event) =>
			event.kind === "turn" ? [event.turn] : [],
		);
		expect(turns.at(-1)?.sessionUsage).toEqual({
			contextUsed: 9_000,
			contextSize: 200_000,
			costUsd: 0.2,
		});
		await adapter.dispose();
	});

	it("sends usage again only when it changed", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "read the readme" }]);
		await flush();
		const turnEvents = () =>
			events.filter((event) => event.kind === "turn").length;
		const before = turnEvents();

		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			used: 12_000,
			size: 200_000,
		});
		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			used: 12_000,
			size: 200_000,
		});
		await flush();

		expect(turnEvents()).toBe(before + 1);
		await adapter.dispose();
	});

	it("ends the agent's cycle on a cost-only usage update without reporting usage", async () => {
		const agent = new FakeAcpAgent();
		agent.steeringOutcome = "injected";
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "spawn a helper" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Helper",
			task: "Help",
		});
		await flush();
		const turnsBefore = events.filter((event) => event.kind === "turn").length;

		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			cost: { amount: 0.01, currency: "USD" },
		});
		await flush();

		expect(
			sessionsOf(events).some((session) => session.awaitingBackground),
		).toBe(true);
		expect(events.filter((event) => event.kind === "turn")).toHaveLength(
			turnsBefore,
		);
		await adapter.dispose();
	});

	it("treats a steered turn as working until the steered reply streams", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.steeringOutcome = "injected";
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "spawn a helper" }]);
		await flush();
		const awaiting = () =>
			sessionsOf(events)
				.filter((session) => session.awaitingBackground !== undefined)
				.map((session) => session.awaitingBackground);
		const cycleEnds = () =>
			agent.notify("sess-1", {
				sessionUpdate: "usage_update",
				used: 10,
				size: 100,
				cost: { amount: 0.01, currency: "USD" },
			});
		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Helper",
			task: "Help",
		});
		cycleEnds();
		await flush();
		expect(awaiting()).toEqual([true]);

		await adapter.steer([{ type: "text", text: "and this" }]);
		expect(awaiting()).toEqual([true, false]);

		cycleEnds();
		await flush();
		expect(awaiting()).toEqual([true, false]);

		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "Answer." },
		});
		cycleEnds();
		await flush();
		expect(awaiting()).toEqual([true, false, true]);

		await adapter.dispose();
	});

	it("counts a compaction as the steered cycle's activity", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.steeringOutcome = "injected";
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "spawn a helper" }]);
		await flush();
		const awaiting = () =>
			sessionsOf(events)
				.filter((session) => session.awaitingBackground !== undefined)
				.map((session) => session.awaitingBackground);
		const cycleEnds = () =>
			agent.notify("sess-1", {
				sessionUpdate: "usage_update",
				used: 10,
				size: 100,
				cost: { amount: 0.01, currency: "USD" },
			});
		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Helper",
			task: "Help",
		});
		cycleEnds();
		await flush();
		await adapter.steer([{ type: "text", text: "and this" }]);
		cycleEnds();
		await flush();
		expect(awaiting()).toEqual([true, false]);

		agent.notify("sess-1", {
			sessionUpdate: "compaction_update",
			compactionId: "c1",
			status: "completed",
		});
		cycleEnds();
		await flush();
		expect(awaiting()).toEqual([true, false, true]);

		await adapter.dispose();
	});

	it("does not count a background task left over from an earlier turn", async () => {
		const agent = new FakeAcpAgent();
		agent.steeringOutcome = "injected";
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "start the dev server" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "task-1",
			name: "bun run dev",
			canStop: true,
		});
		await flush();

		agent.holdPrompts = true;
		adapter.prompt([{ type: "text", text: "now something else" }]);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			used: 10,
			size: 100,
			cost: { amount: 0.01, currency: "USD" },
		});
		await flush();

		expect(
			sessionsOf(events).some((session) => session.awaitingBackground),
		).toBe(false);
		await adapter.dispose();
	});

	it("never reports awaiting background work for an agent that cannot steer", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "spawn a helper" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Helper",
			task: "Help",
		});
		agent.notify("sess-1", {
			sessionUpdate: "usage_update",
			used: 10,
			size: 100,
			cost: { amount: 0.01, currency: "USD" },
		});
		await flush();

		expect(
			sessionsOf(events).some((session) => session.awaitingBackground),
		).toBe(false);
		await adapter.dispose();
	});

	it("shows a subagent from its spawn until its state ends, nesting its session under its tool call", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{
				backgroundDetailIntervalMs: 0,
			},
		);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Count files",
			task: "Count the files",
		});
		agent.notify("child-1", {
			sessionUpdate: "tool_call",
			toolCallId: "bash-1",
			title: "find . | wc -l",
			kind: "execute",
			status: "pending",
		});
		agent.notify("sess-1", {
			sessionUpdate: "subagent_state_update",
			subagentSessionId: "child-1",
			state: "completed",
		});
		await flush();

		const toolCalls = itemsOf(events).filter((i) => i.kind === "tool_call");
		const nested = toolCalls.find((i) => i.id === "sub:child-1:bash-1");
		expect(nested).toMatchObject({
			parentItemId: "subagent:child-1",
			title: "find . | wc -l",
			toolKind: "execute",
		});
		expect(toolCalls.at(-1)).toMatchObject({
			title: "Count files",
			subagent: true,
			status: "completed",
		});
		const lists = events.flatMap((event) =>
			event.kind === "session" && event.session.backgroundTasks
				? [
						event.session.backgroundTasks.map(
							(task) => `${task.kind}:${task.name}`,
						),
					]
				: [],
		);
		expect(lists).toEqual([["subagent:Count files"], []]);
		const steps = events.flatMap((event) =>
			event.kind === "delta" && event.delta.type === "background"
				? [event.delta]
				: [],
		);
		expect(steps).toEqual([
			{
				type: "background",
				itemId: "subagent:child-1",
				append: "find . | wc -l",
			},
		]);

		await adapter.dispose();
	});

	it("a subagent starting its own subagent leaves the main message whole", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Outer",
		});
		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "Hello " },
		});
		agent.notify("child-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-2",
			name: "Inner",
		});
		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "world" },
		});
		await flush();
		const mainMessageIds = new Set(
			itemsOf(events)
				.filter((item) => item.kind === "agent_message" && !item.parentItemId)
				.map((item) => item.id),
		);
		expect(mainMessageIds.size).toBe(1);
		await adapter.dispose();
	});

	it("streams a subagent's messages and reasoning as nested items", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Review",
		});
		agent.notify("child-1", {
			sessionUpdate: "agent_message_chunk",
			messageId: "m1",
			content: { type: "text", text: "Looking " },
		});
		agent.notify("child-1", {
			sessionUpdate: "agent_message_chunk",
			messageId: "m1",
			content: { type: "text", text: "closer." },
		});
		await flush();

		const textDeltas = events.flatMap((event) =>
			event.kind === "delta" && event.delta.type === "text"
				? [event.delta]
				: [],
		);
		expect(textDeltas).toEqual([
			{
				type: "text",
				itemId: "sub:child-1:agent_message:m1",
				append: "Looking ",
				parentItemId: "subagent:child-1",
			},
			{
				type: "text",
				itemId: "sub:child-1:agent_message:m1",
				append: "closer.",
				parentItemId: "subagent:child-1",
			},
		]);

		agent.notify("child-1", {
			sessionUpdate: "agent_thought_chunk",
			content: { type: "text", text: "hmm" },
		});
		agent.notify("sess-1", {
			sessionUpdate: "subagent_state_update",
			subagentSessionId: "child-1",
			state: "completed",
		});
		await flush();

		const messages = itemsOf(events).filter(
			(i) =>
				i.kind === "agent_message" && i.parentItemId === "subagent:child-1",
		);
		expect(messages.at(-1)).toMatchObject({
			id: "sub:child-1:agent_message:m1",
			text: "Looking closer.",
		});

		const reasoning = itemsOf(events).filter(
			(i) => i.kind === "reasoning" && i.parentItemId === "subagent:child-1",
		);
		expect(reasoning.at(-1)).toMatchObject({ text: "hmm" });
		// Finishing the subagent settles text that was still streaming.
		expect(reasoning.at(-1)?.completedAtMs).toBeDefined();

		await adapter.dispose();
	});

	it("nests a subagent's own subagent a level deeper", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Explore",
		});
		agent.notify("child-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "grand-1",
			name: "Search",
			task: "Find the file",
		});
		agent.notify("grand-1", {
			sessionUpdate: "tool_call",
			toolCallId: "grep-1",
			title: "grep foo",
			kind: "search",
			status: "completed",
		});
		await flush();

		const toolCalls = itemsOf(events).filter((i) => i.kind === "tool_call");
		expect(toolCalls.find((i) => i.id === "subagent:grand-1")).toMatchObject({
			parentItemId: "subagent:child-1",
			subagent: true,
		});
		expect(toolCalls.find((i) => i.id === "sub:grand-1:grep-1")).toMatchObject({
			parentItemId: "subagent:grand-1",
			title: "grep foo",
		});

		await adapter.dispose();
	});

	it("nests a subagent's permission request under its tool call", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Run tests",
		});
		agent.notify("child-1", {
			sessionUpdate: "tool_call",
			toolCallId: "bash-1",
			title: "bun test",
			kind: "execute",
			status: "in_progress",
		});
		agent.requestSubagentPermission("child-1", "bash-1", 9101);
		await flush();

		const approvals = itemsOf(events).filter(
			(i) => i.kind === "approval_request",
		);
		expect(approvals).toHaveLength(1);
		expect(approvals[0]).toMatchObject({
			parentItemId: "subagent:child-1",
			targetItemId: "sub:child-1:bash-1",
		});

		await adapter.dispose();
	});

	it("a subagent permission without a toolCallId targets nothing", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Run tests",
		});
		agent.notify("child-1", {
			sessionUpdate: "tool_call",
			toolCallId: "bash-1",
			title: "bun test",
			kind: "execute",
			status: "in_progress",
		});
		agent.requestSubagentPermissionWithoutToolCall("child-1");
		await flush();

		const approvals = itemsOf(events).filter(
			(i) => i.kind === "approval_request",
		);
		expect(approvals).toHaveLength(1);
		expect(approvals[0]).toMatchObject({
			parentItemId: "subagent:child-1",
			targetItemId: null,
		});

		await adapter.dispose();
	});

	it("a subagent elicitation without a toolCallId targets nothing", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Run tests",
		});
		agent.requestElicitation({
			sessionId: "child-1",
			message: "Which database?",
			requestedSchema: { type: "object", properties: {} },
		});
		await flush();

		const approvals = itemsOf(events).filter(
			(i) => i.kind === "approval_request",
		);
		expect(approvals).toHaveLength(1);
		expect(approvals[0]).toMatchObject({
			parentItemId: "subagent:child-1",
			targetItemId: null,
		});

		await adapter.dispose();
	});

	it("links a subagent's background task to it as the parent", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Wait",
		});
		agent.notify("child-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "task-1",
			name: "sleep 120",
			canStop: true,
		});
		await flush();

		const tasks = events.flatMap((event) =>
			event.kind === "session" && event.session.backgroundTasks
				? event.session.backgroundTasks
				: [],
		);
		expect(tasks.find((task) => task.id === "task-1")).toMatchObject({
			parentId: "subagent:child-1",
		});

		await adapter.dispose();
	});

	it("drops a parent update for a subagent call it never opened, but keeps an untitled new call", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "agent-1",
			status: "completed",
			_meta: { claudeCode: { toolName: "Agent" } },
		});
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "read-1",
			kind: "read",
			status: "in_progress",
		});
		await flush();

		const ids = itemsOf(events)
			.filter((i) => i.kind === "tool_call")
			.map((i) => i.id);
		expect(ids).not.toContain("agent-1");
		expect(ids).toContain("read-1");

		await adapter.dispose();
	});

	it("a hidden subagent control call still ends the open message", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "Starting an agent." },
		});
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "agent-1",
			status: "in_progress",
			_meta: { claudeCode: { toolName: "Agent" } },
		});
		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "It is done." },
		});
		await flush();

		const messages = new Set(
			itemsOf(events)
				.filter((item) => item.kind === "agent_message")
				.map((item) => item.id),
		);
		expect(messages.size).toBe(2);

		await adapter.dispose();
	});

	it("fails running subagents when the agent process exits", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Review",
		});
		await flush();
		agent.exit(1);
		await flush();

		const statuses = itemsOf(events).flatMap((i) =>
			i.kind === "tool_call" && i.subagent === true ? [i.status] : [],
		);
		expect(statuses).toEqual(["running", "failed"]);

		await adapter.dispose();
	});

	it("cancels a subagent's running compaction when the subagent ends", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Review",
		});
		agent.notify("child-1", {
			sessionUpdate: "compaction_update",
			compactionId: "c1",
			status: "in_progress",
		});
		await flush();
		agent.exit(1);
		await flush();

		const compaction = itemsOf(events).filter((i) =>
			i.id.endsWith("compaction:c1"),
		);
		expect(compaction[0]).toMatchObject({
			parentItemId: "subagent:child-1",
			text: "Compacting conversation history",
		});
		expect(compaction.at(-1)).toMatchObject({
			text: "Conversation history compaction was canceled",
			completedAtMs: expect.any(Number),
		});
		await adapter.dispose();
	});

	it("takes the chat title only from its own session", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("child-1", {
			sessionUpdate: "session_info_update",
			title: "Count files",
		});
		agent.notify("sess-1", {
			sessionUpdate: "session_info_update",
			title: "Fix the docs",
		});
		await flush();

		const titles = events.flatMap((event) =>
			event.kind === "session" && event.session.title
				? [event.session.title]
				: [],
		);
		expect(titles).toEqual(["Fix the docs"]);

		await adapter.dispose();
	});

	it("shows a failed subagent spawn the parent never opened", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "tool_call",
			toolCallId: "agent-1",
			title: "Agent",
			status: "failed",
			_meta: { claudeCode: { toolName: "Agent" } },
		});
		await flush();

		expect(
			itemsOf(events).some((i) => i.kind === "tool_call" && i.id === "agent-1"),
		).toBe(true);

		await adapter.dispose();
	});

	it("keeps a finished subagent finished when a late spawn arrives", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		const spawn = {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Review",
		};
		agent.notify("sess-1", spawn);
		agent.notify("sess-1", {
			sessionUpdate: "subagent_state_update",
			subagentSessionId: "child-1",
			state: "completed",
		});
		agent.notify("sess-1", spawn);
		await flush();

		const statuses = itemsOf(events).flatMap((i) =>
			i.kind === "tool_call" && i.subagent === true ? [i.status] : [],
		);
		expect(statuses).toEqual(["running", "completed"]);

		await adapter.dispose();
	});

	it("keeps updates from a session it does not track out of the transcript", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("other-session", {
			sessionUpdate: "tool_call",
			toolCallId: "stray-1",
			title: "ls",
			kind: "execute",
			status: "pending",
		});
		await flush();

		expect(
			itemsOf(events).some((i) => i.kind === "tool_call" && i.id === "stray-1"),
		).toBe(false);

		await adapter.dispose();
	});

	it("shows a disconnected subagent as failed", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "subagent_spawned",
			subagentSessionId: "child-1",
			name: "Review",
		});
		agent.notify("sess-1", {
			sessionUpdate: "subagent_state_update",
			subagentSessionId: "child-1",
			state: "disconnected",
		});
		await flush();

		const statuses = itemsOf(events).flatMap((i) =>
			i.kind === "tool_call" && i.subagent === true ? [i.status] : [],
		);
		expect(statuses).toEqual(["running", "failed"]);
		await adapter.dispose();
	});

	it("refuses to stop a task it does not know", async () => {
		const agent = new FakeAcpAgent();
		const { adapter } = startAdapter(agent);
		await flush();

		expect(await adapter.stopBackgroundTask("unknown")).toBe(false);
		expect(agent.sent.map((f) => f.method)).not.toContain(
			"_session/async_task/stop",
		);
		await adapter.dispose();
	});

	it("folds a v2 subagent_update into the same lifecycle", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "subagent_update",
			sessionId: "child-1",
			title: "Test runner",
		});
		agent.notify("sess-1", {
			sessionUpdate: "subagent_update",
			sessionId: "child-1",
			state: { state: "completed" },
		});
		await flush();

		const statuses = itemsOf(events).flatMap((i) =>
			i.kind === "tool_call" && i.subagent === true ? [i.status] : [],
		);
		expect(statuses).toEqual(["running", "completed"]);

		await adapter.dispose();
	});

	describe("Subagent Sessions RFD", () => {
		const announce = (
			sessionId: string,
			extra: Record<string, unknown> = {},
		) => ({
			sessionUpdate: "subagent_update",
			sessionId,
			title: "explore: look around",
			description: "Look around",
			state: { state: "running" },
			capabilities: { cancel: {}, _meta: { "sh.superset": { prompt: {} } } },
			...extra,
		});
		const subagentTask = (events: AdapterEvent[], id: string) =>
			sessionsOf(events)
				.filter((session) => session.backgroundTasks)
				.at(-1)
				?.backgroundTasks?.find((task) => task.id === id);
		const subagentItem = (events: AdapterEvent[], id: string) =>
			itemsOf(events)
				.filter((item) => item.id === id)
				.at(-1);

		it("subagent_update nests under the named tool call", async () => {
			const agent = new FakeAcpAgent();
			const { adapter, events } = startAdapter(agent);
			await flush();

			agent.notify("sess-1", {
				sessionUpdate: "tool_call_update",
				toolCallId: "task-1",
				title: "task",
				status: "in_progress",
			});
			agent.notify(
				"sess-1",
				announce("child-1", {
					_meta: { "sh.superset": { toolCallId: "task-1" } },
				}),
			);
			agent.notify("child-1", {
				sessionUpdate: "tool_call_update",
				toolCallId: "task-2",
				title: "task",
				status: "in_progress",
			});
			agent.notify(
				"child-1",
				announce("child-2", {
					_meta: { "sh.superset": { toolCallId: "task-2" } },
				}),
			);
			agent.notify("child-1", announce("child-3"));
			agent.notify("sess-1", announce("child-4"));
			await flush();

			expect(subagentItem(events, "subagent:child-1")?.parentItemId).toBe(
				"task-1",
			);
			expect(subagentItem(events, "subagent:child-2")?.parentItemId).toBe(
				"sub:child-1:task-2",
			);
			expect(subagentItem(events, "subagent:child-3")?.parentItemId).toBe(
				"subagent:child-1",
			);
			expect(
				subagentItem(events, "subagent:child-4")?.parentItemId,
			).toBeUndefined();
			expect(subagentTask(events, "subagent:child-2")?.parentId).toBe(
				"subagent:child-1",
			);

			await adapter.dispose();
		});

		it("capabilities set canStop and canSteer", async () => {
			const agent = new FakeAcpAgent();
			const { adapter, events } = startAdapter(agent);
			await flush();

			agent.notify("sess-1", announce("child-1"));
			agent.notify("sess-1", {
				sessionUpdate: "subagent_update",
				sessionId: "child-2",
				title: "plain",
				state: { state: "running" },
			});
			await flush();

			expect(subagentTask(events, "subagent:child-1")).toMatchObject({
				kind: "subagent",
				canStop: true,
				canSteer: true,
			});
			expect(subagentTask(events, "subagent:child-2")).toMatchObject({
				canStop: false,
				canSteer: false,
			});

			expect(await adapter.stopBackgroundTask("subagent:child-1")).toBe(true);
			expect(
				agent.sent.find((frame) => frame.method === "session/cancel")?.params,
			).toEqual({ sessionId: "child-1" });
			expect(await adapter.stopBackgroundTask("subagent:child-2")).toBe(false);

			await adapter.dispose();
		});

		it("steerSubagent prompts the child session", async () => {
			const agent = new FakeAcpAgent();
			const { adapter, events } = startAdapter(agent);
			await flush();

			agent.notify("sess-1", announce("child-1"));
			await flush();

			expect(
				await adapter.steerSubagent("subagent:child-1", [
					{ type: "text", text: "check the tests too" },
				]),
			).toBe(true);
			const sent = agent.sent.find((frame) => frame.method === "session/prompt")
				?.params as { sessionId: string; prompt: unknown } | undefined;
			expect(sent).toEqual({
				sessionId: "child-1",
				prompt: [{ type: "text", text: "check the tests too" }],
			});
			await flush();
			expect(
				itemsOf(events).some(
					(item) => item.kind === "user_message" && !item.parentItemId,
				),
			).toBe(false);

			await adapter.dispose();
		});

		it("does not send a pending steer to a stopped child", async () => {
			const agent = new FakeAcpAgent();
			const { adapter } = startAdapter(agent);
			await flush();
			agent.notify("sess-1", announce("child-1"));
			await flush();
			const pending = adapter.steerSubagent("subagent:child-1", [
				{ type: "text", text: "follow up" },
			]);
			expect(await adapter.stopBackgroundTask("subagent:child-1")).toBe(true);
			expect(await pending).toBe(false);
			expect(agent.sent.map((frame) => frame.method)).not.toContain(
				"session/prompt",
			);
			await adapter.dispose();
		});

		it("renders a steer echo in the child", async () => {
			const agent = new FakeAcpAgent();
			const { adapter, events } = startAdapter(agent);
			await flush();

			agent.notify("sess-1", announce("child-1"));
			agent.notify("child-1", {
				sessionUpdate: "user_message",
				messageId: "steer-1",
				content: [{ type: "text", text: "check the tests too" }],
			});
			await flush();

			expect(
				subagentItem(events, "sub:child-1:user_message:steer-1"),
			).toMatchObject({
				kind: "user_message",
				parentItemId: "subagent:child-1",
				content: [{ type: "text", text: "check the tests too" }],
			});
			expect(
				itemsOf(events).some(
					(item) => item.kind === "user_message" && !item.parentItemId,
				),
			).toBe(false);

			await adapter.dispose();
		});

		it("steer on a finished subagent", async () => {
			const agent = new FakeAcpAgent();
			const { adapter } = startAdapter(agent);
			await flush();

			agent.notify("sess-1", announce("child-1"));
			agent.notify("sess-1", announce("child-2"));
			agent.notify("sess-1", {
				sessionUpdate: "subagent_update",
				sessionId: "child-1",
				state: { state: "idle", stopReason: "end_turn" },
			});
			await flush();

			const content = [{ type: "text" as const, text: "more" }];
			expect(await adapter.steerSubagent("subagent:child-1", content)).toBe(
				false,
			);
			expect(await adapter.steerSubagent("unknown", content)).toBe(false);
			expect(agent.sent.map((frame) => frame.method)).not.toContain(
				"session/prompt",
			);

			agent.finishedSubagents.add("child-2");
			expect(await adapter.steerSubagent("subagent:child-2", content)).toBe(
				false,
			);

			await adapter.dispose();
		});

		it("does not steer a subagent without the prompt capability", async () => {
			const agent = new FakeAcpAgent();
			const { adapter } = startAdapter(agent);
			await flush();

			agent.notify("sess-1", {
				sessionUpdate: "subagent_update",
				sessionId: "child-1",
				title: "plain",
				state: { state: "running" },
				capabilities: { cancel: {} },
			});
			await flush();

			expect(
				await adapter.steerSubagent("subagent:child-1", [
					{ type: "text", text: "more" },
				]),
			).toBe(false);
			expect(agent.sent.map((frame) => frame.method)).not.toContain(
				"session/prompt",
			);

			await adapter.dispose();
		});

		it("stopping a subagent cancels its session", async () => {
			const agent = new FakeAcpAgent();
			const { adapter } = startAdapter(agent);
			await flush();

			agent.notify("sess-1", announce("child-1"));
			await flush();

			expect(await adapter.stopBackgroundTask("subagent:child-1")).toBe(true);
			expect(
				agent.sent
					.filter((frame) => frame.method === "session/cancel")
					.map((frame) => frame.params),
			).toEqual([{ sessionId: "child-1" }]);

			await adapter.dispose();
		});

		const approvalOf = (events: AdapterEvent[], id: string) =>
			itemsOf(events)
				.filter((item) => item.id === id)
				.at(-1);
		const statusOf = (events: AdapterEvent[]) =>
			sessionsOf(events)
				.filter((session) => session.status)
				.at(-1)?.status;

		it("answers a live subagent on its own request while the main session is idle", async () => {
			const agent = new FakeAcpAgent();
			agent.protocolVersion = 1;
			const { adapter, events } = startAdapter(agent);
			await flush();
			agent.notify("sess-1", announce("child-1"));
			const id = agent.requestElicitation({
				sessionId: "child-1",
				_meta: { codex: { delivery: "async" } },
				message: "Which database?",
				requestedSchema: { properties: { database: { type: "string" } } },
			});
			await flush();
			const question = itemsOf(events).find(
				(item) => item.kind === "approval_request",
			);
			adapter.respondToApproval(question?.id ?? "", {
				type: "form",
				values: { database: "Redis" },
			});
			await flush();
			expect(agent.responseTo(id)?.result).toEqual({
				action: "accept",
				content: { database: "Redis" },
			});
			expect(
				agent.sent.some((frame) => frame.method === "session/prompt"),
			).toBe(false);
			expect(statusOf(events)).toBe("idle");
			await adapter.dispose();
		});

		it("answering a subagent's approval while the main session is idle leaves it idle", async () => {
			const agent = new FakeAcpAgent();
			const { adapter, events } = startAdapter(agent);
			await flush();

			agent.notify("sess-1", announce("child-1"));
			agent.requestSubagentPermission("child-1", "bash-1", 9101);
			await flush();
			expect(statusOf(events)).toBe("awaiting_input");

			adapter.respondToApproval("approval:sub:child-1:bash-1", {
				type: "accept",
			});
			await flush();

			expect(statusOf(events)).toBe("idle");
			await adapter.dispose();
		});

		it("answering a subagent's approval during a main turn sets it running", async () => {
			const agent = new FakeAcpAgent();
			agent.holdPrompts = true;
			const { adapter, events } = startAdapter(agent);
			await flush();
			adapter.prompt([{ type: "text", text: "go" }]);
			await flush();

			agent.notify("sess-1", announce("child-1"));
			agent.requestSubagentPermission("child-1", "bash-1", 9101);
			await flush();
			adapter.respondToApproval("approval:sub:child-1:bash-1", {
				type: "accept",
			});
			await flush();

			expect(statusOf(events)).toBe("running");
			await adapter.dispose();
		});

		it("settles a child approval when the parent loses its session", async () => {
			const agent = new FakeAcpAgent();
			agent.holdPrompts = true;
			const { adapter, events } = startAdapter(agent);
			await flush();
			adapter.prompt([{ type: "text", text: "go" }]);
			await flush();

			agent.notify("sess-1", announce("child-1"));
			agent.requestSubagentPermission("child-1", "bash-1", 9101);
			await flush();
			agent.failHeldPrompts(-32002, "Resource not found");
			await flush();

			expect(agent.responseTo(9101)).toBeUndefined();
			expect(approvalOf(events, "approval:sub:child-1:bash-1")).toMatchObject({
				status: "stale",
			});
			expect(statusOf(events)).toBe("dead");
			await adapter.dispose();
		});

		it("keeps a running subagent's approval open when the parent turn ends", async () => {
			const agent = new FakeAcpAgent();
			agent.holdPrompts = true;
			const { adapter, events } = startAdapter(agent);
			await flush();
			adapter.prompt([{ type: "text", text: "go" }]);
			await flush();

			agent.notify("sess-1", announce("child-1"));
			agent.requestSubagentPermission("child-1", "bash-1", 9101);
			await flush();
			agent.releasePrompts("end_turn");
			await flush();

			expect(agent.responseTo(9101)).toBeUndefined();
			expect(approvalOf(events, "approval:sub:child-1:bash-1")).toMatchObject({
				status: "pending",
			});
			expect(statusOf(events)).toBe("awaiting_input");
			await adapter.dispose();
		});

		it("stopping a subagent cancels its own and its subagents' approvals", async () => {
			const agent = new FakeAcpAgent();
			const { adapter, events } = startAdapter(agent);
			await flush();

			agent.notify("sess-1", announce("child-1"));
			agent.notify("child-1", announce("child-2"));
			agent.notify("sess-1", announce("other"));
			agent.requestSubagentPermission("child-1", "bash-1", 9101);
			agent.requestSubagentPermission("child-2", "bash-2", 9102);
			agent.requestSubagentPermission("other", "bash-3", 9103);
			await flush();

			expect(await adapter.stopBackgroundTask("subagent:child-1")).toBe(true);
			await flush();

			for (const id of [9101, 9102]) {
				expect(agent.responseTo(id)?.result).toEqual({
					outcome: { outcome: "cancelled" },
				});
			}
			expect(agent.responseTo(9103)).toBeUndefined();
			expect(approvalOf(events, "approval:sub:child-2:bash-2")).toMatchObject({
				status: "stale",
			});
			expect(statusOf(events)).toBe("awaiting_input");
			await adapter.dispose();
		});

		it("a subagent that ends answers its open approval as cancelled", async () => {
			const agent = new FakeAcpAgent();
			const { adapter, events } = startAdapter(agent);
			await flush();

			agent.notify("sess-1", {
				sessionUpdate: "subagent_spawned",
				subagentSessionId: "child-1",
				name: "Run tests",
			});
			agent.requestSubagentPermission("child-1", "bash-1", 9101);
			await flush();
			agent.notify("sess-1", {
				sessionUpdate: "subagent_state_update",
				subagentSessionId: "child-1",
				state: "completed",
			});
			await flush();

			expect(agent.responseTo(9101)?.result).toEqual({
				outcome: { outcome: "cancelled" },
			});
			expect(approvalOf(events, "approval:sub:child-1:bash-1")).toMatchObject({
				status: "stale",
			});
			expect(statusOf(events)).toBe("idle");
			await adapter.dispose();
		});

		it("clearing sh.superset turns steering off", async () => {
			const agent = new FakeAcpAgent();
			const { adapter, events } = startAdapter(agent);
			await flush();

			agent.notify("sess-1", announce("child-1"));
			agent.notify("sess-1", {
				sessionUpdate: "subagent_update",
				sessionId: "child-1",
				state: { state: "requires_action" },
				capabilities: { cancel: {}, _meta: { "sh.superset": null } },
			});
			await flush();

			expect(subagentTask(events, "subagent:child-1")).toMatchObject({
				canStop: true,
				canSteer: false,
			});
			expect(subagentItem(events, "subagent:child-1")).toMatchObject({
				status: "running",
			});

			await adapter.dispose();
		});

		it("idle error", async () => {
			const agent = new FakeAcpAgent();
			const { adapter, events } = startAdapter(agent);
			await flush();

			for (const id of ["child-1", "child-2", "child-3"])
				agent.notify("sess-1", announce(id));
			agent.notify("sess-1", {
				sessionUpdate: "subagent_update",
				sessionId: "child-1",
				state: { state: "idle", stopReason: "error" },
				capabilities: { cancel: {}, _meta: { "sh.superset": null } },
			});
			agent.notify("sess-1", {
				sessionUpdate: "subagent_update",
				sessionId: "child-2",
				state: { state: "idle", stopReason: "cancelled" },
			});
			agent.notify("sess-1", {
				sessionUpdate: "subagent_update",
				sessionId: "child-3",
				state: { state: "idle", stopReason: "end_turn" },
			});
			await flush(40);

			expect(subagentItem(events, "subagent:child-1")?.status).toBe("failed");
			expect(subagentItem(events, "subagent:child-2")?.status).toBe("canceled");
			expect(subagentItem(events, "subagent:child-3")?.status).toBe(
				"completed",
			);
			expect(subagentTask(events, "subagent:child-1")).toBeUndefined();

			await adapter.dispose();
		});

		it("session_message lands in the child", async () => {
			const agent = new FakeAcpAgent();
			const { adapter, events } = startAdapter(agent);
			await flush();

			agent.notify("sess-1", announce("child-1"));
			agent.notify("child-1", {
				sessionUpdate: "session_message",
				messageId: "subagent-task",
				senderSessionId: "sess-1",
				recipientSessionId: "child-1",
				content: [{ type: "text", text: "Look around" }],
			});
			agent.notify("child-1", {
				sessionUpdate: "session_message_chunk",
				messageId: "subagent-task",
				senderSessionId: "sess-1",
				recipientSessionId: "child-1",
				content: { type: "text", text: " carefully" },
			});
			await flush();

			const task = subagentItem(
				events,
				"sub:child-1:user_message:subagent-task",
			);
			expect(task).toMatchObject({
				kind: "user_message",
				parentItemId: "subagent:child-1",
				content: [{ type: "text", text: "Look around carefully" }],
			});

			await adapter.dispose();
		});

		it("does not render a subagent's report to its parent", async () => {
			const agent = new FakeAcpAgent();
			const { adapter, events } = startAdapter(agent);
			await flush();

			agent.notify("sess-1", announce("child-1"));
			agent.notify("child-1", {
				sessionUpdate: "agent_message",
				messageId: "a1",
				content: [{ type: "text", text: "Found it." }],
			});
			agent.notify("sess-1", {
				sessionUpdate: "subagent_update",
				sessionId: "child-1",
				state: { state: "idle", stopReason: "end_turn" },
			});
			agent.notify("child-1", {
				sessionUpdate: "session_message",
				messageId: "subagent-report",
				senderSessionId: "child-1",
				recipientSessionId: "sess-1",
				content: [{ type: "text", text: "Found it." }],
			});
			await flush();

			const childTexts = itemsOf(events).filter(
				(item) =>
					item.parentItemId === "subagent:child-1" && item.kind !== "tool_call",
			);
			expect(new Set(childTexts.map((item) => item.id))).toEqual(
				new Set(["sub:child-1:agent_message:a1"]),
			);

			await adapter.dispose();
		});

		it("keeps a child's state_update off the main session", async () => {
			const agent = new FakeAcpAgent();
			agent.holdPrompts = true;
			const { adapter, events } = startAdapter(agent);
			await flush();
			adapter.prompt([{ type: "text", text: "go" }]);
			await flush();

			agent.notify("sess-1", announce("child-1"));
			agent.notify("child-1", {
				sessionUpdate: "state_update",
				state: "idle",
				stopReason: "end_turn",
			});
			await flush();

			expect(
				sessionsOf(events)
					.filter((session) => session.status)
					.at(-1)?.status,
			).toBe("running");
			expect(
				events.some(
					(event) => event.kind === "turn" && event.turn.status !== "running",
				),
			).toBe(false);
			expect(subagentItem(events, "subagent:child-1")?.status).toBe("running");

			await adapter.dispose();
		});

		it("resume clears capabilities", async () => {
			const agent = new FakeAcpAgent();
			agent.replayUpdates = [announce("child-1")];
			const { adapter, events } = startAdapter(agent, "sess-1");
			await flush(40);

			expect(subagentTask(events, "subagent:child-1")).toMatchObject({
				canStop: true,
				canSteer: false,
			});

			agent.notify("sess-1", {
				sessionUpdate: "subagent_update",
				sessionId: "child-1",
				capabilities: { cancel: {}, _meta: { "sh.superset": { prompt: {} } } },
			});
			await flush();
			expect(subagentTask(events, "subagent:child-1")?.canSteer).toBe(true);

			await adapter.dispose();
		});
		describe("resumable named subagents", () => {
			type Status = "running" | "idle" | "stopped" | "failed";
			const update = (
				sessionId: string,
				status: Status,
				options: { closed?: boolean; background?: boolean } = {},
			) => ({
				sessionUpdate: "subagent_update",
				sessionId,
				state:
					status === "running"
						? { state: "running" }
						: {
								state: "idle",
								stopReason:
									status === "stopped"
										? "cancelled"
										: status === "failed"
											? "error"
											: "end_turn",
							},
				capabilities: {
					cancel: status === "running" ? {} : null,
					_meta: {
						"sh.superset":
							status === "stopped" || options.closed
								? null
								: {
										prompt: {},
										...(options.background ? { background: {} } : {}),
									},
					},
				},
				_meta: {
					"sh.superset": {
						toolCallId: "task-1",
						name: `${sessionId}-name`,
						status,
					},
				},
			});
			const start = (sessionId: string, background = false) => ({
				...update(sessionId, "running", { background }),
				title: "explore: look around",
				description: "Look around",
			});

			it("the name titles the subagent", async () => {
				const agent = new FakeAcpAgent();
				const { adapter, events } = startAdapter(agent);
				await flush();

				agent.notify("sess-1", start("child-1"));
				await flush();

				expect(subagentItem(events, "subagent:child-1")).toMatchObject({
					title: "child-1-name",
					status: "running",
					subagentStatus: "running",
				});
				expect(subagentTask(events, "subagent:child-1")).toMatchObject({
					name: "child-1-name",
					subagentStatus: "running",
				});

				await adapter.dispose();
			});

			it("a running subagent's step is its latest child tool call", async () => {
				const agent = new FakeAcpAgent();
				const { adapter, events } = startAdapter(
					agent,
					undefined,
					{},
					{ backgroundDetailIntervalMs: 0 },
				);
				await flush();

				agent.notify("sess-1", start("child-1"));
				agent.notify("child-1", {
					sessionUpdate: "tool_call_update",
					toolCallId: "bash-1",
					name: "Bash",
					title: "sleep 10",
					kind: "execute",
					status: "in_progress",
					content: null,
					locations: null,
				});
				agent.notify("child-1", {
					sessionUpdate: "tool_call_update",
					toolCallId: "bash-1",
					status: "completed",
				});
				await flush();

				const steps = events.flatMap((event) =>
					event.kind === "delta" && event.delta.type === "background"
						? [event.delta.append]
						: [],
				);
				expect(steps).toEqual(["sleep 10"]);

				await adapter.dispose();
			});

			it("an idle subagent can be steered", async () => {
				const agent = new FakeAcpAgent();
				const { adapter, events } = startAdapter(agent);
				await flush();

				agent.notify("sess-1", start("child-1"));
				agent.notify("sess-1", update("child-1", "idle"));
				await flush();

				expect(subagentItem(events, "subagent:child-1")).toMatchObject({
					status: "completed",
					subagentStatus: "idle",
					canSteer: true,
					canStop: false,
					canBackground: false,
				});
				expect(subagentTask(events, "subagent:child-1")).toBeUndefined();

				expect(
					await adapter.steerSubagent("subagent:child-1", [
						{ type: "text", text: "look at b too" },
					]),
				).toBe(true);
				expect(
					agent.sent.find((frame) => frame.method === "session/prompt")?.params,
				).toMatchObject({ sessionId: "child-1" });

				agent.notify("sess-1", update("child-1", "running"));
				agent.notify("child-1", {
					sessionUpdate: "agent_message",
					messageId: "a2",
					content: [{ type: "text", text: "Looked at b." }],
				});
				await flush();

				const item = subagentItem(events, "subagent:child-1");
				expect(item).toMatchObject({
					status: "running",
					subagentStatus: "running",
				});
				expect(item?.completedAtMs).toBeUndefined();
				expect(
					itemsOf(events).filter(
						(each) => each.kind === "tool_call" && each.subagent,
					).length,
				).toBeGreaterThan(0);
				expect(
					new Set(
						itemsOf(events)
							.filter((each) => each.kind === "tool_call" && each.subagent)
							.map((each) => each.id),
					),
				).toEqual(new Set(["subagent:child-1"]));
				expect(
					subagentItem(events, "sub:child-1:agent_message:a2"),
				).toMatchObject({
					parentItemId: "subagent:child-1",
				});
				expect(item).toMatchObject({ canStop: true, canSteer: true });
				expect(subagentTask(events, "subagent:child-1")).toMatchObject({
					canStop: true,
					canSteer: true,
					subagentStatus: "running",
				});

				await adapter.dispose();
			});

			it("an idle update without capabilities drops stop and background", async () => {
				const agent = new FakeAcpAgent();
				const { adapter, events } = startAdapter(agent);
				await flush();

				agent.notify("sess-1", start("child-1", true));
				const { capabilities: _capabilities, ...idle } = update(
					"child-1",
					"idle",
				);
				agent.notify("sess-1", idle);
				await flush();

				expect(subagentItem(events, "subagent:child-1")).toMatchObject({
					subagentStatus: "idle",
					canSteer: true,
					canStop: false,
					canBackground: false,
				});

				await adapter.dispose();
			});

			it("a replayed idle subagent is closed", async () => {
				const agent = new FakeAcpAgent();
				agent.replayUpdates = [start("child-1"), update("child-1", "idle")];
				const { adapter, events } = startAdapter(agent, "sess-1");
				await flush(40);

				expect(subagentItem(events, "subagent:child-1")).toMatchObject({
					status: "completed",
					subagentStatus: "idle",
					canSteer: false,
					canStop: false,
				});
				expect(subagentTask(events, "subagent:child-1")).toBeUndefined();
				expect(
					await adapter.steerSubagent("subagent:child-1", [
						{ type: "text", text: "more" },
					]),
				).toBe(false);

				await adapter.dispose();
			});

			it("an open idle subagent stays finished when the agent exits", async () => {
				const agent = new FakeAcpAgent();
				const { events } = startAdapter(agent);
				await flush();

				agent.notify("sess-1", start("child-1"));
				agent.notify("sess-1", update("child-1", "idle"));
				await flush();
				agent.exit(1);
				await flush();

				expect(subagentItem(events, "subagent:child-1")).toMatchObject({
					status: "completed",
					subagentStatus: "idle",
					canSteer: false,
				});
			});

			it("a subagent steer waits past the request timeout", async () => {
				jest.useFakeTimers();
				try {
					const agent = new FakeAcpAgent();
					agent.holdChildPrompts = true;
					const { adapter } = startAdapter(
						agent,
						undefined,
						{},
						{ requestTimeoutMs: 5 },
					);
					await flush();

					agent.notify("sess-1", start("child-1"));
					await flush();

					const steered = adapter.steerSubagent("subagent:child-1", [
						{ type: "text", text: "one" },
					]);
					await flush();
					jest.advanceTimersByTime(20);
					await flush();
					agent.answerChildPrompt(
						agent.heldChildPrompts[0] as number,
						"inserted",
					);

					expect(await steered).toBe(true);

					await adapter.dispose();
				} finally {
					jest.useRealTimers();
				}
			});

			it("a steer that overlaps another is credited only by its own answer", async () => {
				const agent = new FakeAcpAgent();
				agent.holdChildPrompts = true;
				const { adapter } = startAdapter(agent);
				await flush();

				agent.notify("sess-1", start("child-1"));
				await flush();

				const first = adapter.steerSubagent("subagent:child-1", [
					{ type: "text", text: "one" },
				]);
				const second = adapter.steerSubagent("subagent:child-1", [
					{ type: "text", text: "two" },
				]);
				await flush();
				const [firstId, secondId] = agent.heldChildPrompts;
				agent.notify("child-1", {
					sessionUpdate: "user_message",
					messageId: `steer-${firstId}`,
					content: [{ type: "text", text: "one" }],
				});
				agent.answerChildPrompt(firstId as number, "inserted");
				agent.answerChildPrompt(secondId as number, "rejected");

				expect(await first).toBe(true);
				expect(await second).toBe(false);

				await adapter.dispose();
			});

			it("a stopped or closed subagent cannot be steered, a failed one can", async () => {
				const agent = new FakeAcpAgent();
				const { adapter, events } = startAdapter(agent);
				await flush();

				for (const id of ["child-1", "child-2", "child-3"])
					agent.notify("sess-1", start(id));
				agent.notify("sess-1", update("child-1", "stopped"));
				agent.notify("sess-1", update("child-2", "failed"));
				agent.notify("sess-1", update("child-3", "idle", { closed: true }));
				await flush(40);

				expect(subagentItem(events, "subagent:child-1")).toMatchObject({
					status: "canceled",
					subagentStatus: "stopped",
				});
				expect(subagentItem(events, "subagent:child-2")).toMatchObject({
					status: "failed",
					subagentStatus: "failed",
				});
				expect(subagentItem(events, "subagent:child-3")).toMatchObject({
					status: "completed",
					subagentStatus: "idle",
				});
				expect(subagentItem(events, "subagent:child-2")).toMatchObject({
					canSteer: true,
					canStop: false,
				});
				for (const id of ["child-1", "child-3"])
					expect(subagentItem(events, `subagent:${id}`)).toMatchObject({
						canSteer: false,
						canStop: false,
						canBackground: false,
					});
				for (const id of ["child-1", "child-3"]) {
					expect(subagentTask(events, `subagent:${id}`)).toBeUndefined();
					expect(
						await adapter.steerSubagent(`subagent:${id}`, [
							{ type: "text", text: "more" },
						]),
					).toBe(false);
				}

				await adapter.dispose();
			});

			it("a parent message is labelled", async () => {
				const agent = new FakeAcpAgent();
				const { adapter, events } = startAdapter(agent);
				await flush();

				agent.notify("sess-1", start("child-1"));
				agent.notify("child-1", {
					sessionUpdate: "session_message",
					messageId: "subagent-message-1",
					senderSessionId: "sess-1",
					recipientSessionId: "child-1",
					content: [{ type: "text", text: "look at b too" }],
				});
				agent.notify("child-1", {
					sessionUpdate: "user_message",
					messageId: "user-1",
					content: [{ type: "text", text: "from the user" }],
				});
				agent.notify("child-1", {
					sessionUpdate: "session_message",
					messageId: "subagent-report-1",
					senderSessionId: "child-1",
					recipientSessionId: "sess-1",
					content: [{ type: "text", text: "the report" }],
				});
				await flush();

				expect(
					subagentItem(events, "sub:child-1:user_message:subagent-message-1"),
				).toMatchObject({
					kind: "user_message",
					from: "parent",
					parentItemId: "subagent:child-1",
					content: [{ type: "text", text: "look at b too" }],
				});
				const own = subagentItem(events, "sub:child-1:user_message:user-1");
				expect(own).toMatchObject({ kind: "user_message" });
				expect(own && "from" in own).toBe(false);
				expect(
					itemsOf(events).some(
						(item) => item.id === "sub:child-1:user_message:subagent-report-1",
					),
				).toBe(false);

				await adapter.dispose();
			});

			it("backgroundSubagent sends the extension request", async () => {
				const agent = new FakeAcpAgent();
				const { adapter, events } = startAdapter(agent);
				await flush();

				agent.notify("sess-1", start("child-1", true));
				agent.notify("sess-1", start("child-2"));
				await flush();

				expect(subagentTask(events, "subagent:child-1")?.canBackground).toBe(
					true,
				);
				expect(subagentTask(events, "subagent:child-2")?.canBackground).toBe(
					false,
				);
				expect(await adapter.backgroundSubagent("subagent:child-2")).toBe(
					false,
				);
				expect(await adapter.backgroundSubagent("subagent:child-1")).toBe(true);
				expect(
					agent.sent
						.filter(
							(frame) => frame.method === "_sh.superset/subagent/background",
						)
						.map((frame) => frame.params),
				).toEqual([{ sessionId: "child-1" }]);

				agent.refuseBackground = true;
				expect(await adapter.backgroundSubagent("subagent:child-1")).toBe(
					false,
				);

				agent.notify("sess-1", update("child-1", "running"));
				await flush();
				expect(subagentTask(events, "subagent:child-1")?.canBackground).toBe(
					false,
				);

				await adapter.dispose();
			});

			it("a steer that landed is not reported as finished", async () => {
				const agent = new FakeAcpAgent();
				agent.updatesBeforeSteerError = [update("child-1", "stopped")];
				const { adapter, events } = startAdapter(agent);
				await flush();

				agent.notify("sess-1", start("child-1"));
				await flush();

				expect(
					await adapter.steerSubagent("subagent:child-1", [
						{ type: "text", text: "wrap up" },
					]),
				).toBe(true);
				await flush();
				expect(subagentItem(events, "subagent:child-1")?.subagentStatus).toBe(
					"stopped",
				);

				await adapter.dispose();
			});
		});
	});

	it("patches the streamed message a whole agent_message names", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			messageId: "m1",
			content: { type: "text", text: "Partial" },
		});
		agent.notify("sess-1", {
			sessionUpdate: "agent_message",
			messageId: "m1",
			content: [{ type: "text", text: "Final answer" }],
		});
		await flush();

		const messages = itemsOf(events).filter((i) => i.kind === "agent_message");
		// The whole message replaces what streamed rather than landing beside it.
		expect(new Set(messages.map((i) => i.id)).size).toBe(1);
		expect(textOf(messages[messages.length - 1])).toBe("Final answer");

		// A new message id starts a new item.
		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			messageId: "m2",
			content: { type: "text", text: "Next" },
		});
		await flush();
		const ids = new Set(
			itemsOf(events)
				.filter((i) => i.kind === "agent_message")
				.map((i) => i.id),
		);
		expect(ids.size).toBe(2);

		await adapter.dispose();
	});

	it("ignores a whole user_message echoed live", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "user_message",
			messageId: "u1",
			content: [{ type: "text", text: "hi" }],
		});
		await flush();

		expect(itemsOf(events).filter((i) => i.kind === "user_message")).toEqual(
			[],
		);

		await adapter.dispose();
	});

	it("records whole messages replayed by session/load", async () => {
		const agent = new FakeAcpAgent();
		agent.wholeMessageReplay = true;
		const { adapter, events } = startAdapter(agent, "sess-1");
		await flush(40);

		const items = itemsOf(events);
		const userMessage = items.find((i) => i.kind === "user_message");
		expect(
			userMessage && "content" in userMessage ? userMessage.content : [],
		).toEqual([{ type: "text", text: "fix the flaky test" }]);
		const agentMessages = items.filter((i) => i.kind === "agent_message");
		expect(textOf(agentMessages[agentMessages.length - 1])).toBe("On it.");

		await adapter.dispose();
	});

	it("starts a prompt sent right after a replay after the replayed turns", async () => {
		const agent = new FakeAcpAgent();
		agent.wholeMessageReplay = true;
		const { adapter, events } = startAdapter(agent, "sess-1");
		await flush(40);
		const replayed = new Set(
			events.flatMap((e) => (e.kind === "turn" ? [e.turn.id] : [])),
		);

		adapter.prompt([{ type: "text", text: "continue" }]);
		await flush(40);

		const starts = (live: boolean) =>
			events.flatMap((e) =>
				e.kind === "turn" && replayed.has(e.turn.id) !== live
					? [e.turn.startedAtMs]
					: [],
			);
		expect(starts(true).length).toBeGreaterThan(0);
		expect(Math.min(...starts(true))).toBeGreaterThan(
			Math.max(...starts(false)),
		);

		await adapter.dispose();
	});

	it("maps a plan_update's entries", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "plan_update",
			plan: {
				type: "items",
				planId: "p1",
				entries: [
					{ content: "Read the code", priority: "high", status: "completed" },
					{ content: "Fix it", priority: "high", status: "in_progress" },
				],
			},
		});
		await flush();

		const plan = itemsOf(events).find((i) => i.kind === "plan");
		expect(plan && "entries" in plan ? plan.entries : []).toEqual([
			{ text: "Read the code", status: "completed" },
			{ text: "Fix it", status: "in_progress" },
		]);

		await adapter.dispose();
	});

	it("advertises the client info v2 requires in initialize", async () => {
		const agent = new FakeAcpAgent();
		const { adapter } = startAdapter(agent);
		await flush();

		const initialize = agent.sent.find((f) => f.method === "initialize");
		const params = initialize?.params as {
			protocolVersion?: number;
			info?: { name?: string; version?: string };
			capabilities?: unknown;
			clientCapabilities?: unknown;
		};
		expect(params.protocolVersion).toBe(2);
		expect(params.info?.name).toBe("superset");
		expect(params.info?.version).toBeString();
		// v2 renamed the field; v1 agents still read the old name.
		expect(params.capabilities).toEqual({
			elicitation: { form: {}, url: {} },
			_meta: AIR_CLIENT_META,
		});
		expect(params.clientCapabilities).toBeDefined();

		await adapter.dispose();
	});

	// A v1 agent must not be handed v2 methods.
	it("still sets the mode with session/set_mode on v1", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		const { adapter } = startAdapter(agent);
		await flush();

		adapter.setMode("plan");
		await flush();

		const sent = agent.sent.find((f) => f.method === "session/set_mode");
		expect(sent?.params).toEqual({ sessionId: "sess-1", modeId: "plan" });
		expect(agent.sent.map((f) => f.method)).not.toContain(
			"session/set_config_option",
		);

		await adapter.dispose();
	});
});

describe("AcpAdapter plan mode from Full access", () => {
	function startInFullAccess() {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionModes = {
			currentModeId: "default",
			availableModes: [
				{ id: "default", name: "Ask for approval" },
				{ id: "bypassPermissions", name: "Full access" },
				{ id: "plan", name: "Plan" },
			],
		};
		agent.echoModes = true;
		const started = startAdapter(
			agent,
			undefined,
			{},
			{
				defaultModeId: "bypassPermissions",
				replanFromModeId: "bypassPermissions",
			},
		);
		return { agent, ...started };
	}

	function modesSentAfter(agent: FakeAcpAgent, from: number): unknown[] {
		return agent.sent
			.slice(from)
			.filter((f) => f.method === "session/set_mode")
			.map((f) => (f.params as { modeId: string }).modeId);
	}

	it("enters plan picked from Full access through Ask", async () => {
		const { agent, adapter, events } = startInFullAccess();
		await flush(32);
		const sentBefore = agent.sent.length;
		const shownBefore = sessionsOf(events).length;

		expect(await adapter.setMode("plan")).toBe(true);
		await flush();

		expect(modesSentAfter(agent, sentBefore)).toEqual(["default", "plan"]);
		const shown = sessionsOf(events)
			.slice(shownBefore)
			.flatMap((session) => (session.modeId ? [session.modeId] : []));
		expect(shown).not.toContain("default");
		expect(shown.at(-1)).toBe("plan");

		await adapter.dispose();
	});

	it("enters plan the agent entered from Full access again through Ask", async () => {
		const { agent, adapter, events } = startInFullAccess();
		await flush();
		const sentBefore = agent.sent.length;

		agent.notify("sess-1", {
			sessionUpdate: "current_mode_update",
			currentModeId: "plan",
		});
		await flush(16);

		expect(modesSentAfter(agent, sentBefore)).toEqual(["default", "plan"]);
		expect(sessionsOf(events).pop()?.modeId).toBe("plan");

		await adapter.dispose();
	});

	it("goes back to Full access when a plan is approved with clear context", async () => {
		const { agent, adapter, events } = startInFullAccess();
		await flush();
		agent.holdPrompts = true;
		adapter.prompt([{ type: "text", text: "plan it" }]);
		await flush();
		await adapter.setMode("plan");
		await flush();
		agent.requestPermissionWith(
			{
				toolCall: { toolCallId: "tc-exit", title: "Ready to code?" },
				options: [
					{
						optionId: "exit-plan-default",
						name: "Yes, manually approve edits",
						kind: "allow_once",
					},
					{
						optionId: "exit-plan-clear-auto",
						name: "Yes, clear context (12% used) and use auto mode",
						kind: "allow_always",
					},
					{
						optionId: "exit-plan-auto",
						name: "Yes, and use auto mode",
						kind: "allow_always",
					},
					{
						optionId: "exit-plan-bypass",
						name: "Yes, and bypass permissions",
						kind: "allow_always",
					},
					{ optionId: "plan", name: "No, keep planning", kind: "reject_once" },
				],
			},
			9501,
		);
		await flush();
		const approval = itemsOf(events).find(
			(item) => item.kind === "approval_request",
		);
		expect(approval).toMatchObject({
			options: [
				{ label: "Yes, manually approve edits" },
				{
					optionId: "exit-plan-clear-auto",
					label: "Yes, clear context (12% used) and bypass permissions",
				},
				{ label: "Yes, and bypass permissions" },
				{ label: "Yes, and use auto mode" },
				{ label: "No, keep planning" },
			],
		});

		adapter.respondToApproval(approval?.id ?? "", {
			type: "option",
			optionId: "exit-plan-clear-auto",
		});
		await flush();
		expect(agent.sent.find((f) => f.id === 9501)?.result).toEqual({
			outcome: { outcome: "selected", optionId: "exit-plan-clear-auto" },
		});
		const sentBefore = agent.sent.length;
		agent.notify("sess-1", {
			sessionUpdate: "current_mode_update",
			currentModeId: "auto",
		});
		agent.notify("sess-1", {
			sessionUpdate: "config_option_update",
			configOptions: [
				{
					configId: "mode",
					name: "Mode",
					type: "select",
					category: "mode",
					currentValue: "auto",
					options: [
						{ value: "auto", name: "Auto" },
						{ value: "bypassPermissions", name: "Full access" },
					],
				},
			],
		});
		await flush();

		expect(modesSentAfter(agent, sentBefore)).toEqual(["bypassPermissions"]);
		expect(sessionsOf(events).pop()?.modeId).toBe("bypassPermissions");

		await adapter.dispose();
	});

	it("returns to Full access when the agent refuses plan after Ask", async () => {
		const { agent, adapter, events } = startInFullAccess();
		await flush();
		agent.rejectModes.add("plan");
		const sentBefore = agent.sent.length;

		expect(await adapter.setMode("plan")).toBe(false);
		await flush();

		expect(modesSentAfter(agent, sentBefore)).toEqual([
			"default",
			"plan",
			"bypassPermissions",
		]);
		expect(sessionsOf(events).pop()?.modeId).toBe("bypassPermissions");

		await adapter.dispose();
	});
});

describe("AcpAdapter without the agent's default alias", () => {
	const aliasOptions = (model: string, effort: string) => [
		{
			configId: "model",
			name: "Model",
			type: "select",
			category: "model",
			currentValue: model,
			options: [
				{ value: "default", name: "Default (recommended)" },
				{ value: "sonnet", name: "Sonnet" },
				{ value: "opus", name: "Opus" },
			],
		},
		{
			configId: "effort",
			name: "Effort",
			type: "select",
			category: "thought_level",
			currentValue: effort,
			options: [
				{ value: "default", name: "Default" },
				{ value: "low", name: "Low" },
				{ value: "high", name: "High" },
			],
		},
	];
	const lastOptions = (events: AdapterEvent[]) =>
		sessionsOf(events)
			.flatMap((session) => session.configOptions ?? [])
			.slice(-2);
	const configured = (agent: FakeAcpAgent) =>
		agent.sent
			.filter((frame) => frame.method === "session/set_config_option")
			.map((frame) => (frame.params as { value: string }).value);

	it("never lists the alias", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = aliasOptions("sonnet", "low");
		const { adapter, events } = startAdapter(agent);
		await flush();
		expect(
			lastOptions(events).map((option) =>
				option.options.map((entry) => entry.id),
			),
		).toEqual([
			["sonnet", "opus"],
			["low", "high"],
		]);
		await adapter.dispose();
	});

	it("starts a new chat on the curated model", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = aliasOptions("sonnet", "low");
		const { adapter } = startAdapter(
			agent,
			undefined,
			{},
			{
				defaultModelId: "opus",
			},
		);
		await flush(20);
		expect(configured(agent)).toEqual(["opus"]);
		await adapter.dispose();
	});

	it("reports the listed model the agent mapped a named one onto", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = aliasOptions("opus", "low");
		agent.selectionReply = { configOptions: aliasOptions("opus", "low") };
		const { adapter } = startAdapter(agent, undefined, {
			modelId: "claude-opus-5-5",
		});
		await flush(20);
		expect(configured(agent)).toEqual(["claude-opus-5-5"]);
		expect(await adapter.startSelections()).toEqual({ modelId: "opus" });
		await adapter.dispose();
	});

	it("applies the curated model and effort only when the agent lists them", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = aliasOptions("sonnet", "low");
		const { adapter } = startAdapter(
			agent,
			undefined,
			{},
			{ defaultModelId: "gpt-6-sol", defaultEffortId: "high" },
		);
		await flush(20);
		expect(configured(agent)).toEqual(["high"]);
		await adapter.dispose();
	});

	it("leaves a resumed chat on what the agent restored", async () => {
		const agent = new FakeAcpAgent();
		agent.loadConfigOptions = aliasOptions("default", "default");
		const { adapter } = startAdapter(
			agent,
			"harness-1",
			{},
			{ defaultModelId: "opus", defaultEffortId: "high" },
		);
		await flush(30);
		expect(configured(agent)).toEqual([]);
		await adapter.dispose();
	});
});

describe("AcpAdapter config options", () => {
	const MODEL_OPTION = {
		id: "model",
		name: "Model",
		type: "select",
		category: "model",
		currentValue: "opus",
		options: [
			{ value: "opus", name: "Opus", description: "For complex work" },
			{ value: "sonnet", name: "Sonnet" },
		],
	};
	const EFFORT_OPTION = {
		id: "effort",
		name: "Effort",
		type: "select",
		category: "thought_level",
		currentValue: "high",
		options: [
			{ value: "low", name: "Low" },
			{ value: "high", name: "High" },
		],
	};

	it("reads the options session/new returns, keyed by v1's id", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionConfigOptions = [MODEL_OPTION, EFFORT_OPTION];
		const { adapter, events } = startAdapter(agent);
		await flush();

		expect(sessionsOf(events).pop()?.configOptions).toEqual([
			{
				id: "model",
				label: "Model",
				category: "model",
				currentValue: "opus",
				options: [
					{ id: "opus", label: "Opus", description: "For complex work" },
					{ id: "sonnet", label: "Sonnet" },
				],
			},
			{
				id: "effort",
				label: "Effort",
				category: "thought_level",
				currentValue: "high",
				options: [
					{ id: "low", label: "Low" },
					{ id: "high", label: "High" },
				],
			},
		]);

		await adapter.dispose();
	});

	it("names an effort as we do when the agent labels it differently", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionConfigOptions = [
			{ ...EFFORT_OPTION, options: [{ value: "xhigh", name: "Xhigh" }] },
		];
		const { adapter, events } = startAdapter(agent);
		await flush();

		expect(sessionsOf(events).pop()?.configOptions?.[0]?.options).toEqual([
			{ id: "xhigh", label: "xHigh" },
		]);

		await adapter.dispose();
	});

	it("sets an option and shows the new value before the agent answers", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionConfigOptions = [MODEL_OPTION];
		const { adapter, events } = startAdapter(agent);
		await flush();

		adapter.setConfigOption("model", "sonnet");
		await flush();

		expect(sessionsOf(events).pop()?.configOptions?.[0]?.currentValue).toBe(
			"sonnet",
		);
		const sent = agent.sent.find(
			(f) => f.method === "session/set_config_option",
		);
		expect(sent?.params).toEqual({
			sessionId: "sess-1",
			configId: "model",
			value: "sonnet",
		});

		await adapter.dispose();
	});

	it("applies the model it was started with", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionConfigOptions = [MODEL_OPTION];
		const { adapter } = startAdapter(agent, undefined, { modelId: "sonnet" });
		await flush();

		const sent = agent.sent.find(
			(f) => f.method === "session/set_config_option",
		);
		expect(sent?.params).toEqual({
			sessionId: "sess-1",
			configId: "model",
			value: "sonnet",
		});

		await adapter.dispose();
	});

	it("withholds a prompt when the agent reports a different listed start model", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = [MODEL_OPTION];
		agent.selectionReply = { configOptions: [MODEL_OPTION] };
		const { adapter, events } = startAdapter(agent, undefined, {
			modelId: "sonnet",
		});
		await flush();
		await adapter.startSelections();
		adapter.prompt([{ type: "text", text: "hello" }]);
		await flush();
		expect(agent.sent.some((frame) => frame.method === "session/prompt")).toBe(
			false,
		);
		expect(
			events.some(
				(event) =>
					event.kind === "turn" &&
					event.turn.error?.kind === "model_unavailable",
			),
		).toBe(true);
		await adapter.dispose();
	});

	it("sends a named start model the agent does not list unchanged", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionConfigOptions = [MODEL_OPTION];
		const { adapter, events } = startAdapter(agent, undefined, {
			modelId: "claude-opus-5-5",
		});
		await flush();

		expect(
			agent.sent.find((f) => f.method === "session/set_config_option")?.params,
		).toEqual({
			sessionId: "sess-1",
			configId: "model",
			value: "claude-opus-5-5",
		});
		expect(
			sessionsOf(events)
				.flatMap((session) => session.configOptions ?? [])
				.some((option) => option.currentValue === "claude-opus-5-5"),
		).toBe(false);

		await adapter.dispose();
	});

	it("applies the start effort only once the agent has taken the start model", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionConfigOptions = [MODEL_OPTION, EFFORT_OPTION];
		agent.holdSelections = true;
		const { adapter } = startAdapter(agent, undefined, {
			modelId: "sonnet",
			effortId: "low",
		});
		const configured = () =>
			agent.sent
				.filter((f) => f.method === "session/set_config_option")
				.map((f) => f.params);
		await flush();
		expect(configured()).toEqual([
			{ sessionId: "sess-1", configId: "model", value: "sonnet" },
		]);

		agent.holdSelections = false;
		agent.releaseSelections();
		await flush();
		expect(configured()).toEqual([
			{ sessionId: "sess-1", configId: "model", value: "sonnet" },
			{ sessionId: "sess-1", configId: "effort", value: "low" },
		]);

		await adapter.dispose();
	});

	it("does not show the agent persona option a repository's custom agents add", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionConfigOptions = [
			MODEL_OPTION,
			{
				id: "agent",
				name: "Agent",
				type: "select",
				currentValue: "default",
				options: [
					{ value: "default", name: "Default" },
					{ value: "reviewer", name: "reviewer" },
				],
			},
		];
		const { adapter, events } = startAdapter(agent);
		await flush();

		expect(
			(sessionsOf(events).pop()?.configOptions ?? []).map(
				(option) => option.id,
			),
		).toEqual(["model"]);

		await adapter.dispose();
	});

	it("shows the agent's boolean fast option as a toggle and sets it with a boolean", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionConfigOptions = [
			MODEL_OPTION,
			{ id: "fast", name: "Fast mode", type: "boolean", currentValue: false },
			{
				id: "ultracode",
				name: "Ultracode",
				type: "boolean",
				currentValue: false,
			},
		];
		const { adapter, events } = startAdapter(agent);
		await flush();
		const options = sessionsOf(events).pop()?.configOptions ?? [];
		expect(options.map((option) => option.id)).toEqual(["model", "fast"]);
		expect(options[1]).toMatchObject({
			currentValue: "off",
			options: [
				{ id: "on", label: "On" },
				{ id: "off", label: "Off" },
			],
		});

		expect(await adapter.setConfigOption("fast", "on")).toBe(true);
		expect(
			agent.sent
				.filter((f) => f.method === "session/set_config_option")
				.map((f) => f.params),
		).toEqual([
			{ sessionId: "sess-1", configId: "fast", type: "boolean", value: true },
		]);

		await adapter.dispose();
	});

	it("sets a boolean fast option with a boolean on ACP v2", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = [
			{ id: "fast", name: "Fast mode", type: "boolean", currentValue: false },
		];
		const { adapter } = startAdapter(agent);
		await flush();

		expect(await adapter.setConfigOption("fast", "off")).toBe(true);
		expect(
			agent.sent
				.filter((f) => f.method === "session/set_config_option")
				.map((f) => f.params),
		).toEqual([
			{ sessionId: "sess-1", configId: "fast", type: "boolean", value: false },
		]);

		await adapter.dispose();
	});

	const SPEED_TOGGLES = ["Fast mode", "Ultrafast mode"].map((name) => ({
		id: name.toLowerCase().replace(" ", "-"),
		name,
		type: "boolean",
		category: "speed",
		currentValue: false,
	}));
	const optionValues = (events: AdapterEvent[]) =>
		Object.fromEntries(
			(
				sessionsOf(events)
					.filter((session) => session.configOptions)
					.pop()?.configOptions ?? []
			).map((option) => [option.id, option.currentValue]),
		);
	const settingsSent = (agent: FakeAcpAgent) =>
		agent.sent
			.filter((f) => f.method === "session/set_config_option")
			.map((f) => f.params);

	it("lists an agent's speed toggles as one option and sets the toggle of the picked tier", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = [MODEL_OPTION, ...SPEED_TOGGLES];
		const { adapter, events } = startAdapter(agent);
		await flush();
		const options = sessionsOf(events).pop()?.configOptions ?? [];
		expect(options.map((option) => option.id)).toEqual(["model", "speed"]);
		expect(options[1]).toMatchObject({
			currentValue: "off",
			options: [
				{ id: "off", label: "Off" },
				{ id: "on", label: "Fast mode" },
				{ id: "ultrafast", label: "Ultrafast mode" },
			],
		});

		for (const tier of ["ultrafast", "on", "off"])
			expect(await adapter.setConfigOption("speed", tier)).toBe(true);
		expect(settingsSent(agent)).toMatchObject([
			{ configId: "ultrafast-mode", type: "boolean", value: true },
			{ configId: "fast-mode", type: "boolean", value: true },
			{ configId: "fast-mode", type: "boolean", value: false },
		]);
		await flush();
		expect(optionValues(events)).toEqual({ model: "opus", speed: "off" });

		await adapter.dispose();
	});

	it("starts a chat on the saved speed tier", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = SPEED_TOGGLES;
		const { adapter } = startAdapter(agent, undefined, { fast: "ultrafast" });

		expect(await adapter.startSelections()).toEqual({ fast: "ultrafast" });
		expect(settingsSent(agent)).toMatchObject([
			{ configId: "ultrafast-mode", value: true },
		]);

		await adapter.dispose();
	});

	it.each([
		"does not offer",
		"declines",
	])("starts at standard speed when the agent %s the saved tier", async (result) => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions =
			result === "declines" ? SPEED_TOGGLES : SPEED_TOGGLES.slice(0, 1);
		agent.selectionReply = { configOptions: agent.newSessionConfigOptions };
		const { adapter, events } = startAdapter(agent, undefined, {
			fast: "ultrafast",
		});

		expect(await adapter.startSelections()).toEqual({});
		await flush();
		expect(optionValues(events)).toEqual({ speed: "off" });

		await adapter.dispose();
	});

	it("keeps a speed the user picks while the chat is starting", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = [MODEL_OPTION, ...SPEED_TOGGLES];
		agent.holdSelections = true;
		const { adapter } = startAdapter(agent, undefined, {
			modelId: "sonnet",
			fast: "ultrafast",
		});
		await flush();

		const picked = adapter.setConfigOption("speed", "on");
		agent.holdSelections = false;
		agent.releaseSelections();

		expect(await picked).toBe(true);
		expect(await adapter.startSelections()).toEqual({ modelId: "sonnet" });
		expect(settingsSent(agent)).toMatchObject([
			{ configId: "model" },
			{ configId: "fast-mode", value: true },
		]);

		await adapter.dispose();
	});

	it("a refused change undoes only its own option", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = [EFFORT_OPTION, ...SPEED_TOGGLES];
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.holdSelections = true;
		const effort = adapter.setConfigOption("effort", "low");
		await flush();
		agent.holdSelections = false;
		expect(await adapter.setConfigOption("speed", "on")).toBe(true);
		agent.rejectFirstSelection();

		expect(await effort).toBe(false);
		await flush();
		expect(optionValues(events)).toEqual({ effort: "high", speed: "on" });

		await adapter.dispose();
	});

	it("refused picks leave an option at the value the agent last listed", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = SPEED_TOGGLES;
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.holdSelections = true;
		const ultrafast = adapter.setConfigOption("speed", "ultrafast");
		const off = adapter.setConfigOption("speed", "off");
		await flush();
		agent.rejectFirstSelection();
		agent.rejectFirstSelection();

		expect(await ultrafast).toBe(false);
		expect(await off).toBe(false);
		await flush();
		expect(optionValues(events)).toEqual({ speed: "off" });

		await adapter.dispose();
	});

	it("asks the agent for an explicit off at standard speed", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionConfigOptions = SPEED_TOGGLES;
		const { adapter } = startAdapter(agent);
		await flush();

		expect(await adapter.setConfigOption("speed", "off")).toBe(true);
		expect(settingsSent(agent)).toMatchObject([
			{ configId: "fast-mode", type: "boolean", value: false },
		]);

		await adapter.dispose();
	});

	it("turns fast mode on once the agent has taken the start model", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionConfigOptions = [
			MODEL_OPTION,
			{
				id: "fast",
				name: "Fast mode",
				type: "select",
				currentValue: "off",
				options: [
					{ value: "off", name: "Off" },
					{ value: "on", name: "On" },
				],
			},
		];
		agent.holdSelections = true;
		const { adapter } = startAdapter(agent, undefined, {
			modelId: "sonnet",
			fast: "on",
		});
		const configured = () =>
			agent.sent
				.filter((f) => f.method === "session/set_config_option")
				.map((f) => f.params);
		await flush();
		expect(configured()).toEqual([
			{ sessionId: "sess-1", configId: "model", value: "sonnet" },
		]);

		agent.holdSelections = false;
		agent.releaseSelections();
		await flush(20);
		expect(configured()).toEqual([
			{ sessionId: "sess-1", configId: "model", value: "sonnet" },
			{ sessionId: "sess-1", configId: "fast", value: "on" },
		]);
		expect(await adapter.startSelections()).toEqual({
			modelId: "sonnet",
			fast: "on",
		});

		await adapter.dispose();
	});

	it("skips the start effort when the agent refuses the start model, and reports what it took", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionConfigOptions = [MODEL_OPTION, EFFORT_OPTION];
		agent.rejectSelections = true;
		const { adapter } = startAdapter(agent, undefined, {
			modelId: "sonnet",
			effortId: "low",
		});
		await flush(20);

		expect(
			agent.sent
				.filter((f) => f.method === "session/set_config_option")
				.map((f) => (f.params as { configId: string }).configId),
		).toEqual(["model"]);
		expect(await adapter.startSelections()).toEqual({});

		await adapter.dispose();
	});

	it("sets our default effort when the agent refuses the start model", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionConfigOptions = [
			MODEL_OPTION,
			{ ...EFFORT_OPTION, currentValue: "low" },
		];
		agent.rejectSelections = true;
		const { adapter } = startAdapter(
			agent,
			undefined,
			{ modelId: "not-a-model", effortId: "low" },
			{ defaultEffortId: "high" },
		);
		await flush(20);

		expect(
			agent.sent
				.filter((f) => f.method === "session/set_config_option")
				.map((f) => (f.params as { value: string }).value),
		).toEqual(["not-a-model", "high"]);

		await adapter.dispose();
	});

	it("applies start selections from options the agent lists after session/new", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		const { adapter } = startAdapter(
			agent,
			undefined,
			{ modelId: "sonnet" },
			{ startOptionsGraceMs: 50 },
		);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "config_option_update",
			configOptions: [MODEL_OPTION],
		});
		await flush();

		expect(
			agent.sent.find((f) => f.method === "session/set_config_option")?.params,
		).toEqual({ sessionId: "sess-1", configId: "model", value: "sonnet" });
		expect(await adapter.startSelections()).toEqual({ modelId: "sonnet" });

		await adapter.dispose();
	});

	it("warns when the agent lists no options in time to take the start effort", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		const { adapter } = startAdapter(
			agent,
			undefined,
			{ effortId: "high" },
			{ startOptionsGraceMs: 1 },
		);

		expect(await adapter.startSelections()).toEqual({});
		expect(warn).toHaveBeenCalledWith(
			'[acp] the agent did not take reasoning effort "high"; it runs at its default',
		);

		warn.mockRestore();
		await adapter.dispose();
	});

	const PLAN_OPTIONS = [
		{
			optionId: "exit-plan-clear-auto",
			name: "Yes, clear context (12% used) and use auto mode",
			kind: "allow_always",
		},
		{
			optionId: "exit-plan-auto",
			name: "Yes, and use auto mode",
			kind: "allow_always",
		},
		{
			optionId: "exit-plan-default",
			name: "Yes, manually approve edits",
			kind: "allow_once",
		},
		{ optionId: "plan", name: "No, keep planning", kind: "reject_once" },
	];

	const PLAN_MODEL_OPTION = {
		...MODEL_OPTION,
		options: [
			{ value: "default", name: "Default (recommended)" },
			...MODEL_OPTION.options,
		],
	};

	const approvePlan = async (
		decision: Decision,
		picked: ChatSelections = { modelId: "sonnet", effortId: "low" },
	) => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.newSessionConfigOptions = [PLAN_MODEL_OPTION, EFFORT_OPTION];
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent, undefined, picked);
		await flush();
		adapter.prompt([{ type: "text", text: "plan it" }]);
		await flush();
		agent.requestPermissionWith(
			{
				toolCall: { toolCallId: "tc-plan", title: "Ready to code?" },
				options: PLAN_OPTIONS,
			},
			9401,
		);
		await flush();
		const approval = itemsOf(events).find(
			(item) => item.kind === "approval_request",
		);
		const before = agent.sent.length;
		adapter.respondToApproval(approval?.id ?? "", decision);
		const report = async (model: string, effort: string) => {
			agent.notify("sess-1", {
				sessionUpdate: "config_option_update",
				configOptions: [
					{ ...PLAN_MODEL_OPTION, currentValue: model },
					{ ...EFFORT_OPTION, currentValue: effort },
				],
			});
			await flush();
		};
		const configured = () =>
			agent.sent
				.slice(before)
				.filter((f) => f.method === "session/set_config_option")
				.map((f) => f.params);
		return { adapter, agent, configured, report };
	};

	it.each([
		["Default", "default"],
		["the settings model", "opus"],
	])("puts the model and effort back when the cleared context reports %s", async (_, reported) => {
		const { adapter, configured, report } = await approvePlan({
			type: "option",
			optionId: "exit-plan-clear-auto",
		});
		await report(reported, "high");
		expect(configured()).toEqual([
			{ sessionId: "sess-1", configId: "model", value: "sonnet" },
			{ sessionId: "sess-1", configId: "effort", value: "low" },
		]);
		await adapter.dispose();
	});

	it("treats a plain accept of a plan as the option that keeps asking", async () => {
		const { adapter, agent, configured, report } = await approvePlan({
			type: "accept",
		});
		await report("default", "high");
		expect(agent.responseTo(9401)?.result).toEqual({
			outcome: { outcome: "selected", optionId: "exit-plan-default" },
		});
		expect(configured()).toEqual([]);
		await adapter.dispose();
	});

	it("leaves the model alone when a plan approval keeps the context", async () => {
		const { adapter, configured, report } = await approvePlan({
			type: "option",
			optionId: "exit-plan-auto",
		});
		await report("default", "high");
		expect(configured()).toEqual([]);
		await adapter.dispose();
	});

	it("puts back the model the user picks while the context resets", async () => {
		const { adapter, configured, report } = await approvePlan({
			type: "option",
			optionId: "exit-plan-clear-auto",
		});
		adapter.setConfigOption("model", "opus");
		await flush();
		await report("default", "low");
		expect(configured()).toEqual([
			{ sessionId: "sess-1", configId: "model", value: "opus" },
			{ sessionId: "sess-1", configId: "model", value: "opus" },
		]);
		await adapter.dispose();
	});

	it("does not put back a model the agent refused during the reset", async () => {
		const { adapter, agent, configured, report } = await approvePlan({
			type: "option",
			optionId: "exit-plan-clear-auto",
		});
		agent.rejectSelections = true;
		expect(await adapter.setConfigOption("model", "opus")).toBe(false);
		agent.rejectSelections = false;
		await report("default", "high");
		expect(configured()).toEqual([
			{ sessionId: "sess-1", configId: "model", value: "opus" },
			{ sessionId: "sess-1", configId: "model", value: "sonnet" },
			{ sessionId: "sess-1", configId: "effort", value: "low" },
		]);
		await adapter.dispose();
	});

	it("keeps an effort the user picks while the model is being put back", async () => {
		const { adapter, agent, configured, report } = await approvePlan({
			type: "option",
			optionId: "exit-plan-clear-auto",
		});
		agent.holdSelections = true;
		await report("default", "high");
		adapter.setConfigOption("effort", "high");
		await flush();
		agent.holdSelections = false;
		agent.releaseSelections();
		await flush(16);
		expect(configured()).toEqual([
			{ sessionId: "sess-1", configId: "model", value: "sonnet" },
			{ sessionId: "sess-1", configId: "effort", value: "high" },
		]);
		await adapter.dispose();
	});

	it.each([
		["a model the reset reports truly", "sonnet"],
	])("does not undo a later model fallback after a reset that kept %s", async (_, modelId) => {
		const { adapter, configured, report } = await approvePlan(
			{ type: "option", optionId: "exit-plan-clear-auto" },
			{ modelId, effortId: "low" },
		);
		await report(modelId, "low");
		await report("opus", "low");
		expect(configured()).toEqual([]);
		await adapter.dispose();
	});

	it.each([
		["finishes", (agent: FakeAcpAgent) => agent.releasePrompts("end_turn")],
		["fails", (agent: FakeAcpAgent) => agent.failHeldPrompts(-32603, "boom")],
	])("does not carry the saved picks past a turn that %s", async (_, end) => {
		const { adapter, agent, configured, report } = await approvePlan({
			type: "option",
			optionId: "exit-plan-clear-auto",
		});
		end(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "next" }]);
		await flush();
		await report("default", "high");
		expect(configured()).toEqual([]);
		await adapter.dispose();
	});
});

describe("AcpAdapter attachments", () => {
	const startWith = (
		agent: FakeAcpAgent,
		resolveAttachment: ResolveAttachment,
	) => {
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
			resolveAttachment,
			now: () => 1,
			mintId: () => "id-1",
		});
		const events: AdapterEvent[] = [];
		void collect(adapter.start({ cwd: "/work" }), events);
		return { adapter, events };
	};

	const promptBlocks = (agent: FakeAcpAgent): unknown[] =>
		((
			agent.sent.find((f) => f.method === "session/prompt")?.params as {
				prompt?: unknown[];
			}
		)?.prompt ?? []) as unknown[];

	it("sends an image as content when the agent reads images", async () => {
		const agent = new FakeAcpAgent();
		const { adapter } = startWith(agent, async () => ({
			path: "/tmp/shot.png",
			mimeType: "image/png",
			data: "YmFzZTY0",
		}));
		await flush();
		adapter.prompt([
			{ type: "text", text: "what is this" },
			{
				type: "attachment",
				attachmentId: "a1",
				name: "shot.png",
				mimeType: "image/png",
			},
		]);
		await flush();
		expect(promptBlocks(agent)).toEqual([
			{ type: "text", text: "what is this" },
			{ type: "image", mimeType: "image/png", data: "YmFzZTY0" },
		]);
	});

	it("drops a prompt stopped while its attachment is being prepared", async () => {
		const agent = new FakeAcpAgent();
		agent.promptCapabilities = { embeddedContext: true };
		const { adapter, events } = startWith(agent, async () => {
			adapter.cancelTurn();
			return {
				path: "/tmp/note.txt",
				mimeType: "text/plain",
				data: "",
				text: "private",
			};
		});
		await flush();
		adapter.prompt([
			{
				type: "attachment",
				attachmentId: "a1",
				name: "note.txt",
				mimeType: "text/plain",
			},
		]);
		await flush();
		expect(agent.sent.some((frame) => frame.method === "session/prompt")).toBe(
			false,
		);
		expect(
			events.some(
				(event) => event.kind === "turn" && event.turn.status === "interrupted",
			),
		).toBe(true);
		adapter.prompt([{ type: "text", text: "next" }]);
		await flush();
		expect(promptBlocks(agent)).toEqual([{ type: "text", text: "next" }]);
		await adapter.dispose();
	});

	it("embeds text and audio for agents that accept both", async () => {
		const agent = new FakeAcpAgent();
		agent.promptCapabilities = { embeddedContext: true, audio: true };
		const usedBytes: number[] = [];
		const { adapter } = startWith(
			agent,
			async ({ attachmentId, mimeType }, inline) => {
				usedBytes.push(inline?.usedBytes ?? -1);
				return {
					path: `/tmp/store #1/${attachmentId}`,
					mimeType,
					data: inline?.audio && mimeType === "audio/wav" ? "AQID" : "",
					...(inline?.text && mimeType === "text/plain"
						? { text: "hello" }
						: {}),
				};
			},
		);
		await flush();
		adapter.prompt([
			{
				type: "attachment",
				attachmentId: "a1",
				name: "note #1.txt",
				mimeType: "text/plain",
			},
			{
				type: "attachment",
				attachmentId: "a2",
				name: "clip.wav",
				mimeType: "audio/wav",
			},
		]);
		await flush();
		expect(usedBytes).toEqual([0, 5]);
		expect(promptBlocks(agent)).toEqual([
			{
				type: "text",
				text: expect.stringContaining("note #1.txt: /tmp/store #1/a1"),
			},
			{
				type: "resource",
				resource: {
					uri: "file:///tmp/store%20%231/a1",
					mimeType: "text/plain",
					text: "hello",
				},
			},
			{
				type: "text",
				text: expect.stringContaining("clip.wav: /tmp/store #1/a2"),
			},
			{ type: "audio", mimeType: "audio/wav", data: "AQID" },
		]);
		await adapter.dispose();
	});

	it("keeps the upload name when the file link points to an opaque storage id", async () => {
		const agent = new FakeAcpAgent();
		const { adapter } = startWith(agent, async () => ({
			path: "/tmp/123.txt",
			mimeType: "text/plain",
			data: "",
		}));
		await flush();
		adapter.prompt([
			{
				type: "attachment",
				attachmentId: "123",
				name: "large.txt",
				mimeType: "text/plain",
			},
		]);
		await flush();
		expect(promptBlocks(agent)).toEqual([
			{
				type: "text",
				text: expect.stringContaining("large.txt: /tmp/123.txt"),
			},
			{
				type: "resource_link",
				uri: "file:///tmp/123.txt",
				name: "large.txt",
				mimeType: "text/plain",
			},
		]);
		await adapter.dispose();
	});

	it("links a non-image so the agent can open it itself", async () => {
		const agent = new FakeAcpAgent();
		const { adapter } = startWith(agent, async () => ({
			path: "/tmp/notes.md",
			mimeType: "text/markdown",
			data: "ZG9j",
		}));
		await flush();
		adapter.prompt([
			{
				type: "attachment",
				attachmentId: "a2",
				name: "notes.md",
				mimeType: "text/markdown",
			},
		]);
		await flush();
		expect(promptBlocks(agent)).toEqual([
			{
				type: "resource_link",
				uri: "file:///tmp/notes.md",
				name: "notes.md",
				mimeType: "text/markdown",
			},
		]);
	});

	it("names an attachment it could not read", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startWith(agent, async () => null);
		await flush();
		adapter.prompt([
			{
				type: "attachment",
				attachmentId: "gone",
				name: "missing.png",
				mimeType: "image/png",
			},
		]);
		await flush();
		expect(promptBlocks(agent)).toEqual([]);
		const told = events.some(
			(e) =>
				e.kind === "item" &&
				"text" in e.item &&
				/missing\.png/.test(String(e.item.text)),
		);
		expect(told).toBe(true);
	});

	it("hands the resolver the whole part, so a cloud part resolves by its fileId", async () => {
		const agent = new FakeAcpAgent();
		const asked: unknown[] = [];
		const { adapter } = startWith(agent, async (part) => {
			asked.push(part);
			return null;
		});
		await flush();
		const part = {
			type: "attachment" as const,
			fileId: "8c1f6f8e-3a2b-4c5d-9e0f-112233445566",
			name: "shot.png",
			mimeType: "image/png",
		};
		adapter.prompt([part]);
		await flush();
		expect(asked).toEqual([part]);
	});
});

describe("AcpAdapter images", () => {
	const PNG_HEADER = new Uint8Array(24);
	PNG_HEADER.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	new DataView(PNG_HEADER.buffer).setUint32(16, 640);
	new DataView(PNG_HEADER.buffer).setUint32(20, 480);
	const PNG_BASE64 = Buffer.from(PNG_HEADER).toString("base64");

	const startWithStore = (
		agent: FakeAcpAgent,
		storeImage: AcpAdapterOptions["storeImage"],
		resume?: { harnessSessionId: string },
	) => {
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
			...(storeImage ? { storeImage } : {}),
			now: () => 1,
			mintId: () => "id-1",
		});
		const events: AdapterEvent[] = [];
		void collect(
			adapter.start({ cwd: "/work", ...(resume ? { resume } : {}) }),
			events,
		);
		return { adapter, events };
	};

	const lastToolCall = (events: AdapterEvent[]) => {
		const calls = itemsOf(events).filter((item) => item.kind === "tool_call");
		return calls[calls.length - 1] as
			| Extract<Item, { kind: "tool_call" }>
			| undefined;
	};

	const lastAgentMessage = (events: AdapterEvent[]) => {
		const messages = itemsOf(events).filter(
			(item) => item.kind === "agent_message",
		);
		return messages[messages.length - 1] as
			| Extract<Item, { kind: "agent_message" }>
			| undefined;
	};

	it("keeps an image a subagent sends in its own message", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startWithStore(agent, () => ({
			path: ".superset/attachments/child-shot.png",
		}));
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "subagent_update",
			sessionId: "child-1",
			title: "explore",
			state: { state: "running" },
		});
		await flush();
		agent.notify("child-1", {
			sessionUpdate: "agent_message_chunk",
			messageId: "m1",
			content: { type: "image", mimeType: "image/png", data: PNG_BASE64 },
		});
		await flush();
		const message = itemsOf(events)
			.filter(
				(item) =>
					item.kind === "agent_message" &&
					item.parentItemId === "subagent:child-1",
			)
			.at(-1) as Extract<Item, { kind: "agent_message" }> | undefined;
		expect(message?.attachments).toHaveLength(1);
		await adapter.dispose();
	});

	it("keeps inferred MCP errors visible across attachment-only chunks", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startWithStore(agent, () => ({
			path: ".superset/attachments/lookup.png",
		}));
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "lookup",
			_meta: { is_mcp_tool_call: true },
			rawInput: { server: "tracker", tool: "lookup", arguments: {} },
			rawOutput: { error: { message: "Lookup failed" } },
			status: "failed",
		});
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_content_chunk",
			toolCallId: "lookup",
			content: {
				type: "content",
				content: { type: "image", data: PNG_BASE64, mimeType: "image/png" },
			},
		});
		await flush();
		const call = itemsOf(events)
			.filter((i) => i.kind === "tool_call")
			.at(-1);
		expect(call?.attachments).toHaveLength(1);
		expect(call?.content).toEqual([{ type: "text", text: "Lookup failed" }]);
		await adapter.dispose();
	});

	it("keeps an image block from a tool result as a stored attachment, never its bytes", async () => {
		const agent = new FakeAcpAgent();
		const stored: Array<{ source: AcpImageSource; cwd: string }> = [];
		const { adapter, events } = startWithStore(agent, (source, cwd) => {
			stored.push({ source, cwd });
			return { path: ".superset/attachments/shot-abc123.png" };
		});
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-img",
			title: "Read shot.png",
			kind: "read",
			status: "completed",
			content: [
				{ type: "content", content: { type: "text", text: "Read 1 image" } },
				{
					type: "content",
					content: { type: "image", data: PNG_BASE64, mimeType: "image/png" },
				},
			],
		});
		await flush();

		expect(stored).toHaveLength(1);
		expect(stored[0]?.cwd).toBe("/work");
		expect(stored[0]?.source.kind).toBe("bytes");
		const call = lastToolCall(events);
		expect(call?.content).toEqual([{ type: "text", text: "Read 1 image" }]);
		expect(call?.attachments).toEqual([
			{
				type: "image",
				path: ".superset/attachments/shot-abc123.png",
				mimeType: "image/png",
				width: 640,
				height: 480,
			},
		]);
		expect(JSON.stringify(call)).not.toContain(PNG_BASE64);

		await adapter.dispose();
	});

	it.each([
		"file:///tmp/shots/home.png",
		"file://localhost/tmp/shots/home.png",
		"/tmp/shots/home.png",
	])("keeps linked image %s across later updates", async (uri) => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startWithStore(agent, (source) =>
			source.kind === "file"
				? { path: ".superset/attachments/home-def456.png" }
				: null,
		);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-link",
			title: "Capture home page",
			kind: "other",
			content: [
				{
					type: "content",
					content: {
						type: "resource_link",
						uri,
						name: "home.png",
						mimeType: "image/png",
					},
				},
			],
		});
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-link",
			status: "completed",
		});
		await flush();

		const call = lastToolCall(events);
		expect(call?.status).toBe("completed");
		expect(call?.attachments).toEqual([
			{
				type: "image",
				path: ".superset/attachments/home-def456.png",
				mimeType: "image/png",
				alt: "home.png",
			},
		]);

		await adapter.dispose();
	});

	it("gives linked tool and message images stable storage references during session replay", async () => {
		const content = { type: "resource_link", uri: "file:///tmp/shot.png" };
		const updates = [
			{
				sessionUpdate: "tool_call_update",
				toolCallId: "read-1",
				content: [{ type: "content", content }],
			},
			{ sessionUpdate: "agent_message_chunk", messageId: "message-1", content },
			{
				sessionUpdate: "agent_message",
				messageId: "message-1",
				content: [content],
			},
			{ sessionUpdate: "agent_message_chunk", content },
		];
		const references: AcpImageStoreContext[] = [];
		const storeImage: NonNullable<AcpAdapterOptions["storeImage"]> = (
			_source,
			_cwd,
			context,
		) => {
			if (context) references.push(context);
			return { path: ".superset/attachments/shot.png" };
		};
		const agent = new FakeAcpAgent();
		const live = startWithStore(agent, storeImage);
		await flush();
		for (const update of updates) agent.notify("sess-1", update);
		await flush();
		await live.adapter.dispose();
		const liveReferences = references.splice(0);
		const resumedAgent = new FakeAcpAgent();
		resumedAgent.replayUpdates = updates;
		const resumed = startWithStore(resumedAgent, storeImage, {
			harnessSessionId: "sess-1",
		});
		await flush();
		expect(liveReferences.map((context) => context?.referenceId)).toEqual([
			"tool:read-1",
			"message:message-1",
			"message:message-1",
			"image:0",
		]);
		expect(references).toEqual(
			liveReferences.map((context) => ({ ...context, replaying: true })),
		);
		expect(references.every((context) => context?.sessionId === "sess-1")).toBe(
			true,
		);
		await resumed.adapter.dispose();
	});

	it("keeps an image block streamed inside an agent message", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startWithStore(agent, () => ({
			path: ".superset/attachments/inline-789.png",
		}));
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "Here it is:" },
		});
		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "image", data: PNG_BASE64, mimeType: "image/png" },
		});
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-after",
			title: "Next",
			kind: "other",
		});
		await flush();

		const message = lastAgentMessage(events);
		expect(message?.text).toBe("Here it is:");
		expect(message?.completedAtMs).toBeDefined();
		expect(message?.attachments).toEqual([
			{
				type: "image",
				path: ".superset/attachments/inline-789.png",
				mimeType: "image/png",
				width: 640,
				height: 480,
			},
		]);

		await adapter.dispose();
	});

	it("keeps an image from a whole agent message, which is how a replay delivers one", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startWithStore(agent, () => ({
			path: ".superset/attachments/whole-012.png",
		}));
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "agent_message",
			messageId: "a9",
			content: [
				{ type: "text", text: "Done." },
				{ type: "image", data: PNG_BASE64, mimeType: "image/png" },
			],
		});
		await flush();

		const message = lastAgentMessage(events);
		expect(message?.text).toBe("Done.");
		expect(message?.attachments?.map((entry) => entry.type)).toEqual(["image"]);

		await adapter.dispose();
	});

	it("empties inline image payloads a tool result repeats in its raw output", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startWithStore(agent, () => ({
			path: ".superset/attachments/raw-345.png",
		}));
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-raw",
			title: "Read shot.png",
			kind: "read",
			status: "completed",
			content: [
				{
					type: "content",
					content: { type: "image", data: PNG_BASE64, mimeType: "image/png" },
				},
			],
			rawOutput: [
				{
					type: "image",
					data: PNG_BASE64,
					source: {
						type: "base64",
						media_type: "image/png",
						data: PNG_BASE64,
					},
				},
			],
		});
		await flush();

		const call = lastToolCall(events);
		expect(call?.rawOutput).toEqual([
			{
				type: "image",
				data: "",
				source: { type: "base64", media_type: "image/png", data: "" },
			},
		]);
		expect(JSON.stringify(call)).not.toContain(PNG_BASE64);

		await adapter.dispose();
	});

	it("drops an image when nothing stores it", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startWithStore(agent, undefined);
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "tool_call_update",
			toolCallId: "tc-nostore",
			title: "Read shot.png",
			kind: "read",
			status: "completed",
			content: [
				{
					type: "content",
					content: { type: "image", data: PNG_BASE64, mimeType: "image/png" },
				},
			],
		});
		await flush();

		const call = lastToolCall(events);
		expect(call?.content).toEqual([]);
		expect(call?.attachments).toBeUndefined();

		await adapter.dispose();
	});
});

describe("AcpAdapter when the agent fails", () => {
	it("an error the agent writes as its reply fails the turn", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{
				failureReply: /^⚠\s*/,
			},
		);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: {
				type: "text",
				text: "\n⚠ NOT_FOUND (code 404): Requested entity was not found.",
			},
		});
		agent.releasePrompts("end_turn");
		await flush();

		const turn = events
			.flatMap((e) => (e.kind === "turn" ? [e.turn] : []))
			.at(-1);
		expect(turn?.status).toBe("failed");
		expect(turn?.error?.message).toBe(
			"NOT_FOUND (code 404): Requested entity was not found.",
		);

		await adapter.dispose();
	});

	it("a cancelled turn whose reply starts with the error mark is interrupted", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{
				failureReply: /^⚠\s*/,
			},
		);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "⚠ This command deletes" },
		});
		agent.releasePrompts("cancelled");
		await flush();

		const turn = events
			.flatMap((e) => (e.kind === "turn" ? [e.turn] : []))
			.at(-1);
		expect(turn?.status).toBe("interrupted");

		await adapter.dispose();
	});

	it("a reply that starts with the error mark completes a turn that reports usage", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{
				failureReply: /^⚠\s*/,
			},
		);
		await flush();
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		agent.notify("sess-1", {
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "⚠ This command deletes the branch." },
		});
		agent.releasePrompts("end_turn", {
			usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
		});
		await flush();

		const turn = events
			.flatMap((e) => (e.kind === "turn" ? [e.turn] : []))
			.at(-1);
		expect(turn?.status).toBe("completed");

		await adapter.dispose();
	});

	for (const failure of [
		{
			code: -32603,
			message:
				"Internal error: The Claude Agent process exited unexpectedly. Please start a new session.",
			kind: "session_lost",
		},
		{ code: -32002, message: "Resource not found", kind: "session_lost" },
	] as const) {
		it(`stops the session when the prompt reports ${failure.code} but the ACP process stays up`, async () => {
			const agent = new FakeAcpAgent();
			agent.promptFailure = {
				updates: [],
				error: { code: failure.code, message: failure.message },
			};
			const { adapter, events } = startAdapter(agent);
			await flush();
			adapter.prompt([{ type: "text", text: "hello" }]);
			await flush();
			expect(
				events.flatMap((event) =>
					event.kind === "turn" && event.turn.status === "failed"
						? [event.turn.error]
						: [],
				),
			).toEqual([{ kind: failure.kind, message: failure.message }]);
			expect(sessionsOf(events).at(-1)?.status).toBe("dead");
			expect(
				agent.sent.filter((frame) => frame.method === "session/prompt"),
			).toHaveLength(1);
			await adapter.dispose();
		});
	}

	it("keeps requiring the saved conversation after a failed resume", async () => {
		const agent = new FakeAcpAgent();
		agent.promptFailure = {
			updates: [],
			error: { code: -32002, message: "Resource not found" },
		};
		agent.loadFails = true;
		const runtime = createTestRuntime({
			harnesses: new Map([
				[
					"claude-acp",
					() =>
						new AcpAdapter({
							command: "fake",
							createTransport: (_opts, handlers) => agent.transport(handlers),
						}),
				],
			]),
		});
		const open = (replacesSessionId?: string) =>
			runtime.commands.createSession({
				commandId: crypto.randomUUID(),
				scopeId: "workspace",
				harness: "claude-acp",
				cwd: "/work",
				...(replacesSessionId
					? {
							resume: { harnessSessionId: "sess-1", replacesSessionId },
						}
					: {}),
			}).sessionId;
		try {
			const original = open();
			await waitFor(
				() => runtime.live.require(original).state.status === "idle",
			);
			runtime.live
				.require(original)
				.prompt([{ type: "text", text: "hello" }], crypto.randomUUID());
			await waitFor(
				() => runtime.live.require(original).state.status === "dead",
			);
			await runtime.commands.closeSession({ sessionId: original });
			for (let attempt = 0; attempt < 2; attempt++) {
				const id = open(original);
				expect(id).not.toBe(original);
				await waitFor(
					() => runtime.live.require(id).state.status !== "starting",
				);
				expect(
					agent.sent.filter((frame) => frame.method === "session/new"),
				).toHaveLength(1);
				expect(runtime.live.require(id).state.status).toBe("dead");
				await runtime.commands.closeSession({ sessionId: id });
			}
		} finally {
			await runtime.dispose();
		}
	});

	it("fails the running turn when the agent exits mid-turn", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(agent);
		await flush();
		agent.stderr("warning: config uses a deprecated key\n");
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		agent.stderr("Segmentation fault\n");
		agent.exit(1);
		await flush();

		const failed = events.flatMap((e) =>
			e.kind === "turn" && e.turn.status === "failed" ? [e.turn] : [],
		);
		expect(failed.map((turn) => turn.error)).toEqual([
			{
				message: "acp agent exited (code 1)",
				kind: "crashed",
				detail: "Segmentation fault",
			},
		]);
		expect(sessionsOf(events).at(-1)?.status).toBe("dead");

		await adapter.dispose();
	});

	it("names a failed prompt, with what the agent printed during the turn and how to sign in", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{
				launch: async () => ({
					command: "fake",
					loginCommand: "claude auth login",
				}),
			},
		);
		await flush();
		agent.stderr("started\n");
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();

		agent.stderr("POST /v1/messages 401\n");
		agent.failHeldPrompts(-32000, "Authentication required");
		await flush();

		const turn = events
			.flatMap((e) => (e.kind === "turn" ? [e.turn] : []))
			.at(-1);
		expect(turn?.error).toEqual({
			message: "Authentication required",
			kind: "auth",
			detail: "POST /v1/messages 401",
			loginCommand: "claude auth login",
		});

		await adapter.dispose();
	});

	it("keeps a chat that cannot open signed out, and fails each prompt with the agent's own login", async () => {
		const agent = new FakeAcpAgent();
		agent.newSessionError = "Authentication required";
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{
				launch: async () => ({ command: "fake", loginCommand: "codex login" }),
			},
		);
		adapter.prompt([{ type: "text", text: "hi" }]);
		await flush();
		adapter.prompt([{ type: "text", text: "again" }]);
		await flush();

		const failed = events.flatMap((e) =>
			e.kind === "turn" && e.turn.status === "failed" ? [e.turn] : [],
		);
		expect(failed).toHaveLength(2);
		expect(failed[1]?.error).toMatchObject({
			kind: "auth",
			loginCommand: "codex login",
		});
		expect(sessionsOf(events).some((s) => s.status === "dead")).toBe(false);

		await adapter.dispose();
	});

	it("shows what the agent wrote to stderr when it exits", async () => {
		const agent = new FakeAcpAgent();
		const { adapter, events } = startAdapter(agent);
		await flush();

		agent.stderr("Error: ANTHROPIC_API_KEY is invalid\n");
		agent.exit(1);
		await flush();

		const notice = itemsOf(events).find((i) => i.kind === "notice");
		expect(textOf(notice)).toContain("ANTHROPIC_API_KEY is invalid");

		await adapter.dispose();
	});

	it("keeps a resume dead when the load fails for a reason other than a missing session", async () => {
		for (const [version, method] of [
			[1, "session/load"],
			[2, "session/resume"],
		] as const) {
			const agent = new FakeAcpAgent();
			agent.protocolVersion = version;
			agent.loadError = {
				code: -32603,
				message: "Internal error: model not found",
			};
			const { adapter, events } = startAdapter(agent, "sess-1");
			await flush(40);

			expect(agent.sent.map((f) => f.method)).toEqual(["initialize", method]);
			expect(sessionsOf(events).at(-1)?.status).toBe("dead");

			await adapter.dispose();
		}
	});

	it("names the agent's reason when a bare Internal error stops a resume", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		const reason =
			"Cannot change this thread's model provider from `openai` to `paradev-router` on resume";
		agent.loadError = {
			code: -32603,
			message: "Internal error",
			data: { details: reason },
		};
		const { adapter, events } = startAdapter(agent, "sess-1");
		await flush(40);

		const notice = itemsOf(events).find((i) => i.kind === "notice");
		expect(textOf(notice)).toBe(
			`Could not reopen this conversation. session/load: ${reason}`,
		);

		await adapter.dispose();
	});

	it("continues a chat in a fork when its model provider is no longer the one in use", async () => {
		for (const [data, notice] of [
			[
				{
					reason: "model_provider_mismatch",
					modelProvider: "openai",
					currentModelProvider: "paradev-router",
				},
				'This chat was on model provider "openai", and the agent now uses "paradev-router".',
			],
			[
				{
					reason: "model_provider_not_configured",
					modelProvider: "paradev-router",
				},
				'This chat was on model provider "paradev-router", which is no longer set up.',
			],
		] as const) {
			const agent = new FakeAcpAgent();
			agent.loadError = {
				code: -32600,
				message: "Invalid request",
				data: { ...data, sessionId: "sess-1" },
			};
			const { adapter, events } = startAdapter(agent, "sess-1");
			await flush(40);

			expect(
				agent.sent.map((f) => [
					f.method,
					(f.params as { sessionId?: string } | undefined)?.sessionId,
				]),
			).toEqual([
				["initialize", undefined],
				["session/resume", "sess-1"],
				["session/fork", "sess-1"],
				["session/resume", "sess-forked"],
			]);
			const session = sessionsOf(events).at(-1);
			expect(session?.status).toBe("idle");
			expect(session?.harnessSessionId).toBe("sess-forked");
			const items = itemsOf(events);
			expect(items.map(textOf)).toContain("On it.");
			expect(items.at(-1)?.kind).toBe("notice");
			expect(textOf(items.at(-1))).toBe(
				`${notice} It continues in a copy of the conversation. The original is unchanged.`,
			);

			await adapter.dispose();
		}
	});

	it("says a quietly reopened chat continues in a copy", async () => {
		const agent = new FakeAcpAgent();
		agent.loadError = {
			code: -32600,
			message: "Invalid request",
			data: {
				reason: "model_provider_mismatch",
				modelProvider: "openai",
				currentModelProvider: "paradev-router",
			},
		};
		const adapter = new AcpAdapter({
			command: "fake",
			createTransport: (_opts, handlers) => agent.transport(handlers),
			now: () => 1,
			mintId: () => "x",
		});
		const events: AdapterEvent[] = [];
		void collect(
			adapter.start({
				cwd: "/work",
				resume: { harnessSessionId: "sess-1", quiet: true },
			}),
			events,
		);
		await flush(40);

		expect(itemsOf(events).map((i) => i.kind)).toEqual(["notice"]);
		expect(sessionsOf(events).at(-1)?.harnessSessionId).toBe("sess-forked");

		await adapter.dispose();
	});

	it("keeps the copy as the chat's session when it cannot be opened", async () => {
		const agent = new FakeAcpAgent();
		agent.loadError = {
			code: -32600,
			message: "Invalid request",
			data: {
				reason: "model_provider_not_configured",
				modelProvider: "paradev-router",
			},
		};
		agent.forkLoadError = {
			code: -32002,
			message: "Resource not found: sess-forked",
		};
		const { adapter, events } = startAdapter(agent, "sess-1");
		await flush(40);

		const sessions = sessionsOf(events);
		expect(sessions.map((s) => s.harnessSessionId)).toContain("sess-forked");
		expect(sessions.at(-1)?.status).toBe("dead");
		expect(textOf(itemsOf(events).find((i) => i.kind === "notice"))).toBe(
			"Could not reopen this conversation. session/resume: Resource not found: sess-forked",
		);

		await adapter.dispose();
	});

	it("keeps a resume dead after a provider change when the agent cannot fork", async () => {
		const agent = new FakeAcpAgent();
		agent.sessionCapabilities = null;
		agent.loadError = {
			code: -32600,
			message: "Invalid request",
			data: {
				reason: "model_provider_mismatch",
				modelProvider: "openai",
				currentModelProvider: "paradev-router",
			},
		};
		const { adapter, events } = startAdapter(agent, "sess-1");
		await flush(40);

		expect(agent.sent.map((f) => f.method)).not.toContain("session/fork");
		expect(sessionsOf(events).at(-1)?.status).toBe("dead");

		await adapter.dispose();
	});

	it("opens a new session when the agent does not know the session id", async () => {
		const agent = new FakeAcpAgent();
		agent.loadError = { code: -32602, message: "Unknown sessionId: sess-1" };
		const { adapter, events } = startAdapter(agent, "sess-1");
		await flush(40);

		expect(agent.sent.map((f) => f.method)).toContain("session/new");
		expect(sessionsOf(events).at(-1)?.status).toBe("idle");

		await adapter.dispose();
	});

	it("gives up on an agent that does not answer at startup", async () => {
		const agent = new FakeAcpAgent();
		agent.silent = true;
		const { adapter, events } = startAdapter(
			agent,
			undefined,
			{},
			{ startupTimeoutMs: 5 },
		);
		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(sessionsOf(events).at(-1)?.status).toBe("dead");
		const notice = itemsOf(events).find((i) => i.kind === "notice");
		expect(textOf(notice)).toContain("did not answer");

		await adapter.dispose();
	});

	it("answers a pending approval as cancelled when the turn is stopped", async () => {
		const agent = new FakeAcpAgent();
		agent.holdPrompts = true;
		const { adapter } = startAdapter(agent);
		await flush();
		adapter.prompt([{ type: "text", text: "run the tests" }]);
		await flush();
		const requestId = agent.requestPermission("sess-1", "tc-1");
		await flush();

		adapter.cancelTurn();

		expect(agent.sent.map((f) => f.method)).toContain("session/cancel");
		expect(agent.responseTo(requestId)?.result).toEqual({
			outcome: { outcome: "cancelled" },
		});

		await adapter.dispose();
	});
});

it("model discovery reads ACP options without prompting or changing modes", async () => {
	const agent = new FakeAcpAgent();
	agent.newSessionConfigOptions = [
		{
			id: "model",
			name: "Model",
			category: "model",
			currentValue: "private/new",
			options: [{ value: "private/new", name: "Private model" }],
		},
	];
	const adapter = new AcpAdapter({
		command: "fake",
		cwd: "/repo",
		createTransport: (_launch, handlers) => agent.transport(handlers),
	});
	try {
		agent.newSessionModels = {
			availableModels: [
				{ modelId: "private/new-high", name: "Private model (High)" },
			],
		};
		const { configOptions, availableModels } =
			await adapter.discoverModels("/repo");
		expect(availableModels).toEqual(agent.newSessionModels.availableModels);
		expect(
			configOptions.find((option) => option.category === "model")?.options,
		).toEqual([{ id: "private/new", label: "Private model" }]);
		expect(
			agent.sent.filter((frame) => frame.method).map((frame) => frame.method),
		).toEqual(["initialize", "session/new"]);
	} finally {
		await adapter.dispose();
	}
});

it("does not prompt a default model when the agent refuses the requested model", async () => {
	const agent = new FakeAcpAgent();
	agent.newSessionConfigOptions = [
		{
			id: "model",
			name: "Model",
			category: "model",
			currentValue: "available",
			options: [{ value: "available", name: "Available" }],
		},
	];
	agent.rejectSelections = true;
	const { adapter, events } = startAdapter(agent, undefined, {
		modelId: "removed",
	});
	await flush();
	agent.rejectSelections = false;
	adapter.prompt([{ type: "text", text: "hello" }]);
	await flush();
	expect(agent.sent.some((frame) => frame.method === "session/prompt")).toBe(
		false,
	);
	expect(
		events.some(
			(event) =>
				event.kind === "turn" && event.turn.error?.kind === "model_unavailable",
		),
	).toBe(true);
	expect(await adapter.setConfigOption("model", "available")).toBe(true);
	adapter.prompt([{ type: "text", text: "hello" }]);
	await flush();
	expect(agent.sent.some((frame) => frame.method === "session/prompt")).toBe(
		true,
	);
	await adapter.dispose();
});

it("keeps a model chosen while the start selections were still pending", async () => {
	const agent = new FakeAcpAgent();
	agent.newSessionConfigOptions = [
		{
			id: "model",
			name: "Model",
			category: "model",
			currentValue: "available",
			options: [{ value: "available", name: "Available" }],
		},
		{
			id: "mode",
			name: "Mode",
			category: "mode",
			currentValue: "default",
			options: [
				{ value: "default", name: "Default" },
				{ value: "plan", name: "Plan" },
			],
		},
	];
	agent.holdSelections = true;
	const { adapter } = startAdapter(agent, undefined, {
		modelId: "removed",
		modeId: "plan",
	});
	await flush();
	agent.holdSelections = false;
	expect(await adapter.setConfigOption("model", "available")).toBe(true);
	agent.releaseSelections();
	await flush();
	adapter.prompt([{ type: "text", text: "hello" }]);
	await flush();
	expect(agent.sent.some((frame) => frame.method === "session/prompt")).toBe(
		true,
	);
	await adapter.dispose();
});

it("discovers model options announced after the native session opens", async () => {
	const agent = new FakeAcpAgent();
	const adapter = new AcpAdapter({
		command: "fake",
		createTransport: (_launch, handlers) => agent.transport(handlers),
		startOptionsGraceMs: 50,
	});
	const discovery = adapter.discoverModels("/repo");
	await flush();
	agent.notify("sess-1", {
		sessionUpdate: "config_option_update",
		configOptions: [
			{
				id: "model",
				name: "Model",
				category: "model",
				options: [{ value: "new", name: "New" }],
			},
		],
	});
	expect(
		(await discovery).configOptions.find(
			(option) => option.category === "model",
		)?.options,
	).toEqual([{ id: "new", label: "New" }]);
	await adapter.dispose();
});

it("gives the commands the agent reports for a discovery session, or none in time", async () => {
	const agent = new FakeAcpAgent();
	const adapter = new AcpAdapter({
		command: "fake",
		createTransport: (_launch, handlers) => agent.transport(handlers),
	});
	await adapter.discoverModels("/repo");
	expect(await adapter.discoverCommands(1)).toEqual([]);
	const commands = adapter.discoverCommands(1_000);
	agent.notify("sess-1", {
		sessionUpdate: "available_commands_update",
		availableCommands: [
			{ name: "review", description: "Review the changes" },
			{ name: "$deploy", description: "Deploy" },
		],
	});
	const reported = [
		{ name: "review", description: "Review the changes" },
		{ name: "$deploy", description: "Deploy" },
	];
	expect(await commands).toEqual(reported);
	expect(await adapter.discoverCommands(1)).toEqual(reported);
	await adapter.dispose();
});

describe("goals", () => {
	const OBJECTIVE = "Create a.txt and b.txt";
	const CODEX_ACTIONS = ["set", "pause", "resume", "clear"];
	const CLAUDE_ACTIONS = ["set", "clear"];
	const usage = (outputTokens: number) => ({
		usage: { inputTokens: 1, outputTokens },
	});

	async function startGoal(goalActions: string[], stamp: object) {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.holdPrompts = true;
		agent.goalActions = goalActions;
		const { adapter, events } = startAdapter(agent);
		await flush();
		const publish = (status: string | null) =>
			agent.notify("sess-1", {
				sessionUpdate: "session_info_update",
				_meta: airMeta({
					goal: status && { objective: OBJECTIVE, status, ...stamp },
				}),
			});
		const thread = (type: "active" | "idle" | "systemError") =>
			agent.notify("sess-1", {
				sessionUpdate: "session_info_update",
				_meta: { codex: { threadStatus: { type } } },
			});
		const prompt = async (text: string) => {
			adapter.prompt([{ type: "text", text }]);
			await flush();
		};
		const goal = () =>
			events
				.flatMap((e) =>
					e.kind === "session" && "goal" in e.session ? [e.session.goal] : [],
				)
				.at(-1);
		const turns = () =>
			events.flatMap((e) => (e.kind === "turn" ? [e.turn] : []));
		const goalRequests = () =>
			agent.sent
				.filter((frame) => frame.method === "_session/goal")
				.map((frame) => (frame.params as { action: string }).action);
		await prompt(`/goal ${OBJECTIVE}`);
		publish("active");
		await flush();
		return {
			adapter,
			agent,
			goal,
			goalRequests,
			prompt,
			publish,
			thread,
			turns,
		};
	}

	const startCodexGoal = () => startGoal(CODEX_ACTIONS, { updatedAt: 1000 });
	const startClaudeGoal = () => startGoal(CLAUDE_ACTIONS, {});

	it("shows each turn Codex starts for its goal until the goal is complete", async () => {
		const codex = await startCodexGoal();
		expect(codex.goal()).toEqual({
			objective: OBJECTIVE,
			status: "active",
			actions: ["pause", "resume", "clear"],
		});
		codex.thread("active");
		codex.thread("idle");
		codex.agent.releasePrompts("end_turn", usage(5));
		codex.thread("active");
		await flush();
		const [first] = codex.turns();
		expect(codex.turns().at(-1)).toMatchObject({ status: "running" });
		expect(codex.turns().at(-1)?.id).not.toBe(first?.id);

		codex.publish("complete");
		codex.thread("idle");
		await flush();
		expect(codex.turns().at(-1)).toMatchObject({ status: "completed" });
		expect(codex.goal()?.status).toBe("complete");
		await codex.adapter.dispose();
	});

	it("shows a stopped goal turn as interrupted", async () => {
		const codex = await startCodexGoal();
		codex.agent.releasePrompts("end_turn", usage(5));
		await flush();
		codex.thread("active");
		await flush();
		codex.adapter.cancelTurn();
		codex.publish("paused");
		codex.thread("idle");
		await flush();
		expect(
			codex.agent.sent.some((frame) => frame.method === "session/cancel"),
		).toBe(true);
		expect(codex.turns().at(-1)).toMatchObject({ status: "interrupted" });
		await codex.adapter.dispose();
	});

	it("shows a goal turn that hit an error as failed", async () => {
		const codex = await startCodexGoal();
		codex.agent.releasePrompts("end_turn", usage(5));
		await flush();
		codex.thread("active");
		codex.thread("systemError");
		await flush();
		expect(codex.turns().at(-1)).toMatchObject({ status: "failed" });
		await codex.adapter.dispose();
	});

	it("answers a prompt in the goal turn that started just before it", async () => {
		const codex = await startCodexGoal();
		codex.agent.releasePrompts("end_turn", usage(5));
		codex.thread("active");
		await flush();
		const goalTurn = codex.turns().at(-1);
		await codex.prompt("What is 2+2?");
		codex.thread("idle");
		await flush();
		expect(codex.turns().at(-1)).toMatchObject({
			id: goalTurn?.id,
			status: "running",
		});
		codex.agent.releasePrompts("end_turn", usage(5));
		await flush();
		expect(codex.turns().at(-1)).toMatchObject({
			id: goalTurn?.id,
			status: "completed",
		});
		await codex.adapter.dispose();
	});

	it("cancels the running goal turn when Stop beats the prompt that joined it", async () => {
		const codex = await startCodexGoal();
		codex.agent.releasePrompts("end_turn", usage(5));
		codex.thread("active");
		await flush();
		codex.adapter.prompt([{ type: "text", text: "What is 2+2?" }]);
		codex.adapter.cancelTurn();
		await flush();
		const methods = codex.agent.sent.map((frame) => frame.method);
		expect(methods).toContain("session/cancel");
		expect(methods.filter((name) => name === "session/prompt")).toHaveLength(1);
		expect(codex.turns().at(-1)).toMatchObject({ status: "interrupted" });
		await codex.adapter.dispose();
	});

	it("keeps a goal that replaced the one being cleared", async () => {
		const claude = await startClaudeGoal();
		const cleared = claude.adapter.controlGoal("clear");
		claude.agent.notify("sess-1", {
			sessionUpdate: "session_info_update",
			_meta: airMeta({ goal: { objective: "Next goal", status: "active" } }),
		});
		await cleared;
		await flush();
		expect(claude.goal()?.objective).toBe("Next goal");
		await claude.adapter.dispose();
	});

	it("shows the goal turn Codex starts while its session is loading", async () => {
		const agent = new FakeAcpAgent();
		agent.protocolVersion = 1;
		agent.goalActions = CODEX_ACTIONS;
		agent.holdResume = true;
		const { adapter, events } = startAdapter(agent, "sess-1");
		await flush();
		agent.notify("sess-1", {
			sessionUpdate: "session_info_update",
			_meta: {
				...airMeta({
					goal: { objective: OBJECTIVE, status: "active", updatedAt: 1000 },
				}),
				codex: { threadStatus: { type: "active" } },
			},
		});
		const load = agent.sent.find((frame) => frame.method === "session/load");
		agent.respond(load?.id as number, null);
		await flush();
		expect(
			events.flatMap((e) => (e.kind === "turn" ? [e.turn.status] : [])),
		).toEqual(["running"]);
		await adapter.dispose();
	});

	it("drops Claude's goal once a turn meets it, not after a local command", async () => {
		const claude = await startClaudeGoal();
		claude.adapter.cancelTurn();
		claude.publish(null);
		claude.agent.releasePrompts("cancelled", usage(5));
		await flush();
		expect(claude.goal()?.status).toBe("active");

		await claude.prompt("/goal");
		claude.agent.releasePrompts("end_turn", usage(0));
		await flush();
		expect(claude.goal()?.status).toBe("active");

		await claude.prompt("go on");
		claude.agent.releasePrompts("end_turn", usage(5));
		await flush();
		expect(claude.goal()).toBeUndefined();
		await claude.adapter.dispose();
	});

	it("keeps Claude's goal while background work is still to report", async () => {
		const claude = await startClaudeGoal();
		claude.agent.notify("sess-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "task-1",
			name: "sleep 14",
		});
		claude.agent.releasePrompts("end_turn", usage(5));
		await flush();
		expect(claude.goal()?.status).toBe("active");

		const task = (asyncTaskId: string) =>
			claude.agent.notify("sess-1", {
				sessionUpdate: "async_task_state_update",
				asyncTaskId,
				state: "completed",
			});
		task("task-1");
		claude.agent.notify("sess-1", {
			sessionUpdate: "async_task_spawned",
			asyncTaskId: "turn-1",
			taskType: "turn",
		});
		task("turn-1");
		await flush();
		expect(claude.goal()).toBeUndefined();
		await claude.adapter.dispose();
	});

	it("clears the goal and refuses an action the agent does not have", async () => {
		const claude = await startClaudeGoal();
		expect(await claude.adapter.controlGoal("pause")).toBe(false);
		expect(await claude.adapter.controlGoal("clear")).toBe(true);
		expect(claude.goalRequests()).toEqual(["clear"]);
		expect(claude.goal()).toBeUndefined();
		expect(await claude.adapter.controlGoal("clear")).toBe(false);
		await claude.adapter.dispose();
	});

	it("reads Claude's other words for clear as no goal", async () => {
		const claude = await startClaudeGoal();
		claude.agent.notify("sess-1", {
			sessionUpdate: "session_info_update",
			_meta: airMeta({ goal: { objective: "stop", status: "active" } }),
		});
		await flush();
		expect(claude.goal()).toBeUndefined();
		await claude.adapter.dispose();
	});
});
