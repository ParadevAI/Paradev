import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import {
	type ChatSelections,
	isBlockingApproval,
	isToggleOption,
	type SelectionCategory,
	SPEED_CATEGORY,
	SPEED_FAST,
	SPEED_OFF,
	SPEED_OPTION_ID,
	SPEED_ULTRAFAST,
	selectionCategoryOf,
} from "@superset/chat/core";
import type {
	ApprovalRequest,
	AvailableCommand,
	Decision,
	DiscoverSessionsResult,
	FormField,
	GoalAction,
	Item,
	ItemAttachment,
	SessionConfigOption,
	SessionState,
	SessionUsage,
	SubagentStatus,
	ToolCall,
	Turn,
	TurnError,
	UsageLimit,
	UserContent,
} from "@superset/chat/protocol";
import {
	AGENT_DEFAULT_MODE,
	isHiddenText,
	isUsageLimitMessage,
	sessionFailureKind,
} from "@superset/chat/protocol";
import { z } from "zod";
import { attachedFilesBlock } from "../attachedFiles";
import { BackgroundTasks } from "../backgroundTasks";
import { EventQueue } from "../eventQueue";
import { classifyTurnFailure } from "../turnFailure";
import type {
	AdapterEvent,
	DiscoveredModels,
	ForkCut,
	HarnessAdapter,
	HarnessStartOptions,
	ResolveAttachment,
	ResolvedAttachment,
} from "../types";
import {
	isAcpQuotaError,
	isClaudeUsageError,
	type RefusedWindow,
	refusedWindow,
	refusedWindowOfError,
} from "../usageLimit";
import {
	ACP_GOAL_METHOD,
	AgentGoal,
	GOAL_TURN_TASK_ID,
	readThreadActivity,
	type ThreadActivity,
} from "./agentGoal";
import {
	AIR_ASYNC_TASK_STOP_METHOD,
	AIR_AUTONOMOUS_TURN_TASK_TYPE,
	AIR_CLIENT_META,
	airAsyncTaskProgressSchema,
	airAsyncTaskSpawnedSchema,
	airAsyncTaskStateSchema,
	airForkPointMeta,
	airPermissionReason,
	airSubagentSpawnedSchema,
	airSubagentStateSchema,
	isCompactionCall,
	isSubagentControlCall,
	isTerminalAirState,
} from "./air";
import {
	type ApprovalOption,
	isApprovalOptionKind,
	kindFromLabel,
	pickApprovalOption,
} from "./approvalOption";
import { type AcpImageSource, imageSourceOf } from "./imageBlocks";
import { imageDimensions } from "./imageDimensions";
import { mapToolBody } from "./itemMapping";
import type {
	AcpNotification,
	AcpServerRequest,
	AcpTransport,
	AcpTransportHandlers,
	SpawnAcpOptions,
} from "./rpcClient";
import {
	AcpRpcClient,
	AcpRpcError,
	AcpTimeoutError,
	spawnAcpTransport,
} from "./rpcClient";
import { messageIdOf, SessionStream } from "./sessionStream";
import type {
	AcpConfigSelectOption,
	AcpElicitationProperty,
	AcpPromptUsage,
	AcpUsageUpdate,
} from "./wire";
import {
	ACP_STEERING_METHOD,
	type AcpContentBlock,
	type AcpSubagentUpdate,
	acpAvailableCommandsUpdateSchema,
	acpConfigOptionUpdateSchema,
	acpContentBlockSchema,
	acpCreateElicitationParamsSchema,
	acpInitializeResponseSchema,
	acpListSessionsResponseSchema,
	acpNewSessionResponseSchema,
	acpPromptResponseSchema,
	acpRequestPermissionParamsSchema,
	acpSessionInfoUpdateSchema,
	acpSessionMessageChunkSchema,
	acpSessionMessageSchema,
	acpSessionNotificationSchema,
	acpSessionUpdateSchema,
	acpStateUpdateSchema,
	acpSteeringResponseSchema,
	acpSubagentUpdateSchema,
	acpToolCallUpdateSchema,
	acpUsageUpdateSchema,
	acpUsdCostSchema,
	SUBAGENT_BACKGROUND_METHOD,
} from "./wire";

/**
 * The newest protocol version this adapter speaks. ACP negotiates: the agent
 * replies with this version when it supports it, or with the newest it does,
 * and `negotiatedVersion` is what the session actually runs on. Asking for
 * more than an agent knows is safe and is how the fleet moves forward.
 */
const LATEST_PROTOCOL_VERSION = 2;

const FAST_CONFIG_ID = "fast";
/** Codex lists each speed tier as a toggle in the speed category and runs one at a time. */
const SPEED_VALUE_OF_TOGGLE: Record<string, string> = {
	[FAST_CONFIG_ID]: SPEED_FAST,
	"fast-mode": SPEED_FAST,
	"ultrafast-mode": SPEED_ULTRAFAST,
};
/** claude-agent-acp's picker for the main-thread agent persona, listed when a repository defines custom agents. */
const AGENT_PERSONA_CONFIG_ID = "agent";
const TOGGLE_ON = "on";
const TOGGLE_OFF = "off";

/** Who `initialize` says we are; v2 requires a name and a version. */
const CLIENT_INFO = { name: "superset", version: "1.0.0" };

function clientCapabilitiesFor(protocolVersion: number) {
	const heldAtV1 = protocolVersion < LATEST_PROTOCOL_VERSION;
	return {
		fs: { readTextFile: false, writeTextFile: false },
		terminal: false,
		elicitation: { form: {}, url: {} },
		...(heldAtV1 ? { plan: {} } : {}),
		session: {
			compaction: {},
			notices: {},
			...(heldAtV1 ? { configOptions: { boolean: {} } } : {}),
		},
		_meta: AIR_CLIENT_META,
	};
}

function unconfirmedSelectionMessage(error: AcpTimeoutError): string {
	return `${error.message}. The agent can still apply the change, so the selection stays as you set it.`;
}

function commandCategory(
	category: unknown,
): Pick<AvailableCommand, "category"> {
	return category === "native" || category === "mcp" ? { category } : {};
}

/**
 * v2's `state_update` reports the agent's foreground work, which is a session
 * status rather than the mode `current_mode_update` carried in v1. Custom and
 * `unknown` states leave the status alone.
 */
const SESSION_STATUS_BY_ACP_STATE: Record<string, SessionState["status"]> = {
	running: "running",
	idle: "idle",
	requires_action: "awaiting_input",
};

const ACTIVE_SUBAGENT_STATES = new Set(["requires_action", "unknown"]);

const SUBAGENT_STATUS_BY_END_STATE: Record<string, SubagentStatus> = {
	failed: "failed",
	disconnected: "failed",
	cancelled: "stopped",
	stopped: "stopped",
};

function subagentStatusOfEnd({
	state,
	stopReason,
}: {
	state: string;
	stopReason?: string | null;
}): SubagentStatus {
	if (state !== "idle") return SUBAGENT_STATUS_BY_END_STATE[state] ?? "idle";
	if (stopReason === "error") return "failed";
	return stopReason === "cancelled" ? "stopped" : "idle";
}

const GATEWAY_MODEL_PREFIX = "vercel-ai-gateway/";

// pdev sends `_meta.piAcp.model` as an id or a { provider, modelId } pair.
function resolvedModelOf(raw: unknown): string | undefined {
	const meta = (raw as { _meta?: unknown })._meta;
	const piAcp =
		typeof meta === "object" &&
		meta !== null &&
		typeof (meta as Record<string, unknown>).piAcp === "object"
			? ((meta as Record<string, unknown>).piAcp as Record<string, unknown>)
			: undefined;
	const reported = piAcp?.model;
	const id =
		typeof reported === "string"
			? reported
			: typeof reported === "object" &&
					reported !== null &&
					typeof (reported as Record<string, unknown>).modelId === "string"
				? (reported as Record<string, unknown>).modelId
				: undefined;
	if (typeof id !== "string" || id === "") return undefined;
	return id.startsWith(GATEWAY_MODEL_PREFIX)
		? id.slice(GATEWAY_MODEL_PREFIX.length)
		: id;
}

type AcpStateUpdate = z.infer<typeof acpStateUpdateSchema>;

type AgentError = { code?: number | undefined; data?: unknown };

type V2Turn = {
	priorQuestions: PendingApproval[];
	id: string;
	inserted: boolean;
	idle?: AcpStateUpdate & { seq: number };
};

export type AcpAttachment = ResolvedAttachment;

/** `path` is relative to the session cwd. */
export type AcpStoredImage = { path: string };

export type AcpImageStoreContext = {
	sessionId: string;
	referenceId: string;
	replaying: boolean;
};

const STARTUP_TIMEOUT_MS = 120_000;
const START_OPTIONS_GRACE_MS = 1_000;
const RUNTIME_DEFAULT_ALIAS = "default";
/** Our name for an effort the agent labels differently. */
const EFFORT_LABELS: Readonly<Record<string, string>> = { xhigh: "xHigh" };
// claude-agent-acp reports the default or settings model for the fresh context these plan approvals start, whatever it runs.
const CONTEXT_RESET_OPTION = /^exit-plan-clear-/;
const REQUEST_TIMEOUT_MS = 30_000;
const STDERR_TAIL_CHARS = 4000;
const ASK_MODE_ID = "default";
const PLAN_MODE_ID = "plan";
const FULL_ACCESS_MODE_ID = "bypassPermissions";
const EXIT_PLAN = "exit-plan";
const EXIT_PLAN_CLEAR_AUTO = "exit-plan-clear-auto";
const EXIT_PLAN_AUTO = "exit-plan-auto";
const EXIT_PLAN_BYPASS = "exit-plan-bypass";
const QUESTION_FIELD_ID = "answer";
const SHELL_POLL_MS = 2000;
const JSON_RPC_INVALID_REQUEST = -32600;
const JSON_RPC_INVALID_PARAMS = -32602;
const FULL_ACCESS_MODE = { id: FULL_ACCESS_MODE_ID, label: "Full access" };
const CLIENT_APPROVAL_MODES = [
	{ id: ASK_MODE_ID, label: "Ask for approval" },
	{ id: "auto", label: "Approve for me" },
	FULL_ACCESS_MODE,
];

function sessionMissing(error: unknown): boolean {
	return (
		error instanceof AcpRpcError &&
		(error.code === -32002 ||
			/unknown sessionid|session not found|no conversation found|no rollout found/i.test(
				error.message,
			))
	);
}

type ProviderChange = { from: string; to?: string };

const providerChangeSchema = z.union([
	z
		.object({
			reason: z.literal("model_provider_mismatch"),
			modelProvider: z.string(),
			currentModelProvider: z.string(),
		})
		.transform(({ modelProvider, currentModelProvider }) => ({
			from: modelProvider,
			to: currentModelProvider,
		})),
	z
		.object({
			reason: z.literal("model_provider_not_configured"),
			modelProvider: z.string(),
		})
		.transform(({ modelProvider }) => ({ from: modelProvider })),
]);

function providerChangeOf(error: unknown): ProviderChange | null {
	if (!(error instanceof AcpRpcError)) return null;
	const parsed = providerChangeSchema.safeParse(error.data);
	return parsed.success ? parsed.data : null;
}

function providerChangeNotice({ from, to }: ProviderChange): string {
	const change = to
		? `This chat was on model provider "${from}", and the agent now uses "${to}".`
		: `This chat was on model provider "${from}", which is no longer set up.`;
	return `${change} It continues in a copy of the conversation. The original is unchanged.`;
}

export type AcpAdapterOptions = SpawnAcpOptions & {
	launch?: () => Promise<
		Pick<SpawnAcpOptions, "command" | "args" | "env"> & {
			loginCommand?: string;
		}
	>;
	/** Selected for a new session that asks for no mode, when the agent offers it. */
	defaultModeId?: string;
	/** Selected for a new session that asks for no model or effort, when the agent lists it. */
	defaultModelId?: string;
	defaultEffortId?: string;
	startModelMeta?: (modelId: string) => Record<string, unknown>;
	/**
	 * The mark an agent puts in front of an error it writes as its reply. A turn
	 * that ends by itself with no usage, no tool call and a reply that starts
	 * with the mark has failed.
	 */
	failureReply?: RegExp;
	/**
	 * Plan mode entered from this mode is entered again from Ask. Claude Code
	 * drops its read-only check in plan mode entered from Full access, so every
	 * command that is not read-only asks.
	 */
	replanFromModeId?: string;
	clientApprovalModes?: boolean;
	/**
	 * For an agent with no unrestricted mode. Full access is the first of these
	 * modes that the agent offers, with each permission request approved here.
	 */
	fullAccessOverModeIds?: readonly string[];
	forkAtMessage?: boolean;
	protocolVersion?: number;
	shellPollMs?: number;
	startupTimeoutMs?: number;
	requestTimeoutMs?: number;
	startOptionsGraceMs?: number;
	resolveAttachment?: ResolveAttachment;
	/** Changes an item before it goes into the chat. */
	mapItem?: (item: Item) => Item;
	/** Without it, images the agent sends are dropped. */
	storeImage?: (
		image: AcpImageSource,
		cwd: string,
		context?: AcpImageStoreContext,
	) => AcpStoredImage | null;
	onSpawn?: (pid: number) => void;
	backgroundDetailIntervalMs?: number;
	now?: () => number;
	mintId?: () => string;
	createTransport?(
		options: SpawnAcpOptions,
		handlers: AcpTransportHandlers,
	): AcpTransport;
};

type SubagentRun = {
	item: ToolCall;
	turnId: string;
	stream: SessionStream;
	parentSessionId: string;
	parentTaskId?: string;
	steers: Set<{ echoes: Set<string>; shared: boolean }>;
};

type SubagentControls = {
	canStop: boolean;
	canSteer: boolean;
	canBackground: boolean;
};

const NO_SUBAGENT_CONTROLS: SubagentControls = {
	canStop: false,
	canSteer: false,
	canBackground: false,
};

const TOOL_CALL_STATUS_BY_SUBAGENT_STATUS = {
	running: "running",
	idle: "completed",
	stopped: "canceled",
	failed: "failed",
} as const satisfies Record<SubagentStatus, ToolCall["status"]>;

type PendingApproval = {
	requestId: number | string;
	turnId: string;
	item: ApprovalRequest;
	fieldTypes?: Record<string, string | undefined>;
	selectsOption?: boolean;
	otherOptionId?: string;
};

type AcpSessionModes = NonNullable<
	ReturnType<typeof acpNewSessionResponseSchema.parse>["modes"]
>;

/**
 * Bridges an Agent Client Protocol subprocess (Claude Code / Codex ACP
 * adapters) into the chat runtime. A chat turn maps to one `session/prompt`
 * round trip; ACP `session/update` notifications stream into chat items and
 * deltas; `session/request_permission` becomes an approval item.
 */
const MAIN_AGENT_ACTIVITY = new Set([
	"agent_message_chunk",
	"agent_thought_chunk",
	"agent_message",
	"agent_thought",
	"tool_call",
	"tool_call_update",
	"tool_call_content_chunk",
	"plan",
	"plan_update",
	"notice",
	"compaction_update",
	"compaction_summary_chunk",
]);

type AcpEnumOption = { const: string; title?: string; description?: string };

function enumOptions(
	values: string[] | undefined,
	names?: string[],
): AcpEnumOption[] | undefined {
	return values?.map((value, index) => ({
		const: value,
		title: names?.[index] ?? value,
	}));
}

function webUrl(url: string | undefined): string | null {
	if (!url || !URL.canParse(url)) return null;
	const { protocol } = new URL(url);
	return protocol === "https:" || protocol === "http:" ? url : null;
}

function formField(
	id: string,
	property: AcpElicitationProperty,
	required: boolean,
): FormField {
	const base = {
		id,
		...(property.title ? { title: property.title } : {}),
		...(property._meta ? { noteFor: property._meta.codex.questionId } : {}),
		...(property.description ? { description: property.description } : {}),
		...(required ? { required } : {}),
	};
	if (property.type === "boolean") return { ...base, input: "boolean" };
	const choices: AcpEnumOption[] | undefined =
		property.type === "array"
			? (property.items?.anyOf ?? enumOptions(property.items?.enum))
			: (property.oneOf ?? enumOptions(property.enum, property.enumNames));
	if (!choices) {
		if (property.type === "integer") return { ...base, input: "integer" };
		if (property.type === "number") return { ...base, input: "number" };
		return { ...base, input: "text" };
	}
	return {
		...base,
		input: property.type === "array" ? "multi" : "single",
		options: choices.map((choice) => ({
			value: choice.const,
			label: choice.title ?? choice.const,
			...(choice.description ? { description: choice.description } : {}),
		})),
	};
}

function formContent(
	values: Record<string, string | string[]>,
	fieldTypes: Record<string, string | undefined>,
): Record<string, unknown> {
	const content: Record<string, unknown> = {};
	for (const [id, value] of Object.entries(values)) {
		const type = fieldTypes[id];
		if (Array.isArray(value)) content[id] = value;
		else if (type === "boolean") content[id] = value === "true";
		else if (type === "number" || type === "integer")
			content[id] = Number(value);
		else content[id] = value;
	}
	return content;
}

function replyPrompt(
	form: NonNullable<ApprovalRequest["form"]>,
	values: Extract<Decision, { type: "form" }>["values"],
): string | null {
	const replies = form.fields.flatMap(({ id, title, noteFor }) => {
		const value = values[id];
		const answer = Array.isArray(value)
			? value.map((choice) => `- ${choice.replace(/[\r\n]+/g, " ")}`).join("\n")
			: value?.trim();
		if (!answer) return [];
		const owner = noteFor && form.fields.find((field) => field.id === noteFor);
		const question = owner
			? owner.title || form.message
			: title || form.message;
		return [`> ${question.replace(/[\r\n]+/g, " ")}\n\n${answer}`];
	});
	return replies.join("\n\n") || null;
}

function formErrors(
	values: Record<string, string | string[]>,
	fields: readonly FormField[],
	fieldTypes: Record<string, string | undefined>,
): string[] {
	const errors: string[] = [];
	for (const field of fields) {
		const value = values[field.id];
		const empty =
			value === undefined ||
			(Array.isArray(value) ? value.length === 0 : value.trim() === "");
		if (empty) {
			if (field.required) errors.push(field.id);
			continue;
		}
		const type = fieldTypes[field.id];
		if (type !== "number" && type !== "integer") continue;
		const parsed = Number(value);
		if (
			typeof value !== "string" ||
			!Number.isFinite(parsed) ||
			(type === "integer" && !Number.isInteger(parsed))
		) {
			errors.push(field.id);
		}
	}
	return errors;
}

export class AcpAdapter implements HarnessAdapter {
	private readonly queue = new EventQueue();
	private readonly pendingApprovals = new Map<string, PendingApproval>();
	private readonly main: SessionStream;
	private readonly subagents = new Map<string, SubagentRun>();
	private readonly finishedSubagents = new Set<string>();
	/**
	 * The adapter drops a task's updates once the subagent that started it
	 * finishes, so the task ends with its subagent.
	 */
	private readonly subagentTasks = new Map<string, Set<string>>();
	private readonly backgroundTasks: BackgroundTasks;
	private client: AcpRpcClient | null = null;
	/** Shared by `start` and native discovery so a list never spawns a second agent. */
	private connection: Promise<void> | null = null;
	private sessionId: string | null = null;
	private refused: RefusedWindow = null;
	private lastModel: string | null = null;
	private loadingSessionId: string | null = null;
	private cwd = process.cwd();
	private currentTurn: Turn | null = null;
	private historyTurnId: string | null = null;
	private v2Turn: V2Turn | null = null;
	private awaitingReplyTurn = false;
	private readonly insertions = new Map<string, number>();
	private insertionSeq = 0;
	private lastIdleSeq = 0;
	private lastStartMs = 0;
	/** What `initialize` settled on; v2 features stay dark below it. */
	private negotiatedVersion = 1;
	private agentCapabilities: Record<string, unknown> = {};
	private supportsSteering = false;
	private cycleEnded = false;
	private steeredCyclePending = false;
	private sessionUsage: SessionUsage | undefined;
	private reportedCostUsd: number | undefined;
	private readonly backgroundTaskTurns = new Map<string, string | undefined>();
	/** Async task id of each turn the agent started on its own, to the turn shown for it. */
	private readonly autonomousTurns = new Map<string, string>();
	private readonly goal = new AgentGoal((goal) => this.emitSession({ goal }));
	private threadActivity: ThreadActivity = "idle";
	private stoppingTurnId: string | null = null;
	private lastBackgroundEndMs = Number.NEGATIVE_INFINITY;
	private awaitingBackground = false;
	/** The v2 config option that stands in for v1's session mode, once seen. */
	private modeConfigId: string | null = null;
	private modeId: string | undefined;
	private lockedModeId: string | undefined;
	/** The user picked Full access, which the agent runs as one of `fullAccessOverModeIds`. */
	private fullAccessPicked = false;
	private agentModeIds: readonly string[] = [];
	/** The last mode that the agent took or reported. */
	private settledModeId: string | undefined;
	/** The modes of the requests that have no answer yet, oldest first. */
	private pendingModeIds: string[] = [];
	private replanning = false;
	/** The mode a replan left, while the session stays in the plan mode it entered. */
	private replannedFrom: string | null = null;
	private modeAfterContextReset: string | null = null;
	private readonly selectionsInFlight = new Set<Promise<void>>();
	private pendingStart: { apply: (listed: boolean) => void } | null = null;
	private settleStartSelections: (taken: ChatSelections) => void = () => {};
	private readonly takenStartSelections = new Promise<ChatSelections>(
		(resolve) => {
			this.settleStartSelections = resolve;
		},
	);
	private configOptions: SessionConfigOption[] = [];
	private reportedCommands: AvailableCommand[] | null = null;
	private onCommandsReported: ((commands: AvailableCommand[]) => void) | null =
		null;
	private booleanConfigIds = new Set<string>();
	private unavailableStartModel: string | undefined;
	private turnReply = "";
	private lastReply = "";
	private lastReplyId: string | null = null;
	private turnUsedTools = false;
	private modelSetSinceStart = false;
	private speedPickedSinceStart = false;
	/** The options as the agent last listed them, without a pick it has not answered. */
	private reportedConfigOptions: SessionConfigOption[] = [];
	private modelChangeTimedOut = false;
	/** The agent's toggle for each value of the merged speed option. */
	private speedToggleIds = new Map<string, string>();
	private picksBeforeContextReset: ChatSelections | null = null;
	/** The picks a context reset is setting again; a newer user pick removes its field. */
	private restoringPicks: ChatSelections | null = null;
	private replaying = false;
	private agentName: string | null = null;
	private quietReplay = false;
	private unkeyedImageSequence = 0;
	private queuedPrompts: { content: UserContent[]; turnId?: string }[] = [];
	private resuming = false;
	private readonly stoppedDuringResume: string[] = [];
	/** The session could not open signed out; each prompt fails with this until a restart. */
	private signedOut: TurnError | null = null;
	private disposed = false;
	private dead = false;
	private stderrTail = "";
	private turnStderr = "";
	private loginCommand: string | undefined;
	private customAnswer: string | null = null;
	private heldTurnId: string | null = null;
	private steeringTarget: symbol | null = null;
	private readonly shellPids = new Map<string, number>();
	private shellPoll: ReturnType<typeof setInterval> | null = null;
	/** Claude aborts a running compaction when a steer arrives, so steers wait for these. */
	private readonly compactions = new Set<string>();
	private compactionsSettled: Promise<void> = Promise.resolve();
	private settleCompactions: (() => void) | null = null;

	constructor(private readonly options: AcpAdapterOptions) {
		this.main = new SessionStream({
			idPrefix: "",
			scopeIdsByTurn: true,
			streamUserMessages: false,
			emitItem: (item, turnId) => this.emitItem(item, turnId),
			emitTextDelta: (itemId, append) => this.emitTextDelta(itemId, append),
			attachmentOf: (block, referenceId) =>
				this.attachmentOf(block, referenceId),
			reportedModel: resolvedModelOf,
			defaultModel: () =>
				this.replaying || this.isPdevAgent()
					? undefined
					: this.currentModelLabel(),
			onNotify: (level, text) => {
				if (level === "error" && text) this.emitNotice("error", text);
			},
			nextStartMs: () => this.nextStartMs(),
			now: () => this.now(),
			mintId: () => this.mintId(),
		});
		this.backgroundTasks = new BackgroundTasks(
			(tasks) => {
				const live = new Set(tasks.map((task) => task.id));
				for (const id of this.backgroundTaskTurns.keys()) {
					if (live.has(id)) continue;
					this.backgroundTaskTurns.delete(id);
					this.lastBackgroundEndMs = this.now();
				}
				for (const id of live) {
					if (!this.backgroundTaskTurns.has(id)) {
						this.backgroundTaskTurns.set(id, this.currentTurn?.id);
					}
				}
				this.emitSession({ backgroundTasks: tasks });
				this.syncAwaitingBackground();
			},
			(taskId, detail) =>
				this.emit({
					kind: "delta",
					delta: { type: "background", itemId: taskId, append: detail },
				}),
			options.backgroundDetailIntervalMs,
		);
	}

	async discoverModels(cwd: string): Promise<DiscoveredModels> {
		await this.ensureConnected(cwd);
		if (!this.client) throw new Error("Agent did not connect");
		// ACP exposes models on session/new; no prompt or mode change is sent.
		const response = await this.client.request(
			"session/new",
			{ cwd, mcpServers: [] },
			this.options.startupTimeoutMs ?? STARTUP_TIMEOUT_MS,
		);
		const session = acpNewSessionResponseSchema.parse(response);
		this.sessionId = session.sessionId;
		this.handleConfigOptions(response);
		if (this.configOptions.length === 0) await this.awaitStartOptions({});
		return {
			configOptions: this.configOptions,
			availableModels: session.models?.availableModels,
		};
	}

	discoverCommands(waitMs: number): Promise<AvailableCommand[]> {
		if (this.reportedCommands) return Promise.resolve(this.reportedCommands);
		return new Promise((resolve) => {
			const timer = setTimeout(() => resolve([]), waitMs);
			this.onCommandsReported = (commands) => {
				clearTimeout(timer);
				resolve(commands);
			};
		});
	}

	start(startOptions: HarnessStartOptions): AsyncIterable<AdapterEvent> {
		this.lockedModeId = startOptions.lockedModeId;
		this.cwd = startOptions.cwd;
		this.resuming =
			startOptions.resume !== undefined || startOptions.fork !== undefined;
		void this.bootstrap(startOptions);
		return this.queue.iterable();
	}

	prompt(content: UserContent[]): void {
		if (this.dead || this.disposed) return;
		if (this.signedOut) {
			this.failSignedOutTurn(this.signedOut);
			return;
		}
		if (!this.client || !this.sessionId) {
			const early = !this.resuming && this.queuedPrompts.length === 0;
			this.queuedPrompts.push({
				content,
				turnId: early ? this.openTurn() : undefined,
			});
			return;
		}
		void this.runTurn(content);
	}

	canSteer(): boolean {
		return (
			!this.dead &&
			!this.disposed &&
			(this.supportsSteering || this.v2TurnIsCurrent()) &&
			this.currentTurn?.status === "running" &&
			this.heldTurnId !== this.currentTurn.id &&
			this.steeringTarget !== null
		);
	}

	async steer(content: UserContent[]): Promise<boolean> {
		const client = this.client;
		const sessionId = this.sessionId;
		if (!client || !sessionId || !this.canSteer()) return false;
		const target = this.steeringTarget;
		const prompt = await this.toAcpPrompt(content);
		while (true) {
			if (this.steeringTarget !== target || !this.canSteer()) return false;
			if (this.compactions.size === 0) break;
			await this.compactionsSettled;
		}
		const v2TurnId = this.v2TurnIsCurrent() ? this.v2Turn?.id : undefined;
		if (v2TurnId) {
			const priorQuestions = this.pendingQuestions();
			const response = await client.request("session/prompt", {
				sessionId,
				prompt,
			});
			const parsed = acpPromptResponseSchema.safeParse(response).data;
			if (parsed?.messageId !== undefined && parsed.stopReason === undefined) {
				this.steerInserted(v2TurnId, parsed.messageId, priorQuestions);
				return true;
			}
			return parsed?.stopReason !== undefined;
		}
		const response = await client.request(ACP_STEERING_METHOD, {
			sessionId,
			prompt,
			_meta: { steering: { idleBehavior: "promptRequired" } },
		});
		const outcome = acpSteeringResponseSchema.safeParse(response).data?.outcome;
		if (outcome === "injected") {
			this.steeredCyclePending = true;
			this.cycleEnded = false;
			this.syncAwaitingBackground();
		}
		return outcome === "injected" || outcome === "startedNewTurn";
	}

	cancelTurn(): void {
		if (!this.sessionId && this.resuming && this.queuedPrompts.shift()) {
			const id = this.mintId();
			this.stoppedDuringResume.push(id);
			this.queue.pushInterruptedTurn(id, this.nextStartMs());
			this.emitSession({ status: "starting" });
			return;
		}
		if (this.currentTurn?.status !== "running") return;
		if (this.heldTurnId === this.currentTurn.id) {
			this.heldTurnId = null;
			this.queuedPrompts = this.queuedPrompts.filter((p) => !p.turnId);
			if (this.threadActivity === "working" && this.sessionId)
				this.client?.notify("session/cancel", { sessionId: this.sessionId });
			this.emitTurn({
				...this.currentTurn,
				status: "interrupted",
				completedAtMs: this.now(),
			});
			if (this.sessionId)
				this.emitSession({ status: this.statusAfterApprovals() });
			return;
		}
		if (!this.client || !this.sessionId) return;
		const turnId = this.currentTurn.id;
		this.stoppingTurnId = turnId;
		this.steeringTarget = null;
		const autonomousTask = [...this.autonomousTurns].find(
			([, id]) => id === turnId,
		)?.[0];
		if (autonomousTask && autonomousTask !== GOAL_TURN_TASK_ID)
			void this.stopAutonomousTurn(autonomousTask, turnId);
		else this.client.notify("session/cancel", { sessionId: this.sessionId });
		if (this.cancelPendingApprovals(turnId)) {
			this.emitSession({ status: this.statusAfterApprovals() });
		}
	}

	async controlGoal(action: GoalAction): Promise<boolean> {
		if (!this.client || !this.sessionId || !this.goal.allows(action))
			return false;
		const objective = this.goal.objective;
		// Claude takes a clear as a steer, and a steer aborts a compaction.
		while (action === "clear" && this.compactions.size > 0)
			await this.compactionsSettled;
		if (this.goal.objective !== objective) return false;
		await this.client.request(
			ACP_GOAL_METHOD,
			{ sessionId: this.sessionId, action },
			this.requestTimeoutMs(),
		);
		if (action === "clear" && this.goal.objective === objective)
			this.goal.clear();
		return true;
	}

	private isStopping(): boolean {
		return (
			this.currentTurn?.status === "running" &&
			this.stoppingTurnId === this.currentTurn.id
		);
	}

	/** Codex starts each further turn for a goal by itself, and only its thread status says so. */
	private syncGoalTurn(): void {
		if (this.threadActivity === "working") {
			if (this.goal.active && !this.replaying)
				this.startAutonomousTurn(GOAL_TURN_TASK_ID);
			return;
		}
		if (this.threadActivity === "failed" && !this.isStopping()) {
			const turnId = this.takeGoalTurn();
			if (turnId)
				this.failRefusedTurn(
					turnId,
					this.turnError(new Error("Internal error")),
				);
			return;
		}
		this.endAutonomousTurn(
			GOAL_TURN_TASK_ID,
			this.isStopping() ? "cancelled" : "completed",
		);
	}

	private takeGoalTurn(): string | undefined {
		const turnId = this.autonomousTurns.get(GOAL_TURN_TASK_ID);
		this.autonomousTurns.delete(GOAL_TURN_TASK_ID);
		return turnId === this.currentTurn?.id &&
			this.currentTurn?.status === "running"
			? turnId
			: undefined;
	}

	/** `session/cancel` would also stop the session's background workflows. */
	private async stopAutonomousTurn(
		asyncTaskId: string,
		turnId: string,
	): Promise<void> {
		const client = this.client;
		const sessionId = this.sessionId;
		if (!client || !sessionId) return;
		const response = await client
			.request(
				AIR_ASYNC_TASK_STOP_METHOD,
				{ sessionId, asyncTaskId },
				this.requestTimeoutMs(),
			)
			.catch(() => null);
		if ((response as { stopped?: unknown } | null)?.stopped === true) return;
		if (
			this.autonomousTurns.get(asyncTaskId) === turnId &&
			this.currentTurn?.id === turnId &&
			this.currentTurn.status === "running"
		)
			client.notify("session/cancel", { sessionId });
	}

	respondToApproval(approvalId: string, requested: Decision): void {
		const pending = this.pendingApprovals.get(approvalId);
		if (!pending || !this.client) return;
		const decision: Decision = isUnfitGrant(pending.item, requested)
			? { type: "cancel" }
			: requested;
		if (
			decision.type === "form" &&
			pending.item.form &&
			formErrors(
				decision.values,
				pending.item.form.fields,
				pending.fieldTypes ?? {},
			).length > 0
		) {
			this.emitNotice(
				"error",
				"That answer is missing a required field or has an invalid number, so it was not sent.",
			);
			return;
		}
		this.pendingApprovals.delete(approvalId);
		const outcome = this.approvalOutcome(pending, decision);
		const selected = selectedOptionId(outcome) ?? "";
		if (CONTEXT_RESET_OPTION.test(selected)) {
			this.picksBeforeContextReset = this.modelAndEffort();
		}
		if (
			selected === EXIT_PLAN_CLEAR_AUTO &&
			this.replannedFrom === FULL_ACCESS_MODE_ID
		) {
			this.modeAfterContextReset = FULL_ACCESS_MODE_ID;
		}
		this.client.respond(pending.requestId, outcome);
		this.emitItem(
			{
				...pending.item,
				status: "answered",
				decision,
				completedAtMs: this.now(),
			},
			pending.turnId,
		);
		if (this.currentTurn?.status !== "running") this.sendCustomAnswer();
		this.emitSession({ status: this.statusAfterApprovals() });
	}

	setMode(modeId: string): Promise<boolean> {
		if (this.options.clientApprovalModes) {
			if (!isClientApprovalMode(modeId)) return Promise.resolve(false);
			this.emitSession({ modeId });
			if (autoApproves(modeId)) this.approvePendingPermissions();
			return Promise.resolve(true);
		}
		const previous = this.modeId;
		this.pickMode(modeId);
		this.emitSession({ modeId });
		if (!this.client || !this.sessionId) return Promise.resolve(false);
		if (this.pendingModeIds.length === 0) this.settledModeId = previous;
		this.pendingModeIds.push(modeId);
		const answered = () => {
			this.pendingModeIds.splice(this.pendingModeIds.indexOf(modeId), 1);
		};
		if (this.fullAccessPicked && previous !== PLAN_MODE_ID)
			this.grantPendingPermissions();
		const pending =
			previous && this.replans(previous, modeId)
				? this.replan(previous)
				: this.requestMode(this.agentModeId(modeId));
		this.trackSelection(pending);
		void pending.then(
			() => {
				answered();
				this.settledModeId = modeId;
			},
			(error: Error) => {
				answered();
				if (error instanceof AcpTimeoutError) {
					this.emitNotice("error", unconfirmedSelectionMessage(error));
					return;
				}
				// An earlier request with no answer yet is the pick that stands.
				const restored = this.pendingModeIds.at(-1) ?? this.settledModeId;
				if (restored && this.modeId === modeId) {
					this.pickMode(restored);
					this.emitSession({ modeId: restored });
					if (this.fullAccessPicked && modeId !== PLAN_MODE_ID)
						this.grantPendingPermissions();
				}
				this.emitNotice("error", error.message);
			},
		);
		return pending.then(
			() => true,
			() => false,
		);
	}

	private pickMode(modeId: string): void {
		this.fullAccessPicked =
			this.options.fullAccessOverModeIds !== undefined &&
			modeId === FULL_ACCESS_MODE_ID;
	}

	private fullAccessOverModeId(): string | undefined {
		return this.options.fullAccessOverModeIds?.find((modeId) =>
			this.agentModeIds.includes(modeId),
		);
	}

	private agentModeId(modeId: string): string {
		return this.fullAccessPicked && modeId === FULL_ACCESS_MODE_ID
			? (this.fullAccessOverModeId() ?? modeId)
			: modeId;
	}

	private requestMode(modeId: string): Promise<unknown> {
		if (!this.client || !this.sessionId)
			return Promise.reject(new Error("No agent session"));
		// v2 dropped session/set_mode outright: a mode is a config option there,
		// and `config_option_update` is what told us which one.
		return this.negotiatedVersion >= 2 && this.modeConfigId
			? this.client.request(
					"session/set_config_option",
					{
						sessionId: this.sessionId,
						configId: this.modeConfigId,
						type: "id",
						value: modeId,
					},
					this.requestTimeoutMs(),
				)
			: this.client.request(
					"session/set_mode",
					{ sessionId: this.sessionId, modeId },
					this.requestTimeoutMs(),
				);
	}

	private replans(
		previous: string | undefined,
		next: string | undefined,
	): boolean {
		return (
			previous !== undefined &&
			previous === this.options.replanFromModeId &&
			next === PLAN_MODE_ID
		);
	}

	private async replan(from: string): Promise<unknown> {
		this.replanning = true;
		try {
			await this.requestMode(ASK_MODE_ID);
			try {
				const entered = await this.requestMode(PLAN_MODE_ID);
				this.replannedFrom = from;
				return entered;
			} catch (error) {
				// Left in Ask, every command would ask while the chat shows another mode.
				const restored = await this.requestMode(from).then(
					() => true,
					() => false,
				);
				if (restored) this.emitSession({ modeId: from });
				throw error;
			}
		} finally {
			this.replanning = false;
		}
	}

	/** The agent entered plan mode on its own, as Claude does with EnterPlanMode. */
	private replanAfterAgent(previous: string | undefined): void {
		if (this.replanning || !previous || !this.replans(previous, this.modeId))
			return;
		const pending = this.replan(previous);
		this.trackSelection(pending);
		void pending.catch((error: Error) => {
			this.emitNotice("error", error.message);
		});
	}

	hasConfirmedModel(modelId: string): boolean {
		return (
			!this.unavailableStartModel &&
			!this.modelChangeTimedOut &&
			this.selectionsInFlight.size === 0 &&
			this.reportedConfigOptions.find(
				(option) => selectionCategoryOf(option) === "model",
			)?.currentValue === modelId
		);
	}

	private trackSelection(request: Promise<unknown>): void {
		const settled = request.then(
			() => undefined,
			() => undefined,
		);
		this.selectionsInFlight.add(settled);
		void settled.then(() => this.selectionsInFlight.delete(settled));
	}

	/** An agent may run a prompt before it applies a mode or model it was just sent. */
	private async selectionsApplied(): Promise<void> {
		while (this.selectionsInFlight.size > 0) {
			await Promise.all(this.selectionsInFlight);
		}
	}

	setConfigOption(configId: string, value: string): Promise<boolean> {
		const picked = this.configOptions.find((option) => option.id === configId);
		if (picked && selectionCategoryOf(picked) === "fast")
			this.speedPickedSinceStart = true;
		if (configId === this.modeConfigId) this.pickMode(value);
		return this.requestConfigOption(configId, value);
	}

	/** The agent's own option and value for a pick; the merged speed option stands for its toggles. */
	private agentConfigValue(
		configId: string,
		value: string,
	): { configId: string; value: string } | undefined {
		if (configId !== SPEED_OPTION_ID || this.speedToggleIds.size === 0)
			return { configId, value };
		if (value !== SPEED_OFF) {
			const toggleId = this.speedToggleIds.get(value);
			return toggleId ? { configId: toggleId, value: TOGGLE_ON } : undefined;
		}
		const shown = this.configOptions.find(
			(option) => option.id === configId,
		)?.currentValue;
		// With no tier on, the agent still answers a toggle set to off with its speed.
		const [anyToggleId] = this.speedToggleIds.values();
		const toggleId = this.speedToggleIds.get(shown ?? SPEED_OFF) ?? anyToggleId;
		return toggleId ? { configId: toggleId, value: TOGGLE_OFF } : undefined;
	}

	private requestConfigOption(
		configId: string,
		value: string,
		quiet = false,
	): Promise<boolean> {
		const client = this.client;
		const sessionId = this.sessionId;
		const sent = this.agentConfigValue(configId, value);
		if (!client || !sessionId || !sent) return Promise.resolve(false);
		const previous = this.configOptions;
		const changesModel = previous.some(
			(option) => option.id === configId && option.category === "model",
		);
		const changed = previous.find((option) => option.id === configId);
		const category = changed && selectionCategoryOf(changed);
		const field =
			category === "model"
				? "modelId"
				: category === "thought_level"
					? "effortId"
					: undefined;
		const saved = this.picksBeforeContextReset;
		const savedBefore = field && saved ? saved[field] : undefined;
		if (field && saved) saved[field] = value;
		if (field && this.restoringPicks) delete this.restoringPicks[field];
		const previousModeId =
			configId === this.modeConfigId ? this.modeId : undefined;
		// A value the agent does not list shows only after the agent takes it.
		const listed = changed?.options.some((entry) => entry.id === value);
		if (listed) {
			this.configOptions = previous.map((option) =>
				option.id === configId ? { ...option, currentValue: value } : option,
			);
			this.emitSession({
				configOptions: this.configOptions,
				...(configId === this.modeConfigId ? { modeId: value } : {}),
			});
		}
		const request = client.request(
			"session/set_config_option",
			{
				sessionId,
				configId: sent.configId,
				...(this.booleanConfigIds.has(sent.configId)
					? { type: "boolean", value: sent.value === TOGGLE_ON }
					: {
							value: sent.value,
							...(this.negotiatedVersion >= 2 ? { type: "id" } : {}),
						}),
			},
			this.requestTimeoutMs(),
		);
		this.trackSelection(request);
		request
			.then((response) => this.handleConfigOptions(response))
			.catch((error: Error) => {
				if (error instanceof AcpTimeoutError) {
					if (changesModel) this.modelChangeTimedOut = true;
					this.emitNotice("error", unconfirmedSelectionMessage(error));
					return;
				}
				// Only this pick is undone: other options may have changed since.
				const reported = this.reportedConfigOptions.find(
					(option) => option.id === configId,
				);
				this.configOptions = this.configOptions.map((option) =>
					listed && option.id === configId && option.currentValue === value
						? { ...option, currentValue: reported?.currentValue }
						: option,
				);
				if (previousModeId) this.pickMode(previousModeId);
				this.emitSession({
					configOptions: this.configOptions,
					...(previousModeId ? { modeId: previousModeId } : {}),
				});
				if (
					field &&
					saved &&
					saved === this.picksBeforeContextReset &&
					saved[field] === value
				)
					saved[field] = savedBefore;
				if (!quiet) this.emitNotice("error", error.message);
			});
		return request.then(
			() => {
				// Callers rely on the speed and the mode they get, so a reply that lists another one does not count.
				const reported = this.configOptions.find(
					(option) => option.id === configId,
				);
				if (
					(category === "fast" || category === "mode") &&
					reported?.currentValue !== value
				)
					return false;
				if (changesModel) {
					if (
						listed &&
						reported?.currentValue &&
						reported.currentValue !== value
					)
						return false;
					this.unavailableStartModel = undefined;
					this.modelSetSinceStart = true;
				}
				return true;
			},
			() => false,
		);
	}

	async stopBackgroundTask(taskId: string): Promise<boolean> {
		const shellPid = this.shellPids.get(taskId);
		if (shellPid !== undefined) return stopProcessGroup(shellPid);
		if (!this.client || !this.sessionId) return false;
		const subagentSessionId = this.subagentSessionOf(taskId);
		const run = subagentSessionId && this.subagents.get(subagentSessionId);
		if (subagentSessionId) {
			if (!run || run.item.canStop !== true) return false;
			run.steers.clear();
			this.client.notify("session/cancel", { sessionId: subagentSessionId });
			this.cancelSubagentApprovals(subagentSessionId, run);
			return true;
		}
		if (!this.backgroundTasks.canStop(taskId)) return false;
		const response = await this.client.request(
			AIR_ASYNC_TASK_STOP_METHOD,
			{ sessionId: this.sessionId, asyncTaskId: taskId },
			this.requestTimeoutMs(),
		);
		return (response as { stopped?: unknown } | null)?.stopped === true;
	}

	async steerSubagent(
		taskId: string,
		content: UserContent[],
	): Promise<boolean> {
		const client = this.client;
		const subagentSessionId = this.subagentSessionOf(taskId);
		const run = subagentSessionId && this.subagents.get(subagentSessionId);
		if (!client || !subagentSessionId || !run || run.item.canSteer !== true)
			return false;
		const steer = { echoes: new Set<string>(), shared: run.steers.size > 0 };
		for (const other of run.steers) other.shared = true;
		run.steers.add(steer);
		try {
			const prompt = await this.toAcpPrompt(content);
			if (
				this.disposed ||
				this.dead ||
				this.subagents.get(subagentSessionId) !== run ||
				!run.steers.has(steer) ||
				!run.item.canSteer
			)
				return false;
			await client.request("session/prompt", {
				sessionId: subagentSessionId,
				prompt,
			});
			return true;
		} catch (error) {
			if (
				error instanceof AcpRpcError &&
				error.code === JSON_RPC_INVALID_REQUEST
			)
				return !steer.shared && steer.echoes.size > 0;
			throw error;
		} finally {
			run.steers.delete(steer);
		}
	}

	async backgroundSubagent(taskId: string): Promise<boolean> {
		const client = this.client;
		const subagentSessionId = this.subagentSessionOf(taskId);
		if (
			!client ||
			!subagentSessionId ||
			this.subagents.get(subagentSessionId)?.item.canBackground !== true
		)
			return false;
		try {
			await client.request(
				SUBAGENT_BACKGROUND_METHOD,
				{ sessionId: subagentSessionId },
				this.requestTimeoutMs(),
			);
			return true;
		} catch (error) {
			if (
				error instanceof AcpRpcError &&
				(error.code === JSON_RPC_INVALID_REQUEST ||
					error.code === JSON_RPC_INVALID_PARAMS)
			)
				return false;
			throw error;
		}
	}

	private subagentSessionOf(taskId: string): string | undefined {
		return [...this.subagents].find(([, run]) => run.item.id === taskId)?.[0];
	}

	/** session/fork is unstable but reachable on v1, and both shipped adapters advertise it. */
	canFork(cut?: ForkCut): boolean {
		if (!this.supportsSessionCapability("fork")) return false;
		return !cut || this.options.forkAtMessage === true;
	}

	private async startFork(
		client: AcpRpcClient,
		fork: NonNullable<HarnessStartOptions["fork"]>,
		timeoutMs: number,
	): Promise<{ harnessSessionId: string; quiet?: boolean }> {
		if (!this.canFork(fork.cut)) {
			throw new Error("This agent can't branch a conversation.");
		}
		try {
			const forkId = await this.requestFork(
				client,
				fork.harnessSessionId,
				timeoutMs,
				fork.cut,
			);
			if (!forkId) throw new Error("session/fork returned no session id");
			this.emitSession({ harnessSessionId: forkId });
			return { harnessSessionId: forkId, quiet: fork.quiet };
		} catch (error) {
			throw new Error(
				`Could not branch this conversation. ${failedRequestMessage(error)}`,
			);
		}
	}

	private async requestFork(
		client: AcpRpcClient,
		sessionId: string,
		timeoutMs: number,
		cut?: { upToMessageId: string },
	): Promise<string | null> {
		const response = await client.request(
			"session/fork",
			{
				sessionId,
				cwd: this.cwd,
				mcpServers: [],
				...(cut ? { _meta: airForkPointMeta(cut.upToMessageId) } : {}),
			},
			timeoutMs,
		);
		const parsed = acpNewSessionResponseSchema.safeParse(response);
		return parsed.success ? parsed.data.sessionId : null;
	}

	/** What `initialize` said this agent can do to a session. */
	private supportsSessionCapability(name: string): boolean {
		const caps = this.agentCapabilities.sessionCapabilities;
		return Boolean(
			caps && typeof caps === "object" && name in (caps as object),
		);
	}

	/**
	 * v1 advertises `sessionCapabilities.list` (null means absent). v2 makes
	 * `session/list` a baseline method of any `capabilities.session` object.
	 */
	private supportsSessionList(): boolean {
		const caps = this.agentCapabilities.sessionCapabilities;
		if (caps && typeof caps === "object" && "list" in caps) {
			const list = (caps as { list?: unknown }).list;
			if (list !== undefined && list !== null) return true;
		}
		if (this.negotiatedVersion < 2) return false;
		const session = this.agentCapabilities.session;
		return session !== null && typeof session === "object";
	}

	/**
	 * Lists the agent's own sessions. Initializes when this adapter has not
	 * started, and never sends `session/new`.
	 */
	async discoverSessions(input: {
		cwd: string;
		cursor?: string;
	}): Promise<DiscoverSessionsResult> {
		if (this.disposed) throw new Error("acp adapter is disposed");
		await this.ensureConnected(input.cwd);
		if (this.disposed || !this.client) {
			throw new Error("acp adapter is disposed");
		}
		if (!this.supportsSessionList()) {
			return { supported: false, sessions: [] };
		}
		const response = await this.client.request(
			"session/list",
			{
				cwd: input.cwd,
				...(input.cursor ? { cursor: input.cursor } : {}),
			},
			this.requestTimeoutMs(),
		);
		return listedSessions(response);
	}

	async dispose(): Promise<void> {
		if (this.disposed) return;
		this.disposed = true;
		this.pendingStart?.apply(false);
		this.settleStartSelections({});
		this.stalePendingApprovals();
		this.backgroundTasks.dispose();
		this.endCompactions();
		if (this.shellPoll) clearInterval(this.shellPoll);
		await this.client?.close();
		this.queue.close();
	}

	private ensureConnected(cwd: string): Promise<void> {
		if (!this.connection) {
			this.connection = this.initializeAgent(cwd);
		}
		return this.connection;
	}

	/** Spawns the agent and runs `initialize` only. Does not open a session. */
	private async initializeAgent(cwd: string): Promise<void> {
		const launch = await this.options.launch?.();
		if (this.disposed) return;
		this.loginCommand = launch?.loginCommand;
		const client = new AcpRpcClient({
			createTransport: (handlers) => {
				const transport = (this.options.createTransport ?? spawnAcpTransport)(
					{
						command: launch?.command ?? this.options.command,
						args: launch?.args ?? this.options.args,
						cwd,
						env: launch?.env ?? this.options.env,
					},
					handlers,
				);
				if (transport.pid !== undefined) this.options.onSpawn?.(transport.pid);
				return transport;
			},
			onNotification: (notification) => this.handleNotification(notification),
			onServerRequest: (request) => this.handleServerRequest(request),
			onStderr: (chunk) => {
				this.stderrTail = (this.stderrTail + chunk).slice(-STDERR_TAIL_CHARS);
				this.turnStderr = (this.turnStderr + chunk).slice(-STDERR_TAIL_CHARS);
			},
			onDispatchError: (error, method) =>
				this.emitNotice(
					"error",
					`acp ${method} could not be read: ${error instanceof Error ? error.message : String(error)}`,
				),
			onExit: (code) => this.handleExit(code),
		});
		this.client = client;
		if (this.disposed) {
			await client.close();
			return;
		}

		const protocolVersion =
			this.options.protocolVersion ?? LATEST_PROTOCOL_VERSION;
		const initialized = await client.request(
			"initialize",
			{
				protocolVersion,
				// v2 requires `info` and renamed `clientCapabilities` to
				// `capabilities`, so both names go out and one request serves either
				// side of the bump.
				info: CLIENT_INFO,
				// v2 moved fs and terminal out of client capabilities entirely.
				// Without form elicitation, claude-agent-acp drops AskUserQuestion.
				capabilities: {
					elicitation: { form: {}, url: {} },
					_meta: AIR_CLIENT_META,
				},
				// Do not advertise fs/terminal: the agent falls back to its own
				// Read/Edit/Bash tools, which run headless in the workspace.
				clientCapabilities: clientCapabilitiesFor(protocolVersion),
			},
			this.options.startupTimeoutMs ?? STARTUP_TIMEOUT_MS,
		);
		if (this.disposed) return;

		const negotiated = acpInitializeResponseSchema.safeParse(initialized);
		if (!negotiated.success) return;
		this.negotiatedVersion =
			negotiated.data.protocolVersion ?? this.negotiatedVersion;
		this.agentName =
			negotiated.data.agentInfo?.name ?? negotiated.data.info?.name ?? null;
		this.agentCapabilities =
			negotiated.data.capabilities ?? negotiated.data.agentCapabilities ?? {};
		this.supportsSteering = negotiated.data._meta?.steering?.supported === true;
		this.goal.readCapability(initialized);
	}

	private async bootstrap(startOptions: HarnessStartOptions): Promise<void> {
		this.emitSession({ status: "starting" });
		try {
			await this.ensureConnected(startOptions.cwd);
			if (this.disposed || !this.client) return;
			const client = this.client;
			const startupTimeoutMs =
				this.options.startupTimeoutMs ?? STARTUP_TIMEOUT_MS;
			const _meta = startOptions.modelId
				? this.options.startModelMeta?.(startOptions.modelId)
				: undefined;

			const resume = startOptions.fork
				? await this.startFork(client, startOptions.fork, startupTimeoutMs)
				: startOptions.resume;
			let response: unknown;
			let resumed = false;
			let reopenedSessionId = resume?.harnessSessionId ?? null;
			let forkedFrom: ProviderChange | null = null;
			if (resume) {
				this.replaying = true;
				this.quietReplay = resume.quiet === true;
				this.loadingSessionId = resume.harnessSessionId;
				const resumeMethod =
					this.negotiatedVersion >= 2 ? "session/resume" : "session/load";
				const reopen = (sessionId: string) =>
					client.request(
						resumeMethod,
						{
							sessionId,
							cwd: startOptions.cwd,
							mcpServers: [],
							...(this.negotiatedVersion >= 2
								? { replayFrom: { type: "start" } }
								: {}),
							_meta,
						},
						startupTimeoutMs,
					);
				try {
					response = await reopen(resume.harnessSessionId);
					resumed = true;
				} catch (loadError) {
					console.warn(`[acp] ${resumeMethod} failed`, loadError);
					const providerChange = providerChangeOf(loadError);
					if (providerChange && this.supportsSessionCapability("fork")) {
						try {
							const forkId = await this.requestFork(
								client,
								resume.harnessSessionId,
								startupTimeoutMs,
							);
							if (!forkId)
								throw new Error("session/fork returned no session id");
							reopenedSessionId = forkId;
							this.loadingSessionId = forkId;
							this.emitSession({ harnessSessionId: forkId });
							// A fork replays nothing; loading it replays the copied history.
							response = await reopen(forkId);
						} catch (forkError) {
							throw new Error(
								`Could not reopen this conversation. ${failedRequestMessage(forkError)}`,
							);
						}
						forkedFrom = providerChange;
						resumed = true;
					} else if (
						startOptions.fork ||
						startOptions.resume?.requireHistory ||
						!sessionMissing(loadError)
					) {
						// A session that was started but never prompted has no transcript,
						// so the agent answers "not found". Any other failure keeps the
						// conversation, and a new session would hide it from the agent.
						throw new Error(
							`Could not reopen this conversation. ${failedRequestMessage(loadError)}`,
						);
					} else {
						this.emitNotice(
							"info",
							"No earlier conversation to open, so this is a new one.",
						);
						response = await client.request(
							"session/new",
							{ cwd: startOptions.cwd, mcpServers: [], _meta },
							startupTimeoutMs,
						);
					}
				} finally {
					if (this.quietReplay) {
						this.main.discardOpen();
						this.stoppedDuringResume.length = 0;
					}
					this.replaying = false;
					this.quietReplay = false;
					this.loadingSessionId = null;
					// Nothing follows the replay, so the last item it opened has no
					// later turn to flush it.
					this.main.flush();
					for (const id of this.stoppedDuringResume.splice(0)) {
						const at = this.nextStartMs();
						this.queue.push({
							kind: "turn",
							revision: true,
							turn: {
								id,
								status: "interrupted",
								startedAtMs: at,
								completedAtMs: at,
							},
						});
					}
				}
				if (forkedFrom) {
					this.emitNotice("info", providerChangeNotice(forkedFrom));
				}
			} else {
				response = await client.request(
					"session/new",
					{ cwd: startOptions.cwd, mcpServers: [], _meta },
					startupTimeoutMs,
				);
			}

			// session/load returns null after replaying history via session/update.
			const parsed = acpNewSessionResponseSchema.safeParse(response);
			this.sessionId = parsed.success
				? parsed.data.sessionId
				: reopenedSessionId;

			if (!this.sessionId) {
				this.emitNotice("error", "acp agent returned no session id");
				this.failEarlyTurn("acp agent returned no session id");
				this.stopFailedSession();
				return;
			}

			this.emitSession({
				status: this.statusAfterApprovals(),
				harnessSessionId: this.sessionId,
				...(this.options.clientApprovalModes
					? {
							modeId:
								[this.modeId, this.startModeId(startOptions, resumed)].find(
									isClientApprovalMode,
								) ?? ASK_MODE_ID,
							availableModes: CLIENT_APPROVAL_MODES,
						}
					: {
							...(parsed.success && parsed.data.modes?.currentModeId
								? { modeId: parsed.data.modes.currentModeId }
								: {}),
							...(parsed.success && parsed.data.modes?.availableModes
								? {
										availableModes: parsed.data.modes.availableModes.map(
											(mode) => ({
												id: mode.id,
												label: mode.name,
											}),
										),
									}
								: {}),
						}),
			});
			this.handleConfigOptions(response);
			this.applyStartSelections(
				startOptions,
				parsed.success ? parsed.data.modes : undefined,
				resumed,
			);

			const queued = this.queuedPrompts.splice(0, this.queuedPrompts.length);
			for (const { content, turnId } of queued)
				await this.runTurn(content, { earlyTurnId: turnId });
			this.syncGoalTurn();
		} catch (error) {
			const failure = this.turnError(error);
			if (failure.kind === "auth" && !startOptions.fork) {
				this.signedOut = failure;
				const early = this.takeEarlyTurn();
				if (early) this.failTurn(early.id, failure);
				this.emitSession({ status: this.statusAfterApprovals() });
				if (this.queuedPrompts.splice(0).length > 0 && !early) {
					this.failSignedOutTurn(failure);
				}
				return;
			}
			this.emitNotice("error", this.withStderr(this.authAwareMessage(error)));
			this.failEarlyTurn(error);
			this.stopFailedSession();
		}
	}

	private takeEarlyTurn(): Turn | null {
		const turn = this.currentTurn;
		if (turn?.status !== "running" || turn.id !== this.heldTurnId) return null;
		this.heldTurnId = null;
		return turn;
	}

	private failEarlyTurn(error: unknown): void {
		const turn = this.takeEarlyTurn();
		if (!turn) return;
		this.emitTurn({
			...turn,
			status: "failed",
			error: this.turnError(error),
			completedAtMs: this.now(),
		});
	}

	/**
	 * Codex can start its next goal turn in the instant a queued prompt is on
	 * its way. The session shows the prompt in that turn, so its answer goes there.
	 */
	private joinGoalTurn(): string | undefined {
		const turnId = this.takeGoalTurn();
		if (turnId) this.heldTurnId = turnId;
		return turnId;
	}

	private openTurn(): string {
		const turnId = this.mintId();
		this.emitTurn({
			id: turnId,
			status: "running",
			startedAtMs: this.nextStartMs(),
		});
		this.heldTurnId = turnId;
		return turnId;
	}

	/** An agent can change its own mode; a locked session goes back before it takes a prompt. */
	private async enterMode(modeId: string): Promise<boolean> {
		if (this.modeId === modeId) return true;
		return (await this.setMode(modeId)) && this.modeId === modeId;
	}

	private async runTurn(
		content: UserContent[],
		{
			earlyTurnId,
			answeringQuestion,
		}: { earlyTurnId?: string | undefined; answeringQuestion?: boolean } = {},
	): Promise<void> {
		if (!this.client || !this.sessionId) return;
		this.refused = null;
		const turnId = earlyTurnId ?? this.joinGoalTurn() ?? this.openTurn();
		this.emitSession({ status: this.statusAfterApprovals() });
		await this.selectionsApplied();
		if (this.lockedModeId && !(await this.enterMode(this.lockedModeId))) {
			this.failTurn(turnId, {
				message: "The agent left ask-only mode, so the message was not sent.",
			});
			this.heldTurnId = null;
			return;
		}
		if (this.heldTurnId !== turnId) return;
		if (this.unavailableStartModel) {
			this.failTurn(turnId, {
				kind: "model_unavailable",
				message: this.unavailableStartModel,
			});
			this.heldTurnId = null;
			return;
		}
		const client = this.client;
		const sessionId = this.sessionId;
		if (!client || !sessionId || this.currentTurn?.id !== turnId) return;
		const v2 = this.negotiatedVersion >= 2;
		try {
			const prompt = await this.toAcpPrompt(content, turnId);
			if (this.heldTurnId !== turnId || this.dead || this.disposed) return;
			this.heldTurnId = null;
			this.resetTurnEvidence();
			const priorQuestions = answeringQuestion ? [] : this.pendingQuestions();
			if (v2) this.v2Turn = { id: turnId, inserted: false, priorQuestions };
			const response = await client.request("session/prompt", {
				sessionId,
				prompt,
			});
			const parsed = acpPromptResponseSchema.safeParse(response).data;
			if (
				v2 &&
				parsed?.messageId !== undefined &&
				parsed.stopReason === undefined
			) {
				this.promptInserted(turnId, parsed.messageId);
				return;
			}
			if (this.v2Turn?.id === turnId) this.v2Turn = null;
			const failure =
				parsed?.stopReason === "end_turn" && !parsed.usage
					? this.failureFromReply()
					: undefined;
			if (failure) this.failRefusedTurn(turnId, this.turnError(failure));
			else
				this.finishTurn(
					turnId,
					parsed?.stopReason,
					parsed ? priorQuestions : [],
					parsed?.usage,
				);
		} catch (error) {
			if (this.heldTurnId === turnId) this.heldTurnId = null;
			this.endCompactions();
			if (this.v2Turn?.id === turnId) this.v2Turn = null;
			if (this.dead) return;
			this.failRefusedTurn(
				turnId,
				this.turnError(error),
				error instanceof AcpRpcError ? error : undefined,
			);
		}
	}

	private failureFromReply(): Error | undefined {
		const mark = this.options.failureReply;
		if (!mark || this.turnUsedTools) return undefined;
		const reply = this.turnReply.trim();
		const message = reply.replace(mark, "").trim();
		return message && message !== reply ? new Error(message) : undefined;
	}

	private v2TurnIsCurrent(): boolean {
		return this.v2Turn !== null && this.v2Turn.id === this.currentTurn?.id;
	}

	private insertedAfterLastIdle(messageId: string): boolean {
		const insertedAt = this.insertions.get(messageId);
		this.insertions.delete(messageId);
		return insertedAt === undefined || insertedAt > this.lastIdleSeq;
	}

	private promptInserted(turnId: string, messageId: string): void {
		const turn = this.v2Turn;
		if (turn?.id !== turnId) return;
		turn.inserted = true;
		const idle = turn.idle;
		turn.idle = undefined;
		if (!idle) return;
		const insertedAt = this.insertions.get(messageId);
		this.insertions.delete(messageId);
		if (insertedAt !== undefined && insertedAt > idle.seq) return;
		this.endV2Turn(turn, idle);
	}

	private resetTurnEvidence() {
		this.turnStderr = "";
		this.turnReply = "";
		this.lastReply = "";
		this.lastReplyId = null;
		this.turnUsedTools = false;
	}

	private pendingQuestions(): PendingApproval[] {
		return [...this.pendingApprovals.values()].filter(
			({ item }) => !item.parentItemId && !isBlockingApproval(item),
		);
	}

	private steerInserted(
		turnId: string,
		messageId: string,
		priorQuestions: PendingApproval[],
	): void {
		const insertedAfterLastIdle = this.insertedAfterLastIdle(messageId);
		if (this.v2Turn?.id === turnId || this.currentTurn?.id !== turnId) return;
		if (this.currentTurn.status === "running" || !insertedAfterLastIdle) return;
		this.startInsertedTurn(priorQuestions);
	}

	private startInsertedTurn(priorQuestions: PendingApproval[]): void {
		const id = this.mintId();
		this.resetTurnEvidence();
		this.emitTurn({ id, status: "running", startedAtMs: this.now() });
		this.emitSession({ status: this.statusAfterApprovals() });
		this.v2Turn = { id, inserted: true, priorQuestions };
	}

	private endV2Turn(
		{ id: turnId, priorQuestions }: V2Turn,
		idle: AcpStateUpdate,
	): void {
		this.v2Turn = null;
		if (idle.stopReason === "error")
			this.failRefusedTurn(
				turnId,
				this.turnError(
					idle.error?.message ?? "The agent stopped with an error.",
				),
				idle.error ?? undefined,
			);
		else this.finishTurn(turnId, idle.stopReason ?? undefined, priorQuestions);
	}

	private finishTurn(
		turnId: string,
		stopReason: string | undefined,
		priorQuestions: PendingApproval[],
		usage?: AcpPromptUsage,
	): void {
		const completed = stopReason === "end_turn" || stopReason === undefined;
		if (completed) {
			for (const question of priorQuestions) {
				if (this.pendingApprovals.get(question.item.id) !== question) continue;
				// Codex attributes a normal cancel or decline to the user.
				this.client?.respondWithError(
					question.requestId,
					-32800,
					"Question superseded",
				);
				this.dropCancelledRequest({ requestId: question.requestId });
			}
		}
		this.endCompactions();
		this.picksBeforeContextReset = null;
		this.modeAfterContextReset = null;
		this.main.flush();
		this.emitTurn({
			id: turnId,
			status: stopReason === "cancelled" ? "interrupted" : "completed",
			startedAtMs: this.currentTurn?.startedAtMs ?? this.now(),
			completedAtMs: this.now(),
			...(usage ? { usage: this.turnUsage(usage) } : {}),
		});
		this.goal.turnEnded({
			pursued:
				stopReason === "end_turn" &&
				(usage?.outputTokens ?? 0) > 0 &&
				this.backgroundTaskTurns.size === 0,
		});
		if (stopReason === "refusal")
			this.emitNotice("info", "The agent declined to continue.");
		this.cancelPendingApprovals(turnId, completed);
		this.emitSession({ status: this.statusAfterApprovals() });
		this.sendCustomAnswer();
		this.syncGoalTurn();
	}

	/** A failed turn, reported as a usage limit when the agent refused for usage. */
	private failRefusedTurn(
		turnId: string,
		failure: TurnError,
		error?: AgentError,
	): void {
		const refusalInReply =
			failure.message === "Internal error" &&
			/^You['’]ve hit your usage limit\.(?:\s|$)/i.test(this.lastReply.trim());
		const limit = this.usageLimitFrom(
			refusalInReply ? this.lastReply : failure.message,
			error,
		);
		if (limit) this.emitSession({ usageLimit: limit });
		this.failTurn(
			turnId,
			limit ? { ...failure, kind: "usage_limit" } : failure,
		);
	}

	private failSignedOutTurn(failure: TurnError): void {
		const turnId = this.mintId();
		this.emitTurn({
			id: turnId,
			status: "running",
			startedAtMs: this.nextStartMs(),
		});
		this.failTurn(turnId, failure);
	}

	private failTurn(turnId: string, error: TurnError): void {
		this.endCompactions();
		this.customAnswer = null;
		this.picksBeforeContextReset = null;
		this.modeAfterContextReset = null;
		this.main.flush();
		this.cancelPendingApprovals(turnId);
		this.emitTurn({
			id: turnId,
			status: "failed",
			error,
			startedAtMs: this.currentTurn?.startedAtMs ?? this.now(),
			completedAtMs: this.now(),
		});
		this.emitNotice("error", error.message);
		if (sessionFailureKind(error)) {
			this.stopFailedSession();
			return;
		}
		this.emitSession({ status: this.statusAfterApprovals() });
	}

	private handleNotification({ method, params }: AcpNotification): void {
		if (method === "$/cancel_request") {
			this.dropCancelledRequest(params);
			return;
		}
		if (method !== "session/update") return;
		const outer = acpSessionNotificationSchema.safeParse(params);
		if (!outer.success) return;
		const update = acpSessionUpdateSchema.safeParse(outer.data.update);
		if (!update.success) return;
		const variant = update.data.sessionUpdate;

		// Live, a user message echoes a prompt the runtime already recorded. In a
		// session/load replay it does not: those turns were typed at the CLI and
		// this session has never seen them, so dropping them starts the transcript
		// at the agent's first reply. Each one opens a turn of its own, or the
		// whole replay lands in one group whose order comes down to item id.
		const childSession =
			this.subagents.has(outer.data.sessionId) ||
			this.finishedSubagents.has(outer.data.sessionId);
		if (
			!childSession &&
			(variant === "user_message_chunk" || variant === "user_message")
		) {
			if (!this.replaying) {
				const messageId = messageIdOf(outer.data.update);
				if (
					messageId &&
					this.negotiatedVersion >= 2 &&
					outer.data.sessionId === this.sessionId &&
					!this.insertions.has(messageId)
				)
					this.insertions.set(messageId, ++this.insertionSeq);
				return;
			}
			if (isHiddenUserMessage(outer.data.update)) return;
			if (this.main.openKind() !== "user_message") {
				this.main.flush();
				// emitTurn leaves the history turn as `currentTurn`, which
				// resolveTurnId answers with first — both have to go for the next
				// resolve to mint a fresh turn.
				this.currentTurn = null;
				this.historyTurnId = null;
			}
			this.main.handleUpdate(variant, outer.data.update, this.resolveTurnId());
			return;
		}

		switch (variant) {
			case "async_task_spawned":
				this.handleAsyncTaskSpawned(outer.data.sessionId, outer.data.update);
				return;
			case "async_task_progress":
				this.handleAsyncTaskProgress(outer.data.update);
				return;
			case "async_task_state_update":
				this.handleAsyncTaskState(outer.data.update);
				return;
			case "subagent_spawned":
				this.handleSubagentSpawned(outer.data.update, outer.data.sessionId);
				return;
			case "subagent_state_update":
				this.handleSubagentState(outer.data.update);
				return;
			case "subagent_update":
				this.handleSubagentUpdate(outer.data.update, outer.data.sessionId);
				return;
			case "session_info_update": {
				if (this.isForeignSession(outer.data.sessionId)) return;
				const info = acpSessionInfoUpdateSchema.safeParse(outer.data.update);
				if (info.success && info.data.title)
					this.emitSession({ title: info.data.title });
				this.goal.handleUpdate(outer.data.update, {
					stopping: this.isStopping(),
				});
				this.threadActivity =
					readThreadActivity(outer.data.update) ?? this.threadActivity;
				this.syncGoalTurn();
				return;
			}
		}

		if (this.isForeignSession(outer.data.sessionId) || childSession) {
			this.handleSubagentActivity(
				outer.data.sessionId,
				variant,
				outer.data.update,
			);
			return;
		}

		if (variant === "usage_update") {
			const usage = acpUsageUpdateSchema.safeParse(outer.data.update);
			if (usage.success && usage.data._meta?.["_claude/rateLimit"]) {
				this.refused = refusedWindow(usage.data._meta["_claude/rateLimit"]);
			}
			if (typeof usage.data?._meta?.["_claude/model"] === "string") {
				this.lastModel = usage.data._meta["_claude/model"];
			}
			if (usage.success && usage.data.cost !== undefined) this.main.flush();
			if (
				usage.success &&
				usage.data.cost !== undefined &&
				!this.steeredCyclePending
			) {
				this.cycleEnded = true;
				this.syncAwaitingBackground();
			}
			if (usage.success) this.recordSessionUsage(usage.data);
			return;
		}
		if (MAIN_AGENT_ACTIVITY.has(variant)) {
			this.steeredCyclePending = false;
			if (this.cycleEnded) {
				this.cycleEnded = false;
				this.syncAwaitingBackground();
			}
		}

		if (variant === "agent_message_chunk" || variant === "agent_message") {
			const update = outer.data.update;
			const messageId = messageIdOf(update);
			if (
				(variant === "agent_message" && update.content !== undefined) ||
				this.lastReplyId !== messageId
			) {
				this.lastReplyId = messageId;
				this.lastReply = "";
			}
			if (this.options.failureReply || this.lastReply.length < 1024) {
				const text = replyText(update);
				if (this.options.failureReply) this.turnReply += text;
				this.lastReply += text.slice(0, 1024 - this.lastReply.length);
			}
		}
		if (variant === "tool_call" || variant === "tool_call_update") {
			this.turnUsedTools = true;
			this.lastReply = "";
		}

		switch (variant) {
			case "agent_message_chunk":
			case "agent_thought_chunk":
			case "agent_message":
			case "agent_thought":
			case "tool_call_content_chunk":
			case "plan":
			case "plan_update":
			case "notice":
				this.main.handleUpdate(
					variant,
					outer.data.update,
					this.resolveTurnId(),
				);
				return;
			case "tool_call":
			case "tool_call_update":
				this.handleToolCall(outer.data.update, this.resolveTurnId());
				return;
			case "compaction_update":
			case "compaction_summary_chunk":
				this.handleCompaction(variant, outer.data.update, this.resolveTurnId());
				return;
			case "available_commands_update":
				this.handleAvailableCommands(outer.data.update);
				return;
			case "current_mode_update":
				if (update.data.currentModeId && !this.options.clientApprovalModes) {
					const previous = this.modeId;
					this.emitSession({ modeId: update.data.currentModeId });
					this.settledModeId = this.modeId;
					this.replanAfterAgent(previous);
				}
				return;
			case "config_option_update":
				this.handleConfigOptions(outer.data.update);
				this.restorePicksAfterContextReset();
				this.restoreModeAfterContextReset();
				return;
			case "state_update":
				this.handleStateUpdate(outer.data.update);
				return;
			default:
				return;
		}
	}

	private isForeignSession(sessionId: string): boolean {
		const own = this.sessionId ?? this.loadingSessionId;
		return own !== null && sessionId !== own;
	}

	private handleAvailableCommands(raw: unknown): void {
		const parsed = acpAvailableCommandsUpdateSchema.safeParse(raw);
		if (!parsed.success) return;
		const availableCommands = parsed.data.availableCommands
			// A nameless command has nothing for the menu to invoke.
			.filter((command) => command.name.trim() !== "")
			.map((command) => ({
				name: command.name,
				...(command.description ? { description: command.description } : {}),
				...(command.input?.hint ? { hint: command.input.hint } : {}),
				...commandCategory(command._meta?.command_category),
			}));
		this.reportedCommands = availableCommands;
		this.onCommandsReported?.(availableCommands);
		this.emitSession({ availableCommands });
	}

	private currentModelLabel(): string | undefined {
		const option = this.configOptions.find(
			(entry) => entry.category === "model",
		);
		return option?.options.find((entry) => entry.id === option.currentValue)
			?.label;
	}

	private optionLabel(name: string): string {
		return this.isPdevAgent() ? name.replace(/^pdev\//, "") : name;
	}

	private isPdevAgent(): boolean {
		return this.agentName === "paradev" || this.agentName === "pdev";
	}

	private handleToolCall(raw: unknown, turnId: string): void {
		const parsed = acpToolCallUpdateSchema.safeParse(raw);
		if (!parsed.success) return;
		const update = parsed.data;
		this.main.flush();
		if (
			!this.main.toolCall(update.toolCallId) &&
			!update.title &&
			update.status !== "failed" &&
			isSubagentControlCall(raw)
		)
			return;
		const item = this.main.handleUpdate("tool_call_update", raw, turnId);
		if (!item || this.replaying) return;
		if (!item.mcpServer) this.trackBackgroundShell(item);
		if (this.compactions.has(item.id) || isCompactionCall(raw))
			this.trackCompaction(item.id, item.status === "running");
	}

	private handleCompaction(
		variant: "compaction_update" | "compaction_summary_chunk",
		raw: unknown,
		turnId: string,
	): void {
		const notice = this.main.handleCompaction(variant, raw, turnId);
		if (!notice || this.replaying) return;
		this.trackCompaction(notice.id, notice.completedAtMs === undefined);
	}

	private trackCompaction(itemId: string, running: boolean): void {
		if (!running) {
			this.compactions.delete(itemId);
			if (this.compactions.size === 0) this.endCompactions();
			return;
		}
		if (this.compactions.size === 0) {
			this.compactionsSettled = new Promise((resolve) => {
				this.settleCompactions = resolve;
			});
		}
		this.compactions.add(itemId);
	}

	/** claude-agent-acp leaves an unfinished compaction `in_progress` at the turn's end. */
	private endCompactions(): void {
		if (!this.disposed)
			for (const itemId of this.compactions) this.main.cancelCompaction(itemId);
		this.compactions.clear();
		this.settleCompactions?.();
		this.settleCompactions = null;
	}

	private trackBackgroundShell(item: ToolCall): void {
		const details = piShellDetailsSchema.safeParse(
			(item.rawOutput as { details?: unknown } | undefined)?.details,
		);
		if (!details.success) return;
		const { shellId, status, pid } = details.data;
		if (status !== "running") {
			this.endBackgroundShell(shellId);
			return;
		}
		if (this.backgroundTasks.has(shellId)) return;
		const input = piShellInputSchema.safeParse(item.rawInput);
		this.backgroundTasks.start({
			id: shellId,
			kind: "process",
			name:
				(input.success && (input.data.description || input.data.command)) ||
				shellId,
			canStop: pid !== undefined,
			startedAtMs: this.now(),
		});
		if (pid === undefined) return;
		this.shellPids.set(shellId, pid);
		this.shellPoll ??= setInterval(() => {
			for (const [id, shellPid] of this.shellPids) {
				if (!processAlive(shellPid)) this.endBackgroundShell(id);
			}
		}, this.options.shellPollMs ?? SHELL_POLL_MS);
	}

	private endBackgroundShell(shellId: string): void {
		this.shellPids.delete(shellId);
		this.backgroundTasks.end(shellId);
		if (this.shellPids.size === 0 && this.shellPoll) {
			clearInterval(this.shellPoll);
			this.shellPoll = null;
		}
	}

	private attachmentOf(
		block: AcpContentBlock | undefined,
		referenceId?: string,
	): ItemAttachment | null {
		const source = imageSourceOf(block);
		if (!source) return null;
		const sessionId = this.sessionId ?? this.loadingSessionId;
		const context =
			source.kind === "file" && sessionId
				? {
						sessionId,
						referenceId: referenceId ?? `image:${this.unkeyedImageSequence++}`,
						replaying: this.replaying,
					}
				: undefined;
		let stored: AcpStoredImage | null = null;
		try {
			stored = this.options.storeImage?.(source, this.cwd, context) ?? null;
		} catch (error) {
			console.warn("[acp] could not keep an image the agent sent", error);
		}
		if (!stored) return null;
		const dimensions =
			source.kind === "bytes" ? imageDimensions(source.bytes) : null;
		return {
			type: "image",
			path: stored.path,
			mimeType: source.mimeType,
			...(source.name ? { alt: source.name } : {}),
			...(dimensions ?? {}),
		};
	}

	private handleStateUpdate(raw: unknown): void {
		const parsed = acpStateUpdateSchema.safeParse(raw);
		if (!parsed.success) return;
		if (parsed.data.state === "idle") {
			this.lastIdleSeq = this.insertionSeq;
			const turn = this.v2Turn;
			if (turn && !turn.inserted) {
				turn.idle = { ...parsed.data, seq: this.insertionSeq };
				return;
			}
			if (turn) {
				this.endV2Turn(turn, parsed.data);
				return;
			}
		}
		if (
			parsed.data.state === "requires_action" &&
			this.options.clientApprovalModes
		)
			return;
		if (parsed.data.state === "running" && this.awaitingReplyTurn) {
			this.startInsertedTurn([]);
			return;
		}
		if (parsed.data.state === "running" && this.cycleEnded) {
			this.cycleEnded = false;
			this.syncAwaitingBackground();
		}
		const status = SESSION_STATUS_BY_ACP_STATE[parsed.data.state];
		if (!status) return;
		this.emitSession({
			status:
				this.hasBlockingApproval() ||
				(status === "idle" && this.pendingApprovals.size > 0)
					? "awaiting_input"
					: status,
			...(status === "awaiting_input" && { awaitingOptionalInput: false }),
		});
	}

	/**
	 * A child session the parent spawned. The announcing session ids the
	 * parent: a subagent announcing its own child nests the grandchild under
	 * the subagent's item.
	 */
	private handleSubagentUpdate(raw: unknown, parentSessionId: string): void {
		const parsed = acpSubagentUpdateSchema.safeParse(raw);
		if (!parsed.success) return;
		const { sessionId, title, description, state, capabilities } = parsed.data;
		if (this.finishedSubagents.has(sessionId)) return;
		const meta = parsed.data._meta?.["sh.superset"];
		const controls =
			capabilities === undefined
				? undefined
				: this.subagentControls(capabilities);
		const run = this.subagents.get(sessionId);
		if (!run) {
			this.startSubagent(
				sessionId,
				meta?.name ?? title,
				description,
				parentSessionId,
				{
					toolCallId: meta?.toolCallId,
					...this.subagentControls(capabilities ?? null),
					...(meta?.status ? { subagentStatus: meta.status } : {}),
				},
			);
		} else if (!meta?.status && controls) {
			this.setSubagentItem(run, { ...run.item, ...controls });
			this.backgroundTasks.update(run.item.id, controls);
		}
		if (meta?.status) {
			this.applySubagentStatus(
				sessionId,
				meta.status,
				meta.name,
				controls,
				capabilities,
			);
			return;
		}
		if (
			state &&
			!ACTIVE_SUBAGENT_STATES.has(state.state) &&
			isTerminalAirState(state.state)
		) {
			this.finishSubagent(sessionId, subagentStatusOfEnd(state));
		}
	}

	private subagentControls(
		capabilities: AcpSubagentUpdate["capabilities"],
	): SubagentControls {
		const extension = capabilities?._meta?.["sh.superset"];
		return {
			canStop: capabilities?.cancel != null,
			canSteer: !this.replaying && extension?.prompt != null,
			canBackground: !this.replaying && extension?.background != null,
		};
	}

	private setSubagentItem(run: SubagentRun, item: ToolCall): void {
		const changed = JSON.stringify(item) !== JSON.stringify(run.item);
		run.item = item;
		if (changed) this.emitItem(item, run.turnId);
	}

	private applySubagentStatus(
		sessionId: string,
		status: SubagentStatus,
		name: string | undefined,
		controls: SubagentControls | undefined,
		capabilities: AcpSubagentUpdate["capabilities"],
	): void {
		const run = this.subagents.get(sessionId);
		if (!run) return;
		const title = name ?? run.item.title;
		const item = { ...run.item, ...controls, title };
		if (status === "running") {
			const { completedAtMs: _completedAtMs, ...running } = item;
			this.setSubagentItem(run, {
				...running,
				status: "running",
				subagentStatus: status,
			});
			if (this.backgroundTasks.has(run.item.id))
				this.backgroundTasks.update(run.item.id, {
					name: title,
					subagentStatus: status,
					...this.controlsOf(run.item),
				});
			else this.startSubagentTask(run, this.now());
			return;
		}
		const open =
			(status === "idle" || status === "failed") &&
			!this.replaying &&
			(capabilities === undefined
				? run.item.canSteer === true
				: capabilities?._meta?.["sh.superset"] != null);
		const idleControls = controls
			? {}
			: { canStop: false, canBackground: false };
		this.endSubagent(
			sessionId,
			run,
			{
				...item,
				...(open ? idleControls : NO_SUBAGENT_CONTROLS),
				status: TOOL_CALL_STATUS_BY_SUBAGENT_STATUS[status],
				subagentStatus: status,
				completedAtMs: this.now(),
			},
			open,
		);
	}

	private controlsOf(item: ToolCall): Partial<SubagentControls> {
		return {
			...(item.canStop !== undefined ? { canStop: item.canStop } : {}),
			...(item.canSteer !== undefined ? { canSteer: item.canSteer } : {}),
			...(item.canBackground !== undefined
				? { canBackground: item.canBackground }
				: {}),
		};
	}

	private startSubagentTask(run: SubagentRun, startedAtMs: number): void {
		this.backgroundTasks.start({
			id: run.item.id,
			kind: "subagent",
			name: run.item.title,
			canStop: run.item.canStop ?? false,
			...this.controlsOf(run.item),
			...(run.item.subagentStatus
				? { subagentStatus: run.item.subagentStatus }
				: {}),
			startedAtMs,
			...(run.parentTaskId ? { parentId: run.parentTaskId } : {}),
		});
	}

	private endSubagentTasks(sessionId: string): void {
		for (const taskId of this.subagentTasks.get(sessionId) ?? [])
			this.backgroundTasks.end(taskId);
		this.subagentTasks.delete(sessionId);
	}

	private handleSubagentSpawned(raw: unknown, parentSessionId: string): void {
		const parsed = airSubagentSpawnedSchema.safeParse(raw);
		if (!parsed.success) return;
		const { subagentSessionId, name, task } = parsed.data;
		if (
			this.subagents.has(subagentSessionId) ||
			this.finishedSubagents.has(subagentSessionId)
		)
			return;
		this.startSubagent(subagentSessionId, name, task, parentSessionId);
	}

	private handleSubagentState(raw: unknown): void {
		const parsed = airSubagentStateSchema.safeParse(raw);
		if (!parsed.success || !isTerminalAirState(parsed.data.state)) return;
		const { subagentSessionId } = parsed.data;
		this.finishSubagent(subagentSessionId, subagentStatusOfEnd(parsed.data));
	}

	private startSubagent(
		sessionId: string,
		name: string | null | undefined,
		task: string | null | undefined,
		parentSessionId: string,
		rfd?: {
			toolCallId?: string;
			canStop: boolean;
			canSteer: boolean;
			canBackground: boolean;
			subagentStatus?: SubagentStatus;
		},
	): void {
		const parent = this.subagents.get(parentSessionId);
		(parent?.stream ?? this.main).flush();
		const title = name || task || "";
		const startedAtMs = this.nextStartMs();
		const toolCallId = rfd?.toolCallId;
		const parentItemId = !toolCallId
			? parent?.item.id
			: parent
				? parent.stream.toolItemId(toolCallId)
				: this.isForeignSession(parentSessionId)
					? undefined
					: toolCallId;
		const item: ToolCall = {
			id: `subagent:${sessionId}`,
			kind: "tool_call",
			title,
			toolKind: "think",
			toolName: "subagent",
			status: "running",
			content: task ? [{ type: "text", text: task }] : [],
			startedAtMs,
			subagent: true,
			...(rfd
				? {
						canStop: rfd.canStop,
						canSteer: rfd.canSteer,
						canBackground: rfd.canBackground,
					}
				: {}),
			...(rfd?.subagentStatus ? { subagentStatus: rfd.subagentStatus } : {}),
			...(parentItemId ? { parentItemId } : {}),
		};
		const turnId = this.resolveTurnId();
		const stream = new SessionStream({
			idPrefix: `sub:${sessionId}:`,
			scopeIdsByTurn: false,
			parentItemId: item.id,
			streamUserMessages: true,
			emitItem: (child, childTurnId) => this.emitItem(child, childTurnId),
			emitTextDelta: (itemId, append) =>
				this.emitTextDelta(itemId, append, item.id),
			attachmentOf: (block, referenceId) =>
				this.attachmentOf(
					block,
					referenceId ? `sub:${sessionId}:${referenceId}` : undefined,
				),
			nextStartMs: () => this.nextStartMs(),
			now: () => this.now(),
			mintId: () => this.mintId(),
		});
		const run: SubagentRun = {
			item,
			turnId,
			stream,
			parentSessionId,
			...(parent ? { parentTaskId: parent.item.id } : {}),
			steers: new Set(),
		};
		this.subagents.set(sessionId, run);
		this.emitItem(item, turnId);
		this.startSubagentTask(run, startedAtMs);
	}

	private finishSubagent(sessionId: string, status: SubagentStatus): void {
		const run = this.subagents.get(sessionId);
		if (!run) return;
		const item = {
			...run.item,
			...(run.item.canSteer === undefined ? {} : NO_SUBAGENT_CONTROLS),
		};
		this.endSubagent(
			sessionId,
			run,
			run.item.subagentStatus === "idle"
				? item
				: {
						...item,
						status: TOOL_CALL_STATUS_BY_SUBAGENT_STATUS[status],
						...(run.item.subagentStatus ? { subagentStatus: status } : {}),
						completedAtMs: this.now(),
					},
		);
	}

	private endSubagent(
		sessionId: string,
		run: SubagentRun,
		item: ToolCall,
		open = false,
	): void {
		run.stream.flush();
		run.stream.cancelCompactions();
		this.cancelSubagentApprovals(sessionId, run);
		this.endSubagentTasks(sessionId);
		this.backgroundTasks.end(run.item.id);
		if (!open) {
			this.subagents.delete(sessionId);
			this.finishedSubagents.add(sessionId);
		}
		this.setSubagentItem(run, item);
	}

	private handleSubagentActivity(
		sessionId: string,
		variant: string,
		raw: unknown,
	): void {
		const run = this.subagents.get(sessionId);
		if (!run) return;
		if (variant === "session_message" || variant === "session_message_chunk") {
			this.handleSessionMessage(run, sessionId, variant, raw);
			return;
		}
		const echo = messageIdOf(raw);
		if (
			echo &&
			(variant === "user_message" || variant === "user_message_chunk")
		)
			for (const steer of run.steers) steer.echoes.add(echo);
		run.stream.handleUpdate(variant, raw, run.turnId);
		if (variant !== "tool_call" && variant !== "tool_call_update") return;
		const update = acpToolCallUpdateSchema.safeParse(raw);
		if (update.success && update.data.title) {
			this.backgroundTasks.update(run.item.id, { detail: update.data.title });
		}
	}

	private handleSessionMessage(
		run: SubagentRun,
		childSessionId: string,
		variant: "session_message" | "session_message_chunk",
		raw: unknown,
	): void {
		const parsed = (
			variant === "session_message"
				? acpSessionMessageSchema
				: acpSessionMessageChunkSchema
		).safeParse(raw);
		if (
			!parsed.success ||
			parsed.data.recipientSessionId !== childSessionId ||
			parsed.data.senderSessionId === childSessionId
		)
			return;
		const childVariant =
			variant === "session_message" ? "user_message" : "user_message_chunk";
		if (parsed.data.senderSessionId === run.parentSessionId)
			run.stream.handleParentMessage(childVariant, parsed.data, run.turnId);
		else run.stream.handleUpdate(childVariant, parsed.data, run.turnId);
	}

	private handleAsyncTaskSpawned(sessionId: string, raw: unknown): void {
		const parsed = airAsyncTaskSpawnedSchema.safeParse(raw);
		if (!parsed.success) return;
		const { asyncTaskId, name, description, canStop, taskType } = parsed.data;
		if (taskType === AIR_AUTONOMOUS_TURN_TASK_TYPE) {
			if (sessionId === this.sessionId) this.startAutonomousTurn(asyncTaskId);
			return;
		}
		if (this.finishedSubagents.has(sessionId)) return;
		const owner = this.subagents.get(sessionId);
		if (owner) {
			const tasks = this.subagentTasks.get(sessionId) ?? new Set<string>();
			this.subagentTasks.set(sessionId, tasks.add(asyncTaskId));
		}
		this.backgroundTasks.start({
			id: asyncTaskId,
			kind: "process",
			name: name || description || "",
			canStop: canStop ?? false,
			startedAtMs: this.now(),
			...(owner ? { parentId: owner.item.id } : {}),
		});
	}

	private handleAsyncTaskProgress(raw: unknown): void {
		const parsed = airAsyncTaskProgressSchema.safeParse(raw);
		if (!parsed.success) return;
		const { asyncTaskId, summary } = parsed.data;
		if (summary) this.backgroundTasks.update(asyncTaskId, { detail: summary });
	}

	private handleAsyncTaskState(raw: unknown): void {
		const parsed = airAsyncTaskStateSchema.safeParse(raw);
		if (!parsed.success || !isTerminalAirState(parsed.data.state)) return;
		const { asyncTaskId, state } = parsed.data;
		if (this.autonomousTurns.has(asyncTaskId)) {
			this.endAutonomousTurn(asyncTaskId, state);
			return;
		}
		this.backgroundTasks.end(asyncTaskId);
	}

	/**
	 * A turn the agent starts after its answer, such as the reply to a
	 * finished background subagent, reopens the latest turn, so the reply
	 * reads as part of it and the turn's clock stays its last line.
	 */
	private startAutonomousTurn(asyncTaskId: string): void {
		const latest = this.currentTurn;
		if (latest?.status === "running") return;
		if (!latest || !this.continuesBackgroundWork(latest)) {
			const turnId = this.mintId();
			this.autonomousTurns.set(asyncTaskId, turnId);
			this.emitTurn({
				id: turnId,
				status: "running",
				startedAtMs: this.nextStartMs(),
			});
		} else {
			const { completedAtMs: _completedAtMs, ...reopened } = latest;
			this.lastBackgroundEndMs = Number.NEGATIVE_INFINITY;
			this.autonomousTurns.set(asyncTaskId, latest.id);
			this.emitTurn({ ...reopened, status: "running" });
		}
		this.emitSession({ status: this.statusAfterApprovals() });
	}

	/**
	 * Only a reply to background work continues the turn. A stopped or failed
	 * turn keeps its ending, and a scheduled wakeup gets a turn of its own.
	 */
	private continuesBackgroundWork(turn: Turn): boolean {
		return (
			turn.status === "completed" &&
			(this.backgroundTaskTurns.size > 0 ||
				this.lastBackgroundEndMs >= turn.startedAtMs)
		);
	}

	private endAutonomousTurn(asyncTaskId: string, state: string): void {
		const turnId = this.autonomousTurns.get(asyncTaskId);
		this.autonomousTurns.delete(asyncTaskId);
		const turn = this.currentTurn;
		if (!turnId || turn?.id !== turnId || turn.status !== "running") return;
		this.endCompactions();
		this.main.flush();
		this.emitTurn({
			...turn,
			status: state === "cancelled" ? "interrupted" : "completed",
			completedAtMs: this.now(),
		});
		this.goal.turnEnded({
			pursued: state === "completed" && this.backgroundTaskTurns.size === 0,
		});
		this.emitSession({ status: this.statusAfterApprovals() });
		this.sendCustomAnswer();
	}

	/** Clients get the agent's speed toggles as one option, with a value for each tier. */
	private mergeSpeedToggles(
		options: SessionConfigOption[],
	): SessionConfigOption[] {
		const toggles = options.filter(
			(option) => option.category === SPEED_CATEGORY && isToggleOption(option),
		);
		const tierOf = (toggle: SessionConfigOption) =>
			SPEED_VALUE_OF_TOGGLE[toggle.id] ?? toggle.id;
		this.speedToggleIds = new Map(
			toggles.map((toggle) => [tierOf(toggle), toggle.id]),
		);
		const first = toggles[0];
		if (!first) return options;
		const active = toggles.find((toggle) => toggle.currentValue === TOGGLE_ON);
		const speed: SessionConfigOption = {
			id: SPEED_OPTION_ID,
			label: "Speed",
			category: SPEED_CATEGORY,
			currentValue: active ? tierOf(active) : SPEED_OFF,
			options: [
				{ id: SPEED_OFF, label: "Off" },
				...toggles.map((toggle) => ({
					id: tierOf(toggle),
					label: toggle.label,
				})),
			],
		};
		return options.flatMap((option) =>
			option === first ? [speed] : toggles.includes(option) ? [] : [option],
		);
	}

	private handleConfigOptions(raw: unknown): void {
		const parsed = acpConfigOptionUpdateSchema.safeParse(raw);
		if (!parsed.success) return;
		this.booleanConfigIds = new Set();
		const listed = parsed.data.configOptions.flatMap((option) => {
			const id = option.configId ?? option.id;
			if (!id || id === AGENT_PERSONA_CONFIG_ID) return [];
			if (option.type === "boolean") {
				if (id !== FAST_CONFIG_ID && option.category !== SPEED_CATEGORY)
					return [];
				this.booleanConfigIds.add(id);
				return [
					{
						id,
						label: this.optionLabel(option.name),
						...(option.category ? { category: option.category } : {}),
						currentValue: option.currentValue === true ? TOGGLE_ON : TOGGLE_OFF,
						options: [
							{ id: TOGGLE_ON, label: "On" },
							{ id: TOGGLE_OFF, label: "Off" },
						],
					},
				];
			}
			if (option.type && option.type !== "select") return [];
			const hidesAlias =
				option.category === "model" || option.category === "thought_level";
			return [
				{
					id,
					label: this.optionLabel(option.name),
					...(option.category ? { category: option.category } : {}),
					...(typeof option.currentValue === "string"
						? { currentValue: option.currentValue }
						: {}),
					options: flattenSelectOptions(option.options ?? [], (name) =>
						this.optionLabel(name),
					)
						.filter(
							(entry) => !(hidesAlias && entry.id === RUNTIME_DEFAULT_ALIAS),
						)
						.map((entry) =>
							option.category === "thought_level"
								? { ...entry, label: EFFORT_LABELS[entry.id] ?? entry.label }
								: entry,
						),
				},
			];
		});
		this.configOptions = this.mergeSpeedToggles(listed);
		this.reportedConfigOptions = this.configOptions;
		this.modelChangeTimedOut = false;
		const mode = this.options.clientApprovalModes
			? undefined
			: this.configOptions.find((option) => option.category === "mode");
		if (mode) this.modeConfigId = mode.id;
		const previousModeId = this.modeId;
		this.emitSession({
			configOptions: this.configOptions,
			...(mode?.currentValue ? { modeId: mode.currentValue } : {}),
			...(mode?.options.length
				? {
						availableModes: mode.options.map((option) => ({
							id: option.id,
							label: option.label,
						})),
					}
				: {}),
		});
		if (mode?.currentValue) this.settledModeId = this.modeId;
		this.replanAfterAgent(previousModeId);
		if (this.pendingStart && this.configOptions.length > 0) {
			this.pendingStart.apply(true);
		}
	}

	private modelAndEffort(): ChatSelections {
		const current = (category: SelectionCategory) =>
			this.configOptions.find(
				(option) => selectionCategoryOf(option) === category,
			)?.currentValue;
		const modelId = current("model");
		const effortId = current("thought_level");
		return {
			...(modelId ? { modelId } : {}),
			...(effortId ? { effortId } : {}),
		};
	}

	private restorePicksAfterContextReset(): void {
		const picks = this.picksBeforeContextReset;
		if (!picks) return;
		this.picksBeforeContextReset = null;
		const now = this.modelAndEffort();
		if (now.modelId === picks.modelId && now.effortId === picks.effortId)
			return;
		this.restoringPicks = picks;
		void this.applyConfigSelections(picks).finally(() => {
			if (this.restoringPicks === picks) this.restoringPicks = null;
		});
	}

	private restoreModeAfterContextReset(): void {
		const modeId = this.modeAfterContextReset;
		if (!modeId) return;
		this.modeAfterContextReset = null;
		if (this.modeId === modeId) return;
		this.emitSession({ modeId });
		const pending = this.requestMode(modeId);
		this.trackSelection(pending);
		void pending.catch((error: Error) => {
			this.emitNotice("error", error.message);
		});
	}

	private startModeId(
		startOptions: HarnessStartOptions,
		resumed: boolean,
	): string | undefined {
		if (startOptions.modeId === AGENT_DEFAULT_MODE) return undefined;
		if (startOptions.modeId) return startOptions.modeId;
		return resumed ? undefined : this.options.defaultModeId;
	}

	/**
	 * Resolves to the value the agent took, or undefined when it took none.
	 * A named model or effort the agent does not list goes to it unchanged.
	 */
	private applyStartSelection(
		category: SelectionCategory,
		wanted: string | undefined,
		named = true,
	): Promise<string | undefined> {
		const current = () =>
			this.configOptions.find(
				(entry) => selectionCategoryOf(entry) === category,
			);
		const option = current();
		if (!wanted || !option) return Promise.resolve(undefined);
		const listed = option.options.some((entry) => entry.id === wanted);
		if (listed) {
			if (option.currentValue === wanted) return Promise.resolve(wanted);
			return this.requestConfigOption(option.id, wanted).then((taken) =>
				taken ? wanted : undefined,
			);
		}
		if (!named || category === "mode" || category === "fast")
			return Promise.resolve(undefined);
		return this.requestConfigOption(option.id, wanted, true).then((taken) => {
			if (!taken) return undefined;
			const reported = current();
			return reported !== option && reported?.currentValue
				? reported.currentValue
				: wanted;
		});
	}

	private applyConfigSelections(
		wanted: ChatSelections,
		defaults: Pick<ChatSelections, "modelId" | "effortId"> = {},
	): Promise<ChatSelections> {
		const model = wanted.modelId
			? this.applyStartSelection("model", wanted.modelId)
			: this.applyStartSelection("model", defaults.modelId, false);
		// The effort levels on offer belong to the model, so they are only known once it is set.
		// `wanted` is read late: a pick made meanwhile removes its field.
		const effort = model.then((modelId) => {
			// A refused model leaves the agent on its own, so only our default effort fits.
			const refused = Boolean(wanted.modelId) && !modelId;
			const effortId = refused
				? defaults.effortId
				: (wanted.effortId ?? defaults.effortId);
			return effortId
				? this.applyStartSelection(
						"thought_level",
						effortId,
						!refused && Boolean(wanted.effortId),
					)
				: undefined;
		});
		this.trackSelection(effort);
		// The speed tiers on offer belong to the model too. A speed the user picked meanwhile stays.
		const fast = wanted.fast
			? model.then((modelId) =>
					(modelId || !wanted.modelId) && !this.speedPickedSinceStart
						? this.applyStartSelection("fast", wanted.fast)
						: undefined,
				)
			: Promise.resolve(undefined);
		if (wanted.fast) this.trackSelection(fast);
		const mode = this.applyStartSelection("mode", wanted.modeId);
		return Promise.all([model, effort, mode, fast]).then(
			([modelId, effortId, modeId, fastTaken]) => ({
				...(modelId ? { modelId } : {}),
				...(effortId ? { effortId } : {}),
				...(modeId ? { modeId } : {}),
				...(fastTaken ? { fast: fastTaken } : {}),
			}),
		);
	}

	/** An agent may list its options after `session/new`; the first prompt waits a moment for them. */
	private awaitStartOptions(
		wanted: ChatSelections,
		defaults: Pick<ChatSelections, "modelId" | "effortId"> = {},
	): Promise<ChatSelections> {
		const taken = new Promise<ChatSelections>((resolve) => {
			const timer = setTimeout(
				() => this.pendingStart?.apply(false),
				this.options.startOptionsGraceMs ?? START_OPTIONS_GRACE_MS,
			);
			this.pendingStart = {
				apply: (listed) => {
					clearTimeout(timer);
					this.pendingStart = null;
					resolve(listed ? this.applyConfigSelections(wanted, defaults) : {});
				},
			};
		});
		this.trackSelection(taken);
		return taken;
	}

	private applyStartSelections(
		startOptions: HarnessStartOptions,
		sessionModes: AcpSessionModes | undefined,
		resumed: boolean,
	): void {
		const pickedModeId = this.startModeId(startOptions, resumed);
		if (pickedModeId) this.pickMode(pickedModeId);
		const modeId = pickedModeId && this.agentModeId(pickedModeId);
		const fullAccess = this.fullAccessPicked;
		// The agent may already be in the mode that Full access runs as.
		if (fullAccess && this.modeId === modeId) this.emitSession({ modeId });
		const defaults = resumed
			? {}
			: {
					modelId: this.options.defaultModelId,
					effortId: this.options.defaultEffortId,
				};
		const wanted: ChatSelections = {
			...(startOptions.modelId ? { modelId: startOptions.modelId } : {}),
			...(startOptions.effortId ? { effortId: startOptions.effortId } : {}),
			...(startOptions.fast ? { fast: startOptions.fast } : {}),
			...(modeId && !this.options.clientApprovalModes ? { modeId } : {}),
		};
		const configured: Promise<ChatSelections> =
			this.configOptions.length > 0
				? this.applyConfigSelections(wanted, defaults)
				: Object.keys(wanted).length > 0
					? this.awaitStartOptions(wanted, defaults)
					: Promise.resolve({});
		this.modelSetSinceStart = false;
		this.speedPickedSinceStart = false;
		const confirmed = configured.then((taken) => {
			if (!this.modelSetSinceStart)
				this.unavailableStartModel =
					startOptions.modelId && !taken.modelId
						? startOptions.modelId
						: undefined;
			return taken;
		});
		this.trackSelection(confirmed);
		let sessionMode: Promise<string | undefined> = Promise.resolve(
			this.options.clientApprovalModes && modeId && isClientApprovalMode(modeId)
				? modeId
				: undefined,
		);
		if (
			modeId &&
			!this.modeConfigId &&
			sessionModes?.currentModeId === modeId
		) {
			sessionMode = Promise.resolve(pickedModeId);
		} else if (
			pickedModeId &&
			modeId &&
			!this.modeConfigId &&
			sessionModes?.availableModes?.some((mode) => mode.id === modeId)
		) {
			sessionMode = this.setMode(pickedModeId).then((taken) =>
				taken ? pickedModeId : undefined,
			);
		}
		void Promise.all([confirmed, sessionMode]).then(([taken, takenMode]) => {
			if (wanted.effortId && !taken.effortId)
				console.warn(
					`[acp] the agent did not take reasoning effort "${wanted.effortId}"; it runs at its default`,
				);
			const takenModeId =
				takenMode ??
				(fullAccess && taken.modeId === modeId ? pickedModeId : taken.modeId);
			this.settleStartSelections({
				...taken,
				...(takenModeId ? { modeId: takenModeId } : {}),
			});
		});
	}

	/** The start model, effort and mode the agent took. */
	startSelections(): Promise<ChatSelections> {
		return this.takenStartSelections;
	}

	private handleServerRequest(request: AcpServerRequest): void {
		if (request.method === "elicitation/create") {
			this.handleElicitation(request);
			return;
		}
		if (request.method !== "session/request_permission") {
			this.client?.respondWithError(
				request.id,
				-32601,
				`unsupported: ${request.method}`,
			);
			return;
		}
		const parsed = acpRequestPermissionParamsSchema.safeParse(request.params);
		if (!parsed.success) {
			this.client?.respondWithError(
				request.id,
				-32602,
				"invalid permission request",
			);
			return;
		}
		const offersAllow = parsed.data.options.some((option) =>
			/^allow\b/i.test(option.name),
		);
		const options = this.planExitOptions(parsed.data.options).map(
			({ optionId, name, kind: declared }): ApprovalOption => {
				const kind = this.options.clientApprovalModes
					? kindFromLabel(name)
					: declared;
				return {
					optionId,
					label: name,
					...(isApprovalOptionKind(kind) ? { kind } : {}),
				};
			},
		);
		const title =
			parsed.data.title ??
			parsed.data.toolCall?.title ??
			parsed.data.subject?.toolCall?.title ??
			"Permission required";
		const description = parsed.data.description;
		const toolCall = parsed.data.toolCall;
		const { content: detail } = mapToolBody(
			toolCall?.content ?? [],
			toolCall?.toolCallId ?? "",
			() => null,
		);
		if (
			description &&
			description !== title &&
			!detail.some(
				(entry) => entry.type === "text" && entry.text === description,
			)
		)
			detail.unshift({ type: "text", text: description });
		const plan = planOfInput(toolCall?.rawInput);
		if (plan && !detail.length) detail.push({ type: "text", text: plan });
		const reason = airPermissionReason(request.params);
		const asking = [...this.main.allToolCalls()].some(
			(call) => call.status === "running" && call.title === "ask_user_question",
		);
		const permission = !asking && offersAllow && /^allow\b/i.test(title);
		const once = pickApprovalOption(options, "accept");
		if (
			this.options.clientApprovalModes &&
			permission &&
			once &&
			autoApproves(this.modeId)
		) {
			this.client?.respond(request.id, {
				outcome: { outcome: "selected", optionId: once.optionId },
			});
			return;
		}
		const granted =
			this.fullAccessPicked && this.modeId === FULL_ACCESS_MODE_ID
				? grantOptionId(options)
				: undefined;
		if (granted) {
			this.client?.respond(request.id, {
				outcome: { outcome: "selected", optionId: granted },
			});
			return;
		}
		const question = this.options.clientApprovalModes === true && !permission;
		const other = parsed.data.options.find((option) =>
			/^other\b/i.test(option.name),
		);
		const choices = parsed.data.options.filter((option) => option !== other);
		const headed = title.match(/^([^:\n]{1,40}):\s+([\s\S]+)$/);
		const header = headed?.[1];
		const questionText = headed?.[2] ?? title;
		const turnId = this.resolveTurnId();
		const placement = this.approvalPlacement(
			parsed.data.sessionId,
			parsed.data.toolCall?.toolCallId,
		);
		const targetApprovalId = `approval:${placement.targetItemId ?? this.mintId()}`;
		const approvalId = this.pendingApprovals.has(targetApprovalId)
			? `${targetApprovalId}:${this.mintId()}`
			: targetApprovalId;
		const item: ApprovalRequest = {
			id: approvalId,
			kind: "approval_request",
			...placement,
			title,
			...(detail.length ? { detail } : {}),
			...(reason ? { reason } : {}),
			status: "pending",
			startedAtMs: this.nextStartMs(),
			...(question
				? {
						form: {
							message: questionText,
							fields: [
								{
									id: QUESTION_FIELD_ID,
									...(header ? { title: header } : {}),
									input: "single" as const,
									options: choices.map((option) => ({
										value: option.optionId,
										label: option.name,
									})),
								},
								...(other
									? [
											{
												id: `${QUESTION_FIELD_ID}_custom`,
												title: "Other",
												description: "Type your own answer (optional).",
												input: "text" as const,
											},
										]
									: []),
							],
						},
					}
				: { options }),
		};
		this.raiseApproval({
			requestId: request.id,
			turnId,
			item,
			...(question ? { selectsOption: true } : {}),
			...(question && other ? { otherOptionId: other.optionId } : {}),
		});
	}

	/** After a replan the agent thinks the plan began in Ask and leads with auto;
	 * offer what it offers from Full access, as the clear option returns there. */
	private planExitOptions<
		T extends { optionId: string; name: string; kind?: string | null },
	>(options: T[]): T[] {
		if (
			this.lockedModeId &&
			options.some((option) => option.optionId.startsWith(EXIT_PLAN))
		)
			return options.filter(
				(option) =>
					!option.optionId.startsWith(EXIT_PLAN) &&
					!option.kind?.startsWith("allow"),
			);
		if (this.replannedFrom !== FULL_ACCESS_MODE_ID) return options;
		const auto = options.findIndex((o) => o.optionId === EXIT_PLAN_AUTO);
		const bypass = options.findIndex((o) => o.optionId === EXIT_PLAN_BYPASS);
		return options.map((option, index) => {
			if (auto >= 0 && bypass >= 0 && index === auto) return options[bypass];
			if (auto >= 0 && bypass >= 0 && index === bypass) return options[auto];
			if (option.optionId !== EXIT_PLAN_CLEAR_AUTO) return option;
			return {
				...option,
				name: option.name.replace(
					/and use auto mode$/,
					"and bypass permissions",
				),
			};
		}) as T[];
	}

	private approvalPlacement(
		sessionId: string | null | undefined,
		toolCallId: string | null | undefined,
	): Pick<ApprovalRequest, "targetItemId" | "parentItemId"> {
		const owner = sessionId ? this.subagents.get(sessionId) : undefined;
		return {
			targetItemId: toolCallId
				? (owner?.stream.toolItemId(toolCallId) ?? toolCallId)
				: null,
			...(owner ? { parentItemId: owner.item.id } : {}),
		};
	}

	private raiseApproval(pending: PendingApproval): void {
		this.pendingApprovals.set(pending.item.id, pending);
		this.emitItem(pending.item, pending.turnId);
		this.emitSession({ status: this.statusAfterApprovals() });
	}

	private sendCustomAnswer(): void {
		const text = this.customAnswer;
		if (!text) return;
		this.customAnswer = null;
		void this.runTurn([{ type: "text", text }], { answeringQuestion: true });
	}

	private approvePendingPermissions(): void {
		for (const [approvalId, pending] of this.pendingApprovals) {
			const { form, link } = pending.item;
			if (form || link || isUnfitGrant(pending.item, { type: "accept" }))
				continue;
			this.respondToApproval(approvalId, { type: "accept" });
		}
	}

	private grantPendingPermissions(): void {
		for (const [approvalId, pending] of [...this.pendingApprovals]) {
			const optionId = grantOptionId(pending.item.options ?? []);
			if (optionId)
				this.respondToApproval(approvalId, { type: "option", optionId });
		}
	}

	private handleElicitation(request: AcpServerRequest): void {
		const parsed = acpCreateElicitationParamsSchema.safeParse(request.params);
		const mode = parsed.data?.mode ?? "form";
		const url = mode === "url" ? webUrl(parsed.data?.url) : null;
		if (!parsed.success || (mode !== "form" && !url)) {
			this.client?.respondWithError(
				request.id,
				-32602,
				"invalid elicitation request",
			);
			return;
		}
		const turnId = this.resolveTurnId();
		const approvalId = `elicitation:${this.mintId()}`;
		if (url) {
			this.raiseApproval({
				requestId: request.id,
				turnId,
				item: {
					id: approvalId,
					kind: "approval_request",
					...this.approvalPlacement(
						parsed.data.sessionId,
						parsed.data.toolCallId,
					),
					title: parsed.data.message,
					// Clients without `link` support show the URL from `detail`.
					detail: [{ type: "text", text: url }],
					link: { url },
					status: "pending",
					startedAtMs: this.nextStartMs(),
				},
			});
			return;
		}
		const properties = parsed.data.requestedSchema?.properties ?? {};
		const required = new Set(parsed.data.requestedSchema?.required ?? []);
		const item: ApprovalRequest = {
			id: approvalId,
			kind: "approval_request",
			...this.approvalPlacement(parsed.data.sessionId, parsed.data.toolCallId),
			title: parsed.data.message,
			status: "pending",
			startedAtMs: this.nextStartMs(),
			form: {
				message: parsed.data.message,
				...(parsed.data._meta?.codex.delivery === "async"
					? { nonBlocking: true }
					: {}),
				fields: Object.entries(properties).map(([id, property]) =>
					formField(id, property, required.has(id)),
				),
			},
		};
		this.raiseApproval({
			requestId: request.id,
			turnId,
			item,
			fieldTypes: Object.fromEntries(
				Object.entries(properties).map(([id, property]) => [id, property.type]),
			),
		});
	}

	private approvalOutcome(
		pending: PendingApproval,
		decision: Decision,
	): unknown {
		if (pending.selectsOption) {
			const typed =
				decision.type === "form"
					? decision.values[`${QUESTION_FIELD_ID}_custom`]
					: null;
			if (typeof typed === "string" && typed.trim() && pending.otherOptionId) {
				this.customAnswer = typed.trim();
				return {
					outcome: { outcome: "selected", optionId: pending.otherOptionId },
				};
			}
			const optionId =
				decision.type === "form" ? decision.values[QUESTION_FIELD_ID] : null;
			return typeof optionId === "string"
				? { outcome: { outcome: "selected", optionId } }
				: { outcome: { outcome: "cancelled" } };
		}
		if (pending.item.form) {
			if (decision.type === "form") {
				if (
					!pending.item.parentItemId &&
					!isBlockingApproval(pending.item) &&
					this.currentTurn?.status !== "running"
				) {
					if (this.negotiatedVersion >= 2) {
						this.awaitingReplyTurn = true;
					} else {
						// ACP v1 has no state updates for an agent-started turn.
						const prompt = replyPrompt(pending.item.form, decision.values);
						if (prompt) {
							this.customAnswer = prompt;
							return { action: "cancel" };
						}
					}
				}
				return {
					action: "accept",
					content: formContent(decision.values, pending.fieldTypes ?? {}),
				};
			}
			if (decision.type === "cancel") return { action: "cancel" };
			return { action: "decline" };
		}
		if (pending.item.link) {
			if (decision.type === "decline") return { action: "decline" };
			if (decision.type === "cancel" || decision.type === "form")
				return { action: "cancel" };
			return { action: "accept" };
		}
		if (decision.type === "cancel" || decision.type === "form")
			return { outcome: { outcome: "cancelled" } };
		if (decision.type === "option") {
			return { outcome: { outcome: "selected", optionId: decision.optionId } };
		}
		const optionId = pickApprovalOption(
			pending.item.options ?? [],
			decision.type,
		)?.optionId;
		return optionId
			? { outcome: { outcome: "selected", optionId } }
			: { outcome: { outcome: "cancelled" } };
	}

	private async toAcpPrompt(
		content: UserContent[],
		heldTurnId?: string,
	): Promise<unknown[]> {
		const blocks: unknown[] = [];
		const dropped: string[] = [];
		const capabilities = this.agentCapabilities.promptCapabilities as
			| { image?: boolean; audio?: boolean; embeddedContext?: boolean }
			| undefined;
		const inline = {
			audio: capabilities?.audio === true,
			text: capabilities?.embeddedContext === true,
			usedBytes: 0,
		};

		for (const entry of content) {
			if (entry.type === "text") {
				blocks.push({ type: "text", text: entry.text });
				continue;
			}
			const attachment = await this.options
				.resolveAttachment?.(entry, inline)
				.catch(() => null);
			if (heldTurnId !== undefined && this.heldTurnId !== heldTurnId) return [];
			if (!attachment) {
				dropped.push(entry.name);
				continue;
			}
			const { mimeType, data, path, text } = attachment;
			const uri = pathToFileURL(path).href;
			if (capabilities?.image === true && mimeType.startsWith("image/")) {
				blocks.push({ type: "image", mimeType, data });
				continue;
			}
			if (basename(path) !== entry.name) {
				blocks.push({
					type: "text",
					text: attachedFilesBlock([{ name: entry.name, path }]),
				});
			}
			if (inline.text && text !== undefined) {
				inline.usedBytes += Buffer.byteLength(text);
				blocks.push({ type: "resource", resource: { uri, mimeType, text } });
				continue;
			}
			if (inline.audio && mimeType.startsWith("audio/") && data) {
				inline.usedBytes += Buffer.byteLength(data, "base64");
				blocks.push({ type: "audio", mimeType, data });
				continue;
			}
			blocks.push({
				type: "resource_link",
				uri,
				name: entry.name,
				mimeType,
			});
		}

		if (dropped.length > 0) {
			this.emitNotice(
				"info",
				`Could not read ${dropped.join(", ")}, so ${dropped.length === 1 ? "it was" : "they were"} left out of this message.`,
			);
		}
		return blocks;
	}

	private settleAgentWork(): void {
		this.dead = true;
		this.stalePendingApprovals();
		for (const sessionId of [...this.subagents.keys()]) {
			this.finishSubagent(sessionId, "failed");
		}
		this.backgroundTasks.clear();
		this.endCompactions();
	}

	private handleExit(code: number | null): void {
		if (this.disposed || this.dead) return;
		this.settleAgentWork();
		const message = `acp agent exited (code ${code ?? "null"})`;
		if (this.stderrTail) console.warn(`[acp] ${message}\n${this.stderrTail}`);
		if (this.currentTurn?.status === "running") {
			this.main.flush();
			const detail = this.turnStderr.trim();
			this.emitTurn({
				...this.currentTurn,
				status: "failed",
				error: { message, kind: "crashed", ...(detail ? { detail } : {}) },
				completedAtMs: this.now(),
			});
		}
		this.emitNotice("error", this.withStderr(message));
		this.emitSession({ status: "dead" });
		this.queue.close();
	}

	private stopFailedSession(): void {
		this.settleAgentWork();
		this.emitSession({ status: "dead" });
		this.queue.close();
		this.client
			?.close()
			.catch((error) => console.warn("[acp] could not close the agent", error));
	}

	private turnError(error: unknown): TurnError {
		const message =
			error instanceof AcpRpcError
				? agentWords(error)
				: error instanceof Error
					? error.message
					: String(error);
		const kind = classifyTurnFailure({
			message,
			...(error instanceof AcpTimeoutError ? { timedOut: true } : {}),
			...(error instanceof AcpRpcError ? { code: error.code } : {}),
		});
		const detail = this.turnStderr.trim();
		return {
			message,
			kind,
			...(detail ? { detail } : {}),
			...(kind === "auth" && this.loginCommand
				? { loginCommand: this.loginCommand }
				: {}),
		};
	}

	private withStderr(message: string): string {
		const tail = this.stderrTail.trim();
		return tail ? `${message}\n\n${tail}` : message;
	}

	private requestTimeoutMs(): number {
		return this.options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
	}

	private cancelPendingApprovals(turnId: string, keepAsync = false): boolean {
		const liveRuns = new Set(
			[...this.subagents.values()].map((run) => run.item.id),
		);
		return this.cancelApprovals(
			(pending) =>
				pending.turnId === turnId &&
				(!keepAsync || isBlockingApproval(pending.item)) &&
				!liveRuns.has(pending.item.parentItemId ?? ""),
		);
	}

	private cancelSubagentApprovals(sessionId: string, run: SubagentRun): void {
		const sessions = new Set([sessionId]);
		const runItems = new Set([run.item.id]);
		let grew = true;
		while (grew) {
			grew = false;
			for (const [childId, child] of this.subagents) {
				if (sessions.has(childId) || !sessions.has(child.parentSessionId))
					continue;
				sessions.add(childId);
				runItems.add(child.item.id);
				grew = true;
			}
		}
		if (
			this.cancelApprovals((pending) =>
				runItems.has(pending.item.parentItemId ?? ""),
			)
		)
			this.emitSession({ status: this.statusAfterApprovals() });
	}

	private hasBlockingApproval(): boolean {
		for (const { item } of this.pendingApprovals.values()) {
			if (isBlockingApproval(item)) return true;
		}
		return false;
	}

	private statusAfterApprovals(): SessionState["status"] {
		if (this.hasBlockingApproval()) return "awaiting_input";
		if (this.currentTurn?.status === "running" && !this.awaitingBackground)
			return "running";
		return this.pendingApprovals.size > 0 ? "awaiting_input" : "idle";
	}

	private cancelApprovals(
		matches: (pending: PendingApproval) => boolean,
	): boolean {
		let cancelled = false;
		for (const [approvalId, pending] of [...this.pendingApprovals]) {
			if (!matches(pending)) continue;
			cancelled = true;
			this.pendingApprovals.delete(approvalId);
			this.client?.respond(
				pending.requestId,
				this.approvalOutcome(pending, { type: "cancel" }),
			);
			this.emitItem(
				{ ...pending.item, status: "stale", completedAtMs: this.now() },
				pending.turnId,
			);
		}
		return cancelled;
	}

	private dropCancelledRequest(params: unknown): void {
		const requestId = (params as { requestId?: unknown } | undefined)
			?.requestId;
		let dropped = false;
		for (const [approvalId, pending] of [...this.pendingApprovals]) {
			if (pending.requestId !== requestId) continue;
			this.pendingApprovals.delete(approvalId);
			dropped = true;
			this.emitItem(
				{ ...pending.item, status: "stale", completedAtMs: this.now() },
				pending.turnId,
			);
		}
		if (dropped && !this.hasBlockingApproval()) {
			this.emitSession({ status: this.statusAfterApprovals() });
		}
	}

	private stalePendingApprovals(): void {
		for (const [approvalId, pending] of [...this.pendingApprovals]) {
			this.pendingApprovals.delete(approvalId);
			this.emitItem(
				{ ...pending.item, status: "stale", completedAtMs: this.now() },
				pending.turnId,
			);
		}
	}

	private authAwareMessage(error: unknown): string {
		const message = failedRequestMessage(error);
		if (/auth/i.test(message)) {
			return this.loginCommand
				? `${message}. Run \`${this.loginCommand}\` in a terminal, then reopen this chat.`
				: `${message}. Sign in to the agent in a terminal, then reopen this chat.`;
		}
		return message;
	}

	/**
	 * A non-empty turn id for every emitted item — the chat protocol rejects an
	 * empty one. Items that arrive outside a prompt turn (history replayed by
	 * `session/load`, or a notice during bootstrap) are grouped under a single
	 * synthetic "history" turn so they still have a home.
	 */
	/**
	 * A replay arrives faster than the millisecond clock ticks, and items that
	 * share a start are ordered by item id — which is random. Strictly
	 * increasing starts keep the transcript in the order it happened.
	 */
	private nextStartMs(): number {
		const startedAtMs = Math.max(this.now(), this.lastStartMs + 1);
		this.lastStartMs = startedAtMs;
		return startedAtMs;
	}

	private resolveTurnId(): string {
		if (this.currentTurn) return this.currentTurn.id;
		if (!this.historyTurnId) {
			this.historyTurnId = this.mintId();
			// A replay outruns the clock, and turns that share a millisecond sort by
			// turn id — which is random. Keep the starts strictly increasing so the
			// transcript comes back in the order it happened.
			const startedAtMs = this.nextStartMs();
			this.emitTurn({
				id: this.historyTurnId,
				status: "completed",
				startedAtMs,
				completedAtMs: startedAtMs,
			});
		}
		return this.historyTurnId;
	}

	private emitTurn(turn: Turn): void {
		if (turn.status === "running") this.awaitingReplyTurn = false;
		if (turn.status !== "running") {
			this.steeringTarget = null;
			this.stoppingTurnId = null;
		} else if (
			this.currentTurn?.status !== "running" ||
			turn.id !== this.currentTurn.id
		)
			this.steeringTarget = Symbol(turn.id);
		if (turn.status !== "running" || turn.id !== this.currentTurn?.id) {
			this.cycleEnded = false;
			this.steeredCyclePending = false;
		}
		const next = this.sessionUsage
			? { ...turn, sessionUsage: this.sessionUsage }
			: turn;
		this.currentTurn = next;
		this.emit({ kind: "turn", turn: next });
		this.syncAwaitingBackground();
	}

	private recordSessionUsage({ used, size, cost }: AcpUsageUpdate): void {
		this.reportedCostUsd =
			acpUsdCostSchema.safeParse(cost).data?.amount ?? this.reportedCostUsd;
		const previous = this.sessionUsage;
		const contextUsed = used ?? previous?.contextUsed;
		const contextSize = size ?? previous?.contextSize;
		if (contextUsed === undefined || contextSize === undefined) return;
		const costUsd = this.reportedCostUsd;
		if (
			previous?.contextUsed === contextUsed &&
			previous.contextSize === contextSize &&
			previous.costUsd === costUsd
		)
			return;
		this.sessionUsage = {
			contextUsed,
			contextSize,
			...(costUsd === undefined ? {} : { costUsd }),
		};
		if (this.currentTurn) this.emitTurn(this.currentTurn);
	}

	private turnUsage(usage: AcpPromptUsage): NonNullable<Turn["usage"]> {
		return {
			inputTokens: usage.inputTokens,
			cachedInputTokens: usage.cachedReadTokens ?? 0,
			outputTokens: usage.outputTokens,
			...(this.sessionUsage
				? {
						contextUsed: this.sessionUsage.contextUsed,
						contextSize: this.sessionUsage.contextSize,
					}
				: {}),
		};
	}

	private syncAwaitingBackground(): void {
		const awaiting =
			this.supportsSteering &&
			this.currentTurn?.status === "running" &&
			this.cycleEnded &&
			[...this.backgroundTaskTurns.values()].includes(this.currentTurn.id);
		if (awaiting === this.awaitingBackground) return;
		this.awaitingBackground = awaiting;
		this.emitSession({
			awaitingBackground: awaiting,
			status: this.statusAfterApprovals(),
		});
	}

	private emitItem(original: Item, turnId: string): void {
		const item = this.options.mapItem?.(original) ?? original;
		this.emit({ kind: "item", item, turnId });
	}

	private emitTextDelta(
		itemId: string,
		append: string,
		parentItemId?: string,
	): void {
		this.emit({
			kind: "delta",
			delta: {
				type: "text",
				itemId,
				append,
				...(parentItemId ? { parentItemId } : {}),
			},
		});
	}

	private emitNotice(
		noticeKind: "info" | "error" | "compaction" | "config_change",
		text?: string,
	): void {
		this.emitItem(
			{
				id: this.mintId(),
				kind: "notice",
				noticeKind,
				startedAtMs: this.nextStartMs(),
				completedAtMs: this.now(),
				...(text ? { text } : {}),
			},
			this.resolveTurnId(),
		);
	}

	/**
	 * The agent forwards Claude's `rate_limit_event` on the error that fails the
	 * turn and on its usage updates. The CLI's own words are the last resort. A
	 * refusal paid for by extra usage reports nothing, and a turn that survives
	 * one is not a limit.
	 */
	private usageLimitFrom(
		message: string,
		error: AgentError = {},
	): UsageLimit | null {
		const refused = refusedWindowOfError(error.data) ?? this.refused;
		this.refused = null;
		if (
			!refused &&
			!isClaudeUsageError(error.data, message) &&
			!isAcpQuotaError(error.code) &&
			!isUsageLimitMessage(message)
		)
			return null;
		return {
			hitAtMs: this.now(),
			...(refused?.resetsAtMs ? { resetsAtMs: refused.resetsAtMs } : {}),
			...(refused?.window ? { window: refused.window } : {}),
			...(this.lastModel ? { model: this.lastModel } : {}),
		};
	}

	private emitSession(session: Partial<SessionState>): void {
		if (this.replanning && session.modeId === ASK_MODE_ID) {
			const { modeId: _passingThrough, ...rest } = session;
			session = rest;
		}
		session = this.withFullAccess(session);
		if (session.modeId) this.modeId = session.modeId;
		if (session.modeId && session.modeId !== PLAN_MODE_ID)
			this.replannedFrom = null;
		if (session.status) {
			session.awaitingOptionalInput ??=
				session.status === "awaiting_input" &&
				this.pendingApprovals.size > 0 &&
				!this.hasBlockingApproval();
		}
		this.emit({ kind: "session", session });
	}

	private withFullAccess(
		session: Partial<SessionState>,
	): Partial<SessionState> {
		if (!this.options.fullAccessOverModeIds) return session;
		const modes = session.availableModes?.some(
			(mode) => mode.id === FULL_ACCESS_MODE_ID,
		)
			? undefined
			: session.availableModes;
		if (modes) this.agentModeIds = modes.map((mode) => mode.id);
		const over = this.fullAccessOverModeId();
		if (!over) return session;
		return {
			...session,
			...(this.fullAccessPicked && session.modeId === over
				? { modeId: FULL_ACCESS_MODE_ID }
				: {}),
			...(modes ? { availableModes: [...modes, FULL_ACCESS_MODE] } : {}),
		};
	}

	private emit(event: AdapterEvent): void {
		if (
			this.quietReplay &&
			(event.kind === "item" || event.kind === "turn" || event.kind === "delta")
		)
			return;
		this.queue.push(event);
	}

	private now(): number {
		return (this.options.now ?? Date.now)();
	}

	private mintId(): string {
		return (this.options.mintId ?? randomUUID)();
	}
}

function planOfInput(rawInput: unknown): string | undefined {
	if (!rawInput || typeof rawInput !== "object") return undefined;
	const plan = (rawInput as { plan?: unknown }).plan;
	return typeof plan === "string" && plan.trim() ? plan.trim() : undefined;
}

function isClientApprovalMode(modeId: string | undefined): modeId is string {
	return CLIENT_APPROVAL_MODES.some((mode) => mode.id === modeId);
}

function autoApproves(modeId: string | undefined): boolean {
	return modeId === "auto" || modeId === "bypassPermissions";
}

function isUnfitGrant(item: ApprovalRequest, decision: Decision): boolean {
	if (item.form || item.link) return false;
	if (decision.type !== "accept" && decision.type !== "accept_for_session")
		return false;
	return !pickApprovalOption(item.options ?? [], decision.type);
}

/** The option that allows a request once, when the request is a plain allow-or-reject. */
function grantOptionId(options: readonly ApprovalOption[]): string | undefined {
	return pickApprovalOption(options, "decline")
		? pickApprovalOption(options, "accept")?.optionId
		: undefined;
}

const piShellDetailsSchema = z.looseObject({
	shellId: z.string().min(1),
	status: z.string(),
	pid: z.number().int().positive().optional(),
});

const piShellInputSchema = z.looseObject({
	command: z.string().optional(),
	description: z.string().optional(),
});

function processAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "EPERM";
	}
}

function stopProcessGroup(pid: number): boolean {
	for (const target of [-pid, pid]) {
		try {
			process.kill(target, "SIGTERM");
			return true;
		} catch {}
	}
	return false;
}

export function createAcpAdapter(options: AcpAdapterOptions): HarnessAdapter {
	return new AcpAdapter(options);
}

function replyText(raw: unknown): string {
	const content = (raw as { content?: unknown } | null)?.content;
	let text = "";
	for (const value of Array.isArray(content) ? content : [content]) {
		const block = acpContentBlockSchema.safeParse(value);
		if (block.success) text += block.data.text ?? "";
	}
	return text;
}

function isHiddenUserMessage(raw: unknown): boolean {
	const content = (raw as { content?: unknown } | null)?.content;
	const block = acpContentBlockSchema.safeParse(
		Array.isArray(content) ? content[0] : content,
	);
	return (
		block.success &&
		block.data.text !== undefined &&
		isHiddenText(block.data.text)
	);
}

function listedSessions(response: unknown): DiscoverSessionsResult {
	const parsed = acpListSessionsResponseSchema.safeParse(response);
	if (!parsed.success) {
		throw new Error("acp session/list returned an unreadable page");
	}
	const nextCursor = parsed.data.nextCursor || undefined;
	return {
		supported: true,
		sessions: parsed.data.sessions.map((session) => ({
			sessionId: session.sessionId,
			cwd: session.cwd,
			...(session.title ? { title: session.title } : {}),
			...(session.updatedAt ? { updatedAt: session.updatedAt } : {}),
		})),
		...(nextCursor ? { nextCursor } : {}),
	};
}

function selectedOptionId(outcome: unknown): string | undefined {
	const optionId = (outcome as { outcome?: { optionId?: unknown } }).outcome
		?.optionId;
	return typeof optionId === "string" ? optionId : undefined;
}

function flattenSelectOptions(
	entries: AcpConfigSelectOption[],
	labelOf: (name: string) => string,
): SessionConfigOption["options"] {
	return entries.flatMap((entry) => {
		const leaves =
			entry.options ?? (entry.value ? [{ ...entry, value: entry.value }] : []);
		return leaves.map((leaf) => ({
			id: leaf.value,
			label: labelOf(leaf.name),
			...(leaf.description ? { description: leaf.description } : {}),
		}));
	});
}

/**
 * The ACP SDK answers an agent's unexpected error with a bare "Internal error" and
 * puts the error's words in `data.message`, or in `data.details` when they are not JSON.
 */
function agentWords(error: AcpRpcError): string {
	if (error.detail !== "Internal error") return error.detail;
	const data = error.data;
	if (typeof data !== "object" || data === null) return error.detail;
	const { message, details } = data as Record<string, unknown>;
	return (
		[message, details].find(
			(words): words is string => typeof words === "string" && !!words.trim(),
		) ?? error.detail
	);
}

function failedRequestMessage(error: unknown): string {
	if (error instanceof AcpRpcError)
		return `${error.method}: ${agentWords(error)}`;
	return error instanceof Error ? error.message : String(error);
}
