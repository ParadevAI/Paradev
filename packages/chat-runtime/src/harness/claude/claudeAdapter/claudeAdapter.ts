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
import { PromptQueue } from "../../promptQueue";
import type {
	AdapterEvent,
	HarnessAdapter,
	HarnessStartOptions,
	ResolveAttachment,
	ResolvedAttachment,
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
	initializationResult?: () => Promise<unknown>;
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
	runsTool: boolean;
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

const STOP_REASON = "Turn canceled by user";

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

function userMessage(content: SdkUserContent): SDKUserMessage {
	return {
		type: "user",
		message: { role: "user", content },
		parent_tool_use_id: null,
	};
}

export class ClaudeAdapter implements HarnessAdapter {
	private readonly events = new EventQueue();
	private wakeReader?: () => void;
	private readonly prompts = new PromptQueue<SDKUserMessage>(() =>
		this.wakeReader?.(),
	);
	private readonly approvals = new Map<string, PendingApproval>();
	private readonly abortController = new AbortController();
	private translator: ClaudeTranslator | null = null;
	private session: ClaudeSession | null = null;
	private startup: "pending" | "stopped" | "ready" = "pending";
	private sessionId: string | null = null;
	private modeId: ClaudePermissionMode = "default";
	private pump: Promise<void> | null = null;
	private disposed = false;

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
		void this.begin(startOptions, translator).catch((error: unknown) => {
			if (this.disposed) return;
			this.pushAll(
				translator.interrupt(
					error instanceof Error ? error.message : String(error),
				),
			);
			this.events.close();
			this.abortController.abort();
		});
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
		const launch = await this.options.launch?.();
		if (this.disposed) return;

		const stream = this.options.query({
			prompt: this.promptStream(translator),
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
		if (!stream.initializationResult) return;
		await stream.initializationResult();
		if (this.startup === "stopped" && !translator.hasActiveTurn)
			this.events.push({ kind: "session", session: { status: "idle" } });
		this.startup = "ready";
	}

	prompt(content: UserContent[]): void {
		const hasAttachment = content.some((part) => part.type === "attachment");
		const asBlocks = hasAttachment || this.prompts.resolving;
		this.prompts.push(() =>
			asBlocks
				? this.contentBlocks(content).then(userMessage)
				: userMessage(promptText(content)),
		);
	}

	private async *promptStream(
		translator: ClaudeTranslator,
	): AsyncIterable<SDKUserMessage> {
		while (!this.disposed) {
			const message = this.prompts.take();
			if (message) {
				translator.promptSent();
				yield message;
			} else {
				await new Promise<void>((resolve) => {
					this.wakeReader = resolve;
				});
				this.wakeReader = undefined;
			}
		}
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
			let file: ResolvedAttachment | null | undefined;
			try {
				file = await this.options.resolveAttachment?.(part);
			} catch {
				file = null;
			}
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
		const translator = this.translator;
		if (!translator || translator.interruptRequested) return;
		if (!translator.hasActiveTurn) {
			if (!this.prompts.drop()) return;
			this.pushAll(translator.stoppedTurn(STOP_REASON));
			if (this.startup === "ready")
				this.events.push({ kind: "session", session: { status: "idle" } });
			else this.startup = "stopped";
			return;
		}
		translator.markInterrupted(STOP_REASON);
		const interrupt = this.session?.interrupt;
		if (!interrupt) {
			this.abortController.abort();
			return;
		}
		void interrupt.call(this.session).catch(() => {
			if (translator.interruptRequested) this.abortController.abort();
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
		this.wakeReader?.();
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

	private pushAll(events: AdapterEvent[]): void {
		for (const event of events) {
			if (event.kind === "session" && event.session.status)
				this.startup = "ready";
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
		const runsTool = !questions && toolName !== "ExitPlanMode";
		const approvalId = this.mintId();
		const turnId = this.translator?.currentTurnId ?? "unattributed";
		return new Promise<PermissionResult>((settle) => {
			const pending = {
				toolUseId,
				turnId,
				input,
				reason,
				runsTool,
				questions,
				settle,
			};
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
		{ toolUseId, turnId, reason, runsTool, questions }: PendingApproval,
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
			...(runsTool ? { runsTool } : {}),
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
