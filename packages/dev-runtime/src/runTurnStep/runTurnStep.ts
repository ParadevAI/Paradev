import { mkdtempSync, rmSync } from "node:fs";
import { devNull, tmpdir } from "node:os";
import { join } from "node:path";
import {
	type AgentSession,
	createAgentSession,
	createMcpExtension,
	createToolSearchExtension,
	type ExtensionAPI,
	type ExtensionUIContext,
	type HostClient,
	type InlineExtension,
	type InterruptedCall,
	type McpTransportFactory,
	type ModelRuntime,
	pdevEmbedResources,
	SessionManager,
	SettingsManager,
	type ToolDefinition,
} from "@superset_sh/harness/embed";
import {
	type Api,
	type AssistantMessage,
	isContextOverflow,
	type Model,
} from "@superset_sh/harness/embed/ai";
import {
	BY_MEMBER,
	connectCardExtension,
	helperAppsExtension,
	LENDING_MEMBER,
	mayHaveRunText,
	pluginsSearchNoteExtension,
	replayRule,
	switchOnCardExtension,
	type TurnAppServers,
} from "../apps/index.ts";
import { type BackgroundHost, jobLogPath } from "../background/index.ts";
import {
	BACKGROUND_TOOLS,
	type BackgroundToolsOptions,
	backgroundTools,
	type CommandLimits,
	interruptedCommand,
} from "../backgroundTools/index.ts";
import { BOX_DIRS } from "../boxClient/index.ts";
import {
	CHAT_SEARCH_TOOLS,
	type ChatActions,
	type ChatSearch,
	chatSearchExtension,
	createChatUi,
	type QuestionApi,
	questionExtension,
	replyExtension,
	updateExtension,
} from "../chatTools/index.ts";
import {
	REPORT_EVENT_TOOL,
	reportEventExtension,
} from "../chatTools/reportEventTool/index.ts";
import {
	THREADS_TOOL,
	threadsExtension,
} from "../chatTools/threadsTool/index.ts";
import {
	TRIGGERS_TOOL,
	triggersExtension,
} from "../chatTools/triggersTool/index.ts";
import {
	type DevDefinition,
	MODEL_REQUEST_ROOM_MS,
} from "../definition/index.ts";
import {
	DEFAULT_ROLLOVER,
	type RolloverLimits,
	type RolloverReason,
	rolloverReason,
} from "../rollover/index.ts";
import {
	boundEntry,
	createStepWriter,
	hasInput,
	type SessionLog,
	type TranscriptRow,
	type TurnEnd,
} from "../sessionLog/index.ts";
import {
	loadSkillExtension,
	type SkillStore,
	skillsPrompt,
} from "../skills/index.ts";
import {
	type AgentType,
	agentStartNote,
	createSubagents,
	SUBAGENT_TOOLS,
	type SubagentActions,
} from "../subagents/index.ts";
import {
	devTool,
	FILE_TOOLS,
	fileTools,
	helperBash,
	type SubagentFolders,
} from "../subagentTools/index.ts";
import { sentText } from "../threads/index.ts";
import { endAfterToolRound, stepBudget } from "./utils/stepBudget/index.ts";
import { StepLoader } from "./utils/stepLoader/index.ts";
import { type ModelUsage, stepUsage, total } from "./utils/stepUsage/index.ts";

export type { ModelUsage };

export type { ChatSearch, SubagentActions };

/** The chat tools a step offers: no sketches. */
export type StepChatActions = Omit<ChatActions, "sketch">;

/** `waiting`: the step started agents kept in the turn; the turn waits for them, then goes on. */
export type StepState =
	| "continue"
	| "waiting"
	| "done"
	| "asked"
	| "superseded"
	| "failed";

export const RESUME_TEXT =
	"(The last step of this turn stopped before the turn ended. Go on from where it stopped.)";

/** The same words the API's model route answers with when the day's tokens are spent. */
export const DAILY_LIMIT_MESSAGE =
	"Today's usage limit for Devs is reached. It resets at 00:00 UTC.";

export type StepApps = TurnAppServers<ReturnType<McpTransportFactory>>;

export interface TurnStepModel {
	runtime: ModelRuntime;
	model: Model<Api>;
}

export interface TurnStepInput {
	turn: {
		id: string;
		step: number;
		/** The step's attempt, part of every step key. */
		attempt: number;
		/** The prompt or the notice. A step that goes on from an earlier one sends `resumeInput` instead. */
		input: string;
		/** What a step that goes on from an earlier one sends; RESUME_TEXT unless the turn waited for its agents, and on a retry. */
		resumeInput?: string;
		startedAtMs: number;
		/** Nobody waits on a notice or an automation turn. Another Dev's question (`ask`) has no chat tools: its final message is the answer. */
		kind?: "message" | "notice" | "automation" | "ask";
	};
	/** The chats.sessions id: the pi session's id and the box's session for jobs. */
	session: { id: string };
	definition: DevDefinition;
	prompt: { preamble: () => string; sections: () => string[] };
	sessionLog: SessionLog;
	/** The session's transcript when the caller read it already; read from the log when not given. */
	rows?: TranscriptRow[];
	/** The Dev's box. */
	box: HostClient;
	/** The chat tools; a helper, absent here, has none and asks no one. */
	chatActions?: StepChatActions;
	/** `search_chats` and `read_chat_around`; another Dev's question has them too, a helper doesn't. */
	chatSearch?: ChatSearch;
	/** `agent`, `send_message` and `list_agents`; a helper starts none. */
	subagents?: SubagentActions;
	/** The chat's background work: `bash` with the background, `monitor` and `task_stop`. A helper has none. */
	background?: BackgroundHost;
	/** Whether this turn may move work to the background; true by default. */
	canBackground?: boolean;
	/** Where the box keeps its processes' output; BOX_DIRS.jobs by default. */
	jobsDir?: string;
	commandLimits?: Partial<CommandLimits>;
	/** A helper's run: its type's tools in its folders, and `bash` kept in the step, in its working folder. */
	helper?: { type: AgentType; folders: SubagentFolders };
	/** Messages sent to the session while it works, read before each model request. */
	steering?: Steering;
	/** A run that stops early: after this many model calls in its turn, or at this time. */
	runLimits?: { modelCalls: number; untilMs: number };
	model: TurnStepModel;
	budgetMs?: number;
	/** How long past the budget the step may run to end what it started; then it is stopped. MODEL_REQUEST_ROOM_MS by default. */
	requestRoomMs?: number;
	apps?: StepApps;
	skills?: SkillStore;
	/** Checked before each model request. */
	isSuperseded?: () => Promise<boolean>;
	/** The tokens the person charged for this turn spent today; checked before each model request. */
	spentToday?: () => Promise<number>;
	/** What a model answer spent, as soon as it ends. A failure here is logged: metering does not fail a step. */
	onUsage?: (models: ModelUsage[]) => Promise<void>;
	/** When the session is due for a fresh one; DEFAULT_ROLLOVER unless a test lowers it. */
	rollover?: RolloverLimits;
	/** pi's local folder. Nothing is written in it; a new empty folder when not given. */
	workDir?: string;
	now?: () => number;
}

export interface Steering {
	/** The messages not marked read yet, oldest first. */
	unread(): Promise<{ id: string; text: string }[]>;
	/** Called once the messages are in the session log. */
	read(ids: string[]): Promise<void>;
	/** Asked when the turn would end: what it must hear first, or nothing. */
	beforeEnd?(): Promise<{ id: string; text: string } | null>;
}

export interface TurnStepResult {
	state: StepState;
	usage: { inputTokens: number; outputTokens: number };
	/** The step's spending, one entry per model that answered. */
	models: ModelUsage[];
	/** Why the session should be closed for a fresh one now that the turn ended; null while it goes on. */
	rollover: RolloverReason | null;
	/** With `rollover`: the session's transcript as its log holds it now, this step's entries too. */
	entries?: unknown[];
	/** The model's final text when the turn ended done or asked: an ask's answer, a task's note. */
	answer?: string;
	error?: string;
	/** The turn's reply was posted before `error`: the turn is done, and the error is kept but is not the turn's failure. */
	replied?: true;
	/** The agents a `waiting` step started or messaged in the turn. */
	waiting?: string[];
	/** The model requests the step made. */
	modelCalls: number;
}

const BOX_TOOLS = ["read", "write", "edit", "ls", "grep", "find", "bash"];

/** A name in the tool list is active from the start; a pattern only allows it, so a deferred tool loads by search. */
const allowOnly = (name: string) => `${name}*`;
const DEFERRED_BACKGROUND_TOOLS = BACKGROUND_TOOLS.filter(
	(name) => name !== "bash",
).map(allowOnly);
const DIRECT_SUBAGENT_TOOLS = SUBAGENT_TOOLS.map((name) =>
	name === "list_agents" ? allowOnly(name) : name,
);
const CHAT_TOOLS = ["reply", "send_update", "question"];

const asksNoOne = async (): Promise<never> => {
	throw new Error("A helper asks no one");
};
const NO_QUESTIONS: QuestionApi = {
	ask: asksNoOne,
	wait: asksNoOne,
	cancel: asksNoOne,
	notify: asksNoOne,
	release: asksNoOne,
};

function appCallNote(session: AgentSession | undefined, call: InterruptedCall) {
	const annotations = session?.getToolDefinition(call.name)?.annotations;
	return replayRule(annotations) === "replay"
		? "it stopped before it gave a result. It only reads, or has the same effect when called again, so call it again if you still need it."
		: mayHaveRunText(call.id);
}

const CHAT_POSTS = new Set([
	"reply",
	"send_update",
	TRIGGERS_TOOL,
	THREADS_TOOL,
]);

async function chatPostNote(
	chat: StepChatActions | undefined,
	call: InterruptedCall,
) {
	if (!chat) return undefined;
	if (call.name === THREADS_TOOL) {
		if (!chat.threads) return undefined;
		const sent = await chat.threads.resume(call.id);
		return sent
			? `it went through. ${sentText("Its message is in", sent)}\nDo not send it or start the thread again.`
			: "it posted no message. Call it again if you still need it.";
	}
	const found = await chat.findByToolCall?.(call.id);
	if (found === undefined) return undefined;
	if (call.name === TRIGGERS_TOOL)
		return found
			? "the change was made. Do not make it again, and say so in your reply."
			: "it changed nothing.";
	return found
		? `it was posted (message ${found.messageId}). Do not post it again.`
		: "it was not posted.";
}

const isAssistant = (entry: unknown) =>
	(entry as { type?: string; message?: { role?: string } }).type ===
		"message" &&
	(entry as { message?: { role?: string } }).message?.role === "assistant";

/** A `reply` that went through: the turn's answer is in the chat. */
const isReply = (entry: unknown) => {
	const { type, message } = entry as {
		type?: string;
		message?: { role?: string; toolName?: string; isError?: boolean };
	};
	return (
		type === "message" &&
		message?.role === "toolResult" &&
		message.toolName === "reply" &&
		!message.isError
	);
};

const finalText = (message: AssistantMessage) =>
	message.content
		.flatMap((part) => (part.type === "text" ? [part.text] : []))
		.join("")
		.trim();

const TURN_END_STATUS: Record<
	Exclude<StepState, "continue" | "waiting">,
	TurnEnd["status"]
> = {
	done: "completed",
	asked: "completed",
	superseded: "interrupted",
	failed: "failed",
};

/**
 * One step of a Dev's turn: reads the session from the log, runs pdev's loop with the box as its remote host for at
 * most the step budget, saves the session and returns where the turn stands. The box is reached only when a shell
 * or file tool needs it. The session's entries are written before any tool runs, so a retried step sees each call
 * that may have run: pdev asks the box about commands, and app calls follow replayRule.
 */
export async function runTurnStep(
	input: TurnStepInput,
): Promise<TurnStepResult> {
	const { turn, definition } = input;
	const now = input.now ?? Date.now;
	const rows = input.rows ?? (await input.sessionLog.read());
	const startLogged = rows.some((row) => row.stepKey.startsWith(`${turn.id}:`));
	const resumed = hasInput(rows, turn.id);
	const stepRetried = hasInput(rows, turn.id, turn.step);

	let sessionManager: SessionManager | undefined;
	let loaded = 0;
	let written = 0;
	const writer = createStepWriter({
		log: input.sessionLog,
		turnId: turn.id,
		step: turn.step,
		attempt: turn.attempt,
		transcript: () => {
			const entries = sessionManager?.getEntries().slice(written) ?? [];
			written += entries.length;
			return entries;
		},
	});
	const end = async (
		state: Exclude<StepState, "continue" | "waiting">,
		error?: string,
	) => {
		await writer.flush({
			turnEnd: {
				id: turn.id,
				status: TURN_END_STATUS[state],
				startedAtMs: turn.startedAtMs,
				completedAtMs: now(),
				...(error ? { error: { message: error } } : {}),
			},
		});
	};
	const overDailyCap = async () =>
		input.spentToday !== undefined &&
		(await input.spentToday()) >= definition.limits.dailyTokens;
	const noUsage = { inputTokens: 0, outputTokens: 0 };

	const [supersededAtStart, cappedAtStart] = await Promise.all([
		input.isSuperseded?.(),
		overDailyCap(),
	]);
	if (supersededAtStart) {
		await end("superseded");
		return {
			state: "superseded",
			usage: noUsage,
			models: [],
			rollover: null,
			modelCalls: 0,
		};
	}
	const repliedBefore = rows.some(
		(row) => row.stepKey.startsWith(`${turn.id}:`) && isReply(row.entry),
	);
	const failedAfterReply = (error: string) =>
		console.warn(
			`[dev-runtime] turn ${turn.id}: failed after its reply, so it ends done: ${error}`,
		);
	if (cappedAtStart && repliedBefore) {
		failedAfterReply(DAILY_LIMIT_MESSAGE);
		await end("done", DAILY_LIMIT_MESSAGE);
		return {
			state: "done",
			usage: noUsage,
			models: [],
			rollover: null,
			error: DAILY_LIMIT_MESSAGE,
			replied: true,
			modelCalls: 0,
		};
	}
	if (cappedAtStart) {
		await end("failed", DAILY_LIMIT_MESSAGE);
		return {
			state: "failed",
			usage: noUsage,
			models: [],
			rollover: null,
			error: DAILY_LIMIT_MESSAGE,
			modelCalls: 0,
		};
	}

	const ownWorkDir = input.workDir === undefined;
	const workDir = input.workDir ?? mkdtempSync(join(tmpdir(), "dev-step-"));
	let session: AgentSession | undefined;
	let started: number | undefined;
	let logError: unknown;
	let pastDeadline = false;
	let stopDeadline = () => {};
	const logged = async (write: () => Promise<void>) => {
		try {
			await write();
		} catch (error) {
			logError ??= error;
		}
	};

	let asked = false;
	const api = input.chatActions?.questions ?? NO_QUESTIONS;
	const questions: QuestionApi = {
		ask: (card) => api.ask(card),
		wait: (id, signal) => api.wait(id, signal),
		cancel: (id) => api.cancel(id),
		notify: (text) => api.notify(text),
		release: async (id) => {
			const status = await api.release(id);
			if (status.status === "open") asked = true;
			return status;
		},
	};
	const turnAbort = new AbortController();
	const ui = createChatUi({
		api: questions,
		turnSignal: () => turnAbort.signal,
		onUpdate: (update) => writer.update(update),
		waitMs: 0,
	});

	const steered = new Set<string>();
	let logging: string[] = [];
	const takeSteering = async (
		unread: () => Promise<{ id: string; text: string }[]> = async () =>
			(await input.steering?.unread()) ?? [],
	) => {
		const fresh = (await unread()).filter(
			(message) => !steered.has(message.id),
		);
		for (const message of fresh) {
			steered.add(message.id);
			logging.push(message.id);
		}
		return fresh.map((message) => message.text);
	};
	const takeLast = () =>
		takeSteering(async () => {
			const last = await input.steering?.beforeEnd?.();
			return last ? [last] : [];
		});
	const markLogged = async () => {
		if (logging.length === 0 || logError || !input.steering) return;
		const ids = logging;
		logging = [];
		await input.steering
			.read(ids)
			.catch((error: unknown) =>
				console.error(
					`[dev-runtime] turn ${turn.id}: messages not marked read:`,
					error,
				),
			);
	};

	const meter = async (message: AssistantMessage) => {
		const spent = stepUsage([{ type: "message", message }]);
		if (spent.length === 0 || !input.onUsage) return;
		await input
			.onUsage(spent)
			.catch((error: unknown) =>
				console.error(
					`[dev-runtime] turn ${turn.id}: usage not recorded:`,
					error,
				),
			);
	};

	const logExtension = (pi: ExtensionAPI) => {
		const forward = (event: unknown) =>
			logged(() => writer.event(event as Parameters<typeof writer.event>[0]));
		pi.on("message_start", forward);
		pi.on("message_update", forward);
		pi.on("message_end", async (event) => {
			await forward(event);
			if (event.message.role !== "assistant") return;
			await meter(event.message as AssistantMessage);
			await markLogged();
		});
		pi.on("tool_execution_start", forward);
		pi.on("tool_execution_update", forward);
		pi.on("tool_execution_end", forward);
		pi.on("tool_call", async () => {
			await logged(() => writer.flush());
			return logError
				? { block: true, reason: "The session log could not be written." }
				: undefined;
		});
	};

	const personWaiting = turn.kind !== "notice" && turn.kind !== "automation";
	const chat = turn.kind === "ask" ? undefined : input.chatActions;
	const helper = input.helper;
	const canBackground = input.canBackground ?? true;
	const withSkills = input.skills !== undefined && definition.skills.length > 0;
	const chatSearch = helper ? undefined : input.chatSearch;
	const { box } = input;
	const waiting: string[] = [];
	const budgetMs = input.budgetMs ?? definition.limits.stepBudgetMs;
	const stepStartedAt = now();
	const stepLeftMs = () => stepStartedAt + budgetMs - now();
	const commands: BackgroundToolsOptions | undefined =
		!helper && input.background
			? {
					box,
					sessionId: input.session.id,
					background: input.background,
					canBackground,
					outputFile: (jobId) =>
						jobLogPath(input.jobsDir ?? BOX_DIRS.jobs, input.session.id, jobId),
					...(input.commandLimits ? { limits: input.commandLimits } : {}),
					stepLeftMs,
				}
			: undefined;
	const customTools: ToolDefinition[] = helper
		? [
				...fileTools(
					box,
					input.session.id,
					helper.folders,
					helper.type.tools.filter((name) => FILE_TOOLS.includes(name)),
				),
				...(helper.type.tools.includes("dev")
					? [devTool(box, input.session.id)]
					: []),
				helperBash({
					box,
					sessionId: input.session.id,
					cwd: helper.folders.scratch,
					...(input.commandLimits ? { limits: input.commandLimits } : {}),
					stepLeftMs: () =>
						Math.min(
							stepLeftMs(),
							(input.runLimits?.untilMs ?? Number.POSITIVE_INFINITY) - now(),
						),
				}),
			]
		: commands
			? backgroundTools(commands)
			: [];
	const waitFor = (id: string) => {
		if (!waiting.includes(id)) waiting.push(id);
	};
	const subagents =
		!helper && input.subagents && input.background
			? createSubagents({
					actions: input.subagents,
					background: input.background,
					canBackground,
					waitFor,
				})
			: undefined;
	const deferredTools =
		input.apps !== undefined || subagents !== undefined || !!input.background;
	const { identity } = definition.instructions;
	const servesGroup = identity?.kind === "group" || identity?.kind === "added";
	const extensions: InlineExtension[] = [
		...(pdevEmbedResources({
			host: box,
			cwd: helper ? helper.folders.scratch : definition.instructions.agentDir,
			checkInterruptedCall: (call, { signal }) =>
				call.name.startsWith("mcp__")
					? appCallNote(session, call)
					: CHAT_POSTS.has(call.name)
						? chatPostNote(input.chatActions, call)
						: call.name === "agent"
							? agentStartNote(input.subagents, call.id, waitFor)
							: commands
								? interruptedCommand(commands, call, signal)
								: undefined,
			durableShells: false,
			agentsMd: false,
			askUserQuestion: false,
			helperAgents: false,
			skills: false,
			claudeCompat: false,
		}).extensionFactories ?? []),
		logExtension,
		...(chat
			? [
					replyExtension(chat),
					updateExtension(chat),
					...(chat.reportEvent ? [reportEventExtension(chat.reportEvent)] : []),
					...(chat.triggers ? [triggersExtension(chat.triggers)] : []),
					...(chat.threads ? [threadsExtension(chat.threads)] : []),
					questionExtension(ui.askForm, { waits: false }),
				]
			: []),
		...(chatSearch ? [chatSearchExtension(chatSearch)] : []),
		...(subagents ? [subagents.extension] : []),
		...(withSkills
			? [loadSkillExtension({ index: definition.skills, store: input.skills! })]
			: []),
		...(input.apps
			? [
					createMcpExtension({
						loadConfig: () => ({
							servers: input.apps!.servers,
							errors: [],
						}),
						createTransport: input.apps.createTransport,
						logPath: devNull,
					}),
					input.apps.extension,
				]
			: []),
		...(input.apps && helper
			? [helperAppsExtension(servesGroup ? LENDING_MEMBER : undefined)]
			: []),
		...(input.apps && !helper
			? [
					connectCardExtension({
						connect: personWaiting ? chat?.connect : undefined,
						onAsked: () => {
							asked = true;
						},
						who: servesGroup ? LENDING_MEMBER : undefined,
					}),
					switchOnCardExtension({
						switchOn: personWaiting ? chat?.switchOn : undefined,
						onAsked: () => {
							asked = true;
						},
						by: servesGroup ? BY_MEMBER : undefined,
					}),
					pluginsSearchNoteExtension({
						devPlugins: new Set(
							definition.apps.flatMap((app) =>
								app.plugin ? [app.plugin] : [],
							),
						),
						who: servesGroup ? BY_MEMBER.who : undefined,
					}),
				]
			: []),
		...(deferredTools ? [createToolSearchExtension()] : []),
	] as InlineExtension[];

	try {
		sessionManager = SessionManager.inMemory(
			workDir,
			{ id: input.session.id },
			rows.map((row) => row.entry) as never,
		);
		loaded = sessionManager.getEntries().length;
		written = loaded;
		const settingsManager = SettingsManager.inMemory();
		const resourceLoader = new StepLoader(
			{
				cwd: workDir,
				agentDir: workDir,
				settingsManager,
				noExtensions: true,
				noSkills: true,
				noPromptTemplates: true,
				noThemes: true,
				noContextFiles: true,
				extensionFactories: extensions,
			},
			{
				preamble: input.prompt.preamble,
				sections: () => [
					...input.prompt.sections(),
					...(withSkills ? skillsPrompt(definition.skills) : []),
				],
			},
		);
		await resourceLoader.reload();
		({ session } = await createAgentSession({
			cwd: workDir,
			agentDir: workDir,
			model: input.model.model,
			modelRuntime: input.model.runtime,
			resourceLoader,
			sessionManager,
			settingsManager,
			customTools,
			tools: helper
				? [
						...customTools.map((tool) => tool.name),
						...(withSkills ? ["load_skill"] : []),
						...(input.apps ? ["tool_search", "mcp__*"] : []),
					]
				: [
						...BOX_TOOLS,
						...(input.background ? DEFERRED_BACKGROUND_TOOLS : []),
						...(chat ? CHAT_TOOLS : []),
						...(chatSearch ? CHAT_SEARCH_TOOLS : []),
						...(chat?.reportEvent ? [REPORT_EVENT_TOOL] : []),
						...(chat?.triggers ? [TRIGGERS_TOOL] : []),
						...(chat?.threads ? [THREADS_TOOL] : []),
						...(subagents ? DIRECT_SUBAGENT_TOOLS : []),
						...(withSkills ? ["load_skill"] : []),
						...(deferredTools ? ["tool_search"] : []),
						...(input.apps ? ["mcp__*"] : []),
					],
		}));
		started = sessionManager.getEntries().length;
		const callsBefore = rows.filter(
			(row) => row.stepKey.startsWith(`${turn.id}:`) && isAssistant(row.entry),
		).length;
		const callsNow = () =>
			(sessionManager?.getEntries().slice(started ?? 0) ?? []).filter(
				isAssistant,
			).length;

		const live = session;
		const steer = async (take: () => Promise<string[]>) => {
			const texts = await take();
			if (texts.length > 0) await live.steer(texts.join("\n\n"));
			return texts.length > 0;
		};

		const budget = stepBudget(session.agent, { budgetMs, now });
		let superseded = false;
		let capped = false;
		let limited: string | null = null;
		const runLimits = input.runLimits;
		endAfterToolRound(session.agent, async () => {
			if (logError || waiting.length > 0) return true;
			if (asked && !(await steer(takeLast))) return true;
			if (runLimits && callsBefore + callsNow() >= runLimits.modelCalls) {
				limited = `Stopped after ${runLimits.modelCalls} steps`;
				return true;
			}
			if (runLimits && now() >= runLimits.untilMs) {
				limited = `Stopped after ${Math.round((runLimits.untilMs - turn.startedAtMs) / 60_000)} min`;
				return true;
			}
			const [isSuperseded, overCap] = await Promise.all([
				input.isSuperseded?.(),
				overDailyCap(),
			]);
			superseded = isSuperseded ?? false;
			capped = !superseded && overCap;
			return superseded || capped;
		});

		if (input.steering) {
			const agent = session.agent as unknown as {
				finishTurn?: (turn: unknown, signal?: AbortSignal) => unknown;
			};
			const inner = agent.finishTurn;
			agent.finishTurn = async (done, signal) => {
				const decision = await inner?.call(agent, done, signal);
				if ((decision as { action?: string } | undefined)?.action === "end")
					return decision;
				const { message, toolResults } = done as {
					message?: { stopReason?: string };
					toolResults?: unknown[];
				};
				const stop = message?.stopReason;
				if (stop === "error" || stop === "aborted") return decision;
				const wouldEnd = !toolResults?.length;
				if (!asked && (await steer(takeSteering))) return decision;
				if (wouldEnd) await steer(takeLast);
				return decision;
			};
		}

		const stoppable = session;
		const deadline = setTimeout(
			() => {
				pastDeadline = true;
				void stoppable.abort();
			},
			Math.max(
				0,
				budgetMs +
					(input.requestRoomMs ?? MODEL_REQUEST_ROOM_MS) -
					(now() - stepStartedAt),
			),
		);
		stopDeadline = () => clearTimeout(deadline);

		await session.bindExtensions({
			uiContext: ui as unknown as ExtensionUIContext,
			mode: "rpc",
		});
		if (turn.step === 0 && !startLogged)
			await writer.flush({ turnStart: { startedAtMs: turn.startedAtMs } });

		const unreadAtStart = await takeSteering();
		await session.prompt(
			[
				!resumed
					? turn.input
					: stepRetried
						? RESUME_TEXT
						: (turn.resumeInput ?? RESUME_TEXT),
				...unreadAtStart,
			]
				.filter(Boolean)
				.join("\n\n"),
		);
		stopDeadline();
		await writer.flush();
		if (logError) throw logError;
		await markLogged();

		const models = stepUsage(sessionManager.getEntries().slice(started));
		const usage = total(models);
		const last = [...session.messages]
			.reverse()
			.find(
				(message): message is AssistantMessage => message.role === "assistant",
			);
		const transcriptNow = () => [
			...rows.map((row) => row.entry),
			...(sessionManager?.getEntries().slice(loaded) ?? []).map((entry) =>
				boundEntry(entry),
			),
		];
		const contextWindow = input.model.model.contextWindow;
		const rollover = rolloverReason(
			{
				tokens: session.getContextUsage()?.tokens ?? null,
				contextWindow,
				compactions: sessionManager
					.getBranch()
					.filter((entry) => entry.type === "compaction").length,
				overflow:
					last?.stopReason === "error" &&
					isContextOverflow(last, contextWindow),
			},
			input.rollover ?? DEFAULT_ROLLOVER,
		);
		const ended = async (
			state: Exclude<StepState, "continue" | "waiting">,
			error?: string,
		): Promise<TurnStepResult> => {
			await end(state, error);
			const due = state === "superseded" ? null : rollover;
			return {
				state,
				usage,
				models,
				modelCalls: callsNow(),
				rollover: due,
				...(due ? { entries: transcriptNow() } : {}),
				...((state === "done" || state === "asked") && last
					? { answer: finalText(last) }
					: {}),
				...(error ? { error } : {}),
			};
		};
		const replied =
			repliedBefore || sessionManager.getEntries().slice(started).some(isReply);
		const failed = async (error: string) => {
			if (!replied) return ended("failed", error);
			failedAfterReply(error);
			return { ...(await ended("done", error)), replied: true as const };
		};
		if (pastDeadline && !asked && waiting.length === 0)
			return {
				state: "continue",
				usage,
				models,
				rollover: null,
				modelCalls: callsNow(),
			};
		if (last?.stopReason === "error")
			return failed(last.errorMessage ?? "The model failed");
		if (superseded) return ended("superseded");
		if (capped) return failed(DAILY_LIMIT_MESSAGE);
		if (asked) return ended("asked");
		if (limited && replied) return failed(limited);
		if (limited) {
			const sofar = [
				...rows
					.filter((row) => row.stepKey.startsWith(`${turn.id}:`))
					.map((row) => row.entry),
				...sessionManager.getEntries().slice(started),
			]
				.filter(isAssistant)
				.map((entry) =>
					finalText((entry as { message: AssistantMessage }).message),
				)
				.filter(Boolean)
				.at(-1);
			return {
				...(await ended("failed", limited)),
				...(sofar ? { answer: sofar } : {}),
			};
		}
		if (waiting.length > 0)
			return {
				state: "waiting",
				usage,
				models,
				rollover: null,
				waiting,
				modelCalls: callsNow(),
			};
		if (budget.ended)
			return {
				state: "continue",
				usage,
				models,
				rollover: null,
				modelCalls: callsNow(),
			};
		return ended("done");
	} finally {
		stopDeadline();
		turnAbort.abort();
		if (session) {
			await session.extensionRunner
				.emit({ type: "session_shutdown", reason: "quit" })
				.catch(() => {});
			session.dispose();
		}
		if (ownWorkDir) rmSync(workDir, { recursive: true, force: true });
	}
}
