import { randomUUID } from "node:crypto";
import type {
	SDKUserMessage,
	query as sdkQuery,
} from "@anthropic-ai/claude-agent-sdk";
import type {
	ApprovalRequest,
	Decision,
	UserContent,
} from "@superset/chat/protocol";
import { attachedFilesBlock } from "../../attachedFiles";
import type {
	AdapterEvent,
	HarnessAdapter,
	HarnessStartOptions,
	ResolveAttachment,
} from "../../types";
import {
	type AskedQuestion,
	answeredInput,
	askedQuestions,
	questionForm,
} from "../askUserQuestion";
import { ClaudeTranslator } from "../translateStream";

type SdkParams = Parameters<typeof sdkQuery>[0];
type SdkOptions = NonNullable<SdkParams["options"]>;

/**
 * Input positions are the SDK's own types: widening them (a bare `string`
 * permissionMode, an `AsyncIterable<unknown>` prompt) type-checks against the
 * real `query` only through a cast, and the cast is what hid the mismatch.
 */
export type ClaudeQueryOptions = Pick<
	SdkOptions,
	| "abortController"
	| "allowDangerouslySkipPermissions"
	| "canUseTool"
	| "cwd"
	| "env"
	| "includePartialMessages"
	| "model"
	| "pathToClaudeCodeExecutable"
	| "permissionMode"
	| "resume"
	| "settingSources"
>;

type PermissionResult = Awaited<
	ReturnType<NonNullable<SdkOptions["canUseTool"]>>
>;

type ClaudePermissionMode = NonNullable<SdkOptions["permissionMode"]>;

export type ClaudeSession = AsyncIterable<unknown> & {
	interrupt?: () => Promise<unknown>;
	setPermissionMode?: (mode: ClaudePermissionMode) => Promise<unknown>;
};

export const CLAUDE_MODES = [
	{ id: "default", label: "Ask for approval" },
	{ id: "acceptEdits", label: "Approve edits" },
	{ id: "auto", label: "Approve for me" },
	{ id: "plan", label: "Plan" },
	{ id: "bypassPermissions", label: "Full access" },
] as const satisfies readonly { id: ClaudePermissionMode; label: string }[];

export const DEFAULT_CLAUDE_MODE: ClaudePermissionMode = "bypassPermissions";

function claudeMode(modeId: string | undefined): ClaudePermissionMode {
	return CLAUDE_MODES.find((mode) => mode.id === modeId)?.id ?? "default";
}

export type ClaudeQuery = (params: {
	prompt: SdkParams["prompt"];
	options: ClaudeQueryOptions;
}) => ClaudeSession;

export type ClaudeLaunch = {
	pathToClaudeCodeExecutable?: string;
	env?: ClaudeQueryOptions["env"];
};

export type ClaudeAdapterOptions = {
	query: ClaudeQuery;
	pathToClaudeCodeExecutable?: string;
	launch?: () => Promise<ClaudeLaunch>;
	resolveAttachment?: ResolveAttachment;
	now?: () => number;
	mintId?: () => string;
};

type PendingApproval = {
	toolUseId: string;
	turnId: string;
	input: Record<string, unknown>;
	reason: string | undefined;
	questions: AskedQuestion[] | undefined;
	settle: (result: PermissionResult) => void;
};

class EventQueue {
	private readonly buffered: AdapterEvent[] = [];
	private waiting: ((result: IteratorResult<AdapterEvent>) => void) | null =
		null;
	private closed = false;

	push(event: AdapterEvent): void {
		if (this.closed) return;
		const waiting = this.waiting;
		if (waiting) {
			this.waiting = null;
			waiting({ value: event, done: false });
			return;
		}
		this.buffered.push(event);
	}

	close(): void {
		if (this.closed) return;
		this.closed = true;
		const waiting = this.waiting;
		if (waiting) {
			this.waiting = null;
			waiting({ value: undefined, done: true });
		}
	}

	next(): Promise<IteratorResult<AdapterEvent>> {
		const buffered = this.buffered.shift();
		if (buffered) return Promise.resolve({ value: buffered, done: false });
		if (this.closed) return Promise.resolve({ value: undefined, done: true });
		return new Promise((resolve) => {
			this.waiting = resolve;
		});
	}
}

type FirstTurnEnvelope = {
	type?: string;
	event?: { type?: string };
	ttft_ms?: number;
	time_to_request_ms?: number;
	duration_api_ms?: number;
	usage?: { input_tokens?: number; cache_creation_input_tokens?: number };
};

class PromptQueue {
	private readonly buffered: SDKUserMessage[] = [];
	private waiting: ((result: IteratorResult<SDKUserMessage>) => void) | null =
		null;
	private closed = false;

	push(message: SDKUserMessage): void {
		const waiting = this.waiting;
		if (waiting) {
			this.waiting = null;
			waiting({ value: message, done: false });
			return;
		}
		this.buffered.push(message);
	}

	close(): void {
		this.closed = true;
		const waiting = this.waiting;
		if (waiting) {
			this.waiting = null;
			waiting({ value: undefined, done: true });
		}
	}

	async *stream(): AsyncIterable<SDKUserMessage> {
		while (true) {
			const buffered = this.buffered.shift();
			if (buffered) {
				yield buffered;
				continue;
			}
			if (this.closed) return;
			const next = await new Promise<IteratorResult<SDKUserMessage>>(
				(resolve) => {
					this.waiting = resolve;
				},
			);
			if (next.done) return;
			yield next.value;
		}
	}
}

type SdkUserContent = SDKUserMessage["message"]["content"];
type SdkContentBlock = Exclude<SdkUserContent, string>[number];
type ClaudeImageType = "image/png" | "image/jpeg" | "image/gif" | "image/webp";

const CLAUDE_IMAGE_TYPES = new Set<string>([
	"image/png",
	"image/jpeg",
	"image/gif",
	"image/webp",
] satisfies ClaudeImageType[]);

function promptText(content: UserContent[]): string {
	return content
		.map((part) => (part.type === "text" ? part.text : ""))
		.join("\n");
}

function isSlashCommand(message: SDKUserMessage): boolean {
	const content = message.message.content;
	const text =
		typeof content === "string"
			? content
			: content.find((block) => block.type === "text")?.text;
	return text?.trimStart().startsWith("/") ?? false;
}

function userMessage(content: SdkUserContent): SDKUserMessage {
	return {
		type: "user",
		message: { role: "user", content },
		parent_tool_use_id: null,
	};
}

export class ClaudeAdapter implements HarnessAdapter {
	private readonly events = new EventQueue();
	private readonly prompts = new PromptQueue();
	private readonly approvals = new Map<string, PendingApproval>();
	private readonly abortController = new AbortController();
	private translator: ClaudeTranslator | null = null;
	private session: ClaudeSession | null = null;
	private sessionId: string | null = null;
	private modeId: ClaudePermissionMode = "default";
	private pump: Promise<void> | null = null;
	private resolvingPrompt: Promise<void> | null = null;
	private disposed = false;
	private firstPromptTakenAt: number | null = null;
	private firstMessageStartMs: number | null = null;
	private firstTurnLogged = false;

	constructor(private readonly options: ClaudeAdapterOptions) {}

	start(startOptions: HarnessStartOptions): AsyncIterable<AdapterEvent> {
		const translator = new ClaudeTranslator({
			cwd: startOptions.cwd,
			now: this.options.now,
			mintId: this.options.mintId,
		});
		this.translator = translator;

		this.modeId = claudeMode(
			startOptions.modeId ??
				(startOptions.resume ? undefined : DEFAULT_CLAUDE_MODE),
		);
		this.events.push({
			kind: "session",
			session: { modeId: this.modeId, availableModes: [...CLAUDE_MODES] },
		});
		void this.begin(startOptions, translator);
		const events = this.events;
		return {
			[Symbol.asyncIterator](): AsyncIterator<AdapterEvent> {
				return { next: () => events.next() };
			},
		};
	}

	private async begin(
		startOptions: HarnessStartOptions,
		translator: ClaudeTranslator,
	): Promise<void> {
		let launch: ClaudeLaunch | undefined;
		try {
			launch = await this.options.launch?.();
		} catch (error) {
			for (const event of translator.interrupt(
				error instanceof Error ? error.message : String(error),
			)) {
				this.events.push(event);
			}
			this.events.close();
			return;
		}
		if (this.disposed) return;

		const stream = this.options.query({
			prompt: this.promptsTaken(translator),
			options: {
				cwd: startOptions.cwd,
				model: startOptions.modelId,
				pathToClaudeCodeExecutable:
					launch?.pathToClaudeCodeExecutable ??
					this.options.pathToClaudeCodeExecutable,
				env: launch?.env,
				includePartialMessages: true,
				settingSources: [],
				permissionMode: this.modeId,
				allowDangerouslySkipPermissions: true,
				abortController: this.abortController,
				resume: startOptions.resume?.harnessSessionId,
				canUseTool: (toolName, input, { toolUseID, decisionReason }) =>
					this.requestApproval(toolName, input, toolUseID, decisionReason),
			},
		});

		this.session = stream;
		this.pump = this.run(stream, translator);
	}

	/**
	 * The SDK took the prompt to write to Claude Code, so the turn runs from
	 * here, not from the model's first byte. A slash command may be answered
	 * locally with nothing to show (`/clear`), so it opens no turn early.
	 */
	private async *promptsTaken(
		translator: ClaudeTranslator,
	): AsyncIterable<SDKUserMessage> {
		for await (const message of this.prompts.stream()) {
			if (!isSlashCommand(message)) {
				this.firstPromptTakenAt ??= this.now();
				this.pushAll(translator.ensureTurn());
			}
			yield message;
		}
	}

	prompt(content: UserContent[]): void {
		const hasAttachment = content.some((part) => part.type === "attachment");
		if (!hasAttachment && !this.resolvingPrompt) {
			this.prompts.push(userMessage(promptText(content)));
			return;
		}
		const blocks = this.contentBlocks(content);
		const queued = (this.resolvingPrompt ?? Promise.resolve())
			.then(() => blocks)
			.then((resolved) => this.prompts.push(userMessage(resolved)));
		this.resolvingPrompt = queued;
		void queued.finally(() => {
			if (this.resolvingPrompt === queued) this.resolvingPrompt = null;
		});
	}

	private async contentBlocks(
		content: UserContent[],
	): Promise<SdkContentBlock[]> {
		const blocks: SdkContentBlock[] = [];
		for (const part of content) {
			if (part.type === "text") {
				if (part.text) blocks.push({ type: "text", text: part.text });
				continue;
			}
			const file = await (
				this.options.resolveAttachment?.(part) ?? Promise.resolve(null)
			).catch(() => null);
			if (!file) {
				blocks.push({
					type: "text",
					text: `[${part.name}: could not be read]`,
				});
				continue;
			}
			blocks.push(
				CLAUDE_IMAGE_TYPES.has(file.mimeType)
					? {
							type: "image",
							source: {
								type: "base64",
								media_type: file.mimeType as ClaudeImageType,
								data: file.data,
							},
						}
					: {
							type: "text",
							text: attachedFilesBlock([{ name: part.name, path: file.path }]),
						},
			);
		}
		return blocks;
	}

	cancelTurn(): void {
		const interrupt = this.session?.interrupt;
		if (!interrupt) {
			this.abortController.abort();
			return;
		}
		this.translator?.markInterrupted("Turn canceled by user");
		void interrupt.call(this.session).catch(() => {
			this.abortController.abort();
		});
	}

	respondToApproval(approvalId: string, decision: Decision): void {
		const pending = this.approvals.get(approvalId);
		if (!pending) return;
		this.approvals.delete(approvalId);

		if (pending.questions) {
			pending.settle(
				questionResult(pending.input, pending.questions, decision),
			);
		} else if (
			decision.type === "accept" ||
			decision.type === "accept_for_session"
		) {
			pending.settle({ behavior: "allow", updatedInput: pending.input });
		} else {
			this.translator?.markDeclined(pending.toolUseId);
			pending.settle({
				behavior: "deny",
				message: "User declined this tool call.",
				...(decision.type === "cancel" ? { interrupt: true } : {}),
			});
		}

		this.emitApproval(approvalId, pending, "answered", decision);
		if (this.approvals.size === 0) {
			const status = this.translator?.currentTurnId ? "running" : "idle";
			this.events.push({ kind: "session", session: { status } });
		}
		if (decision.type === "cancel") this.cancelTurn();
	}

	setMode(modeId: string): Promise<boolean> {
		const previous = this.modeId;
		const next = claudeMode(modeId);
		this.modeId = next;
		this.events.push({ kind: "session", session: { modeId: next } });
		const applied = this.session?.setPermissionMode?.(next);
		if (!applied) return Promise.resolve(true);
		return applied.then(
			() => true,
			() => {
				if (this.modeId === next) {
					this.modeId = previous;
					this.events.push({ kind: "session", session: { modeId: previous } });
				}
				return false;
			},
		);
	}

	async dispose(): Promise<void> {
		this.disposed = true;
		for (const [approvalId, pending] of [...this.approvals]) {
			this.approvals.delete(approvalId);
			pending.settle({ behavior: "deny", message: "Session disposed." });
		}
		this.abortController.abort();
		this.prompts.close();
		await this.pump;
		this.events.close();
	}

	private async run(
		stream: AsyncIterable<unknown>,
		translator: ClaudeTranslator,
	): Promise<void> {
		try {
			for await (const message of stream) {
				if (this.disposed) return;
				this.reportSessionId(message);
				this.timeFirstTurn(message);
				this.pushAll(translator.translate(message));
			}
		} catch (error) {
			const waiting = this.approvals.size > 0;
			const message = error instanceof Error ? error.message : String(error);
			const canceled =
				this.abortController.signal.aborted || translator.interruptRequested;
			this.pushAll(
				canceled ? translator.interrupt(message) : translator.fail(message),
			);
			if (waiting) {
				this.events.push({ kind: "session", session: { status: "idle" } });
				return;
			}
		}
		if (this.staleApprovals()) {
			this.events.push({ kind: "session", session: { status: "idle" } });
		}
		if (!this.disposed) this.events.close();
	}

	/** Logs the first model round trip once; temporary, until it is measured on real boxes. */
	private timeFirstTurn(message: unknown): void {
		if (this.firstTurnLogged || this.firstPromptTakenAt === null) return;
		if (typeof message !== "object" || message === null) return;
		const envelope = message as FirstTurnEnvelope;
		if (envelope.event?.type === "message_start") {
			this.firstMessageStartMs ??= this.now() - this.firstPromptTakenAt;
		}
		if (envelope.type !== "result" || this.firstMessageStartMs === null) return;
		this.firstTurnLogged = true;
		console.log(
			"[chat-runtime] claude first turn (prompt to message_start ms, ttft_ms, time_to_request_ms, duration_api_ms, input tokens, cache creation tokens):",
			this.firstMessageStartMs,
			envelope.ttft_ms,
			envelope.time_to_request_ms,
			envelope.duration_api_ms,
			envelope.usage?.input_tokens,
			envelope.usage?.cache_creation_input_tokens,
		);
	}

	private pushAll(events: AdapterEvent[]): void {
		for (const event of events) {
			this.events.push(event);
			if (event.kind === "turn" && event.turn.status !== "running") {
				this.staleApprovals();
			}
		}
	}

	private staleApprovals(): boolean {
		const stale = [...this.approvals];
		this.approvals.clear();
		for (const [approvalId, pending] of stale) {
			pending.settle({ behavior: "deny", message: "The turn ended." });
			this.emitApproval(approvalId, pending, "stale");
		}
		return stale.length > 0;
	}

	private reportSessionId(message: unknown): void {
		if (typeof message !== "object" || message === null) return;
		const sessionId = (message as { session_id?: unknown }).session_id;
		if (typeof sessionId !== "string" || sessionId === this.sessionId) return;
		this.sessionId = sessionId;
		this.events.push({
			kind: "session",
			session: { harnessSessionId: sessionId },
		});
	}

	private requestApproval(
		toolName: string,
		input: Record<string, unknown>,
		toolUseId: string,
		decisionReason: string | undefined,
	): Promise<PermissionResult> {
		const questions =
			toolName === "AskUserQuestion" ? askedQuestions(input) : undefined;
		if (questions === null) {
			return Promise.resolve({
				behavior: "deny",
				message: "AskUserQuestion called with no valid questions.",
			});
		}
		const reason = questions ? undefined : decisionReason?.trim() || undefined;
		const approvalId = this.mintId();
		const turnId = this.translator?.currentTurnId ?? "unattributed";
		return new Promise<PermissionResult>((settle) => {
			const pending = { toolUseId, turnId, input, reason, questions, settle };
			this.approvals.set(approvalId, pending);
			this.emitApproval(approvalId, pending, "pending");
			this.events.push({
				kind: "session",
				session: { status: "awaiting_input" },
			});
		});
	}

	private emitApproval(
		approvalId: string,
		{ toolUseId, turnId, reason, questions }: PendingApproval,
		status: ApprovalRequest["status"],
		decision?: Decision,
	): void {
		const form = questions ? questionForm(questions) : undefined;
		const item: ApprovalRequest = {
			id: approvalId,
			kind: "approval_request",
			startedAtMs: this.now(),
			...(status === "pending" ? {} : { completedAtMs: this.now() }),
			targetItemId: toolUseId,
			title: form?.message ?? "Allow this tool call?",
			...(form ? { form } : {}),
			...(reason ? { reason } : {}),
			status,
			...(decision ? { decision } : {}),
		};
		this.events.push({ kind: "item", item, turnId });
	}

	private now(): number {
		return (this.options.now ?? Date.now)();
	}

	private mintId(): string {
		return (this.options.mintId ?? randomUUID)();
	}
}

function questionResult(
	input: Record<string, unknown>,
	questions: AskedQuestion[],
	decision: Decision,
): PermissionResult {
	if (decision.type === "cancel") {
		return { behavior: "deny", message: "User canceled.", interrupt: true };
	}
	return {
		behavior: "allow",
		updatedInput:
			decision.type === "form"
				? answeredInput(input, questions, decision.values)
				: { ...input, answers: {} },
	};
}
