import { mkdtempSync, rmSync } from "node:fs";
import { devNull, tmpdir } from "node:os";
import { join } from "node:path";
import {
	type AgentSession,
	createAgentSession,
	createMcpExtension,
	createToolSearchExtension,
	DefaultResourceLoader,
	type ExtensionAPI,
	type ExtensionUIContext,
	type InlineExtension,
	type InterruptedCall,
	type ModelRuntime,
	pdevEmbedResources,
	SessionManager,
	SettingsManager,
	type StartedJob,
} from "@paradev/harness/embed";
import type { Api, AssistantMessage, Model } from "@paradev/harness/embed/ai";
import {
	mayHaveRunText,
	replayRule,
	type turnAppServers,
} from "../apps/index.ts";
import type { BoxHost } from "../boxHost/index.ts";
import {
	type ChatActions,
	createChatUi,
	type QuestionApi,
	questionExtension,
	replyExtension,
	reportEventsExtension,
	updateExtension,
} from "../chatTools/index.ts";
import type { DevDefinition } from "../definition/index.ts";
import {
	createStepWriter,
	type SessionLog,
	type TurnEnd,
} from "../sessionLog/index.ts";
import {
	loadSkillExtension,
	type SkillStore,
	skillsPrompt,
} from "../skills/index.ts";
import { endAfterToolRound, stepBudget } from "../stepBudget/index.ts";
import { boxHostClient } from "./utils/boxHostClient/index.ts";

export type { StartedJob };

export type StepState = "continue" | "done" | "asked" | "superseded" | "failed";

export const RESUME_TEXT =
	"(The last step of this turn stopped before the turn ended. Go on from where it stopped.)";

/** The same words the API's model route answers with when the day's tokens are spent. */
export const DAILY_LIMIT_MESSAGE =
	"Today's usage limit for Devs is reached. It resets at 00:00 UTC.";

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
		/** The prompt or the notice. A step that goes on from an earlier one sends RESUME_TEXT instead. */
		input: string;
		startedAtMs: number;
		/** An events turn reports with `report_events` and has no `reply`. */
		kind?: "message" | "events";
	};
	/** The chats.sessions id: the pi session's id and the box's session for jobs. */
	session: { id: string };
	definition: DevDefinition;
	prompt: { preamble: () => string; sections: () => string[] };
	sessionLog: SessionLog;
	boxHost: BoxHost;
	chatActions: ChatActions;
	model: TurnStepModel;
	budgetMs?: number;
	apps?: ReturnType<typeof turnAppServers>;
	skills?: SkillStore;
	/** Checked before each model request. */
	isSuperseded?: () => Promise<boolean>;
	/** The tokens the person charged for this turn spent today; checked before each model request. */
	spentToday?: () => Promise<number>;
	onJobStarted?: (job: StartedJob) => void | Promise<void>;
	/**
	 * What the step's models spent, once, when the step returns or throws. A failure here is logged: metering does
	 * not fail a step.
	 */
	onUsage?: (models: ModelUsage[]) => Promise<void>;
	/** pi's local folder. Nothing is written in it; a new empty folder when not given. */
	workDir?: string;
	now?: () => number;
}

export interface TurnStepResult {
	state: StepState;
	usage: { inputTokens: number; outputTokens: number };
	/** The step's spending, one entry per model that answered. */
	models: ModelUsage[];
	error?: string;
}

const BOX_TOOLS = ["read", "write", "edit", "ls", "grep", "find", "bash"];
const SHELL_TOOLS = ["bash_background", "bash_output", "kill_shell", "monitor"];

class StepLoader extends DefaultResourceLoader {
	constructor(
		options: ConstructorParameters<typeof DefaultResourceLoader>[0],
		private readonly prompt: TurnStepInput["prompt"],
	) {
		super(options);
	}

	override getSystemPrompt() {
		return this.prompt.preamble();
	}

	override getAppendSystemPrompt() {
		return this.prompt.sections();
	}
}

function appCallNote(session: AgentSession | undefined, call: InterruptedCall) {
	const annotations = session?.getToolDefinition(call.name)?.annotations;
	return replayRule(annotations) === "replay"
		? "it stopped before it gave a result. It only reads, or has the same effect when called again, so call it again if you still need it."
		: mayHaveRunText(call.id);
}

/** What one model spent in a step; `inputTokens` counts the cached input too, as chats.model_usage does. */
export interface ModelUsage {
	model: string;
	inputTokens: number;
	outputTokens: number;
	cacheReadTokens: number;
	cacheWriteTokens: number;
}

function stepUsage(entries: unknown[]): ModelUsage[] {
	const byModel = new Map<string, ModelUsage>();
	for (const entry of entries as {
		type: string;
		message?: AssistantMessage;
	}[]) {
		if (entry.type !== "message" || entry.message?.role !== "assistant")
			continue;
		const { model, usage } = entry.message;
		const spent = byModel.get(model) ?? {
			model,
			inputTokens: 0,
			outputTokens: 0,
			cacheReadTokens: 0,
			cacheWriteTokens: 0,
		};
		spent.inputTokens += usage.input + usage.cacheRead + usage.cacheWrite;
		spent.outputTokens += usage.output;
		spent.cacheReadTokens += usage.cacheRead;
		spent.cacheWriteTokens += usage.cacheWrite;
		byModel.set(model, spent);
	}
	return [...byModel.values()];
}

const total = (models: ModelUsage[]) => ({
	inputTokens: models.reduce((sum, m) => sum + m.inputTokens, 0),
	outputTokens: models.reduce((sum, m) => sum + m.outputTokens, 0),
});

const CHAT_POSTS = new Set(["reply", "send_update"]);

async function chatPostNote(chat: ChatActions, call: InterruptedCall) {
	const found = await chat.findByToolCall?.(call.id);
	if (found === undefined) return undefined;
	return found
		? `it was posted (message ${found.messageId}). Do not post it again.`
		: "it was not posted.";
}

const TURN_END_STATUS: Record<
	Exclude<StepState, "continue">,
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
	const rows = await input.sessionLog.read();
	const resumed = rows.some((row) => row.stepKey.startsWith(`${turn.id}:`));

	let sessionManager: SessionManager | undefined;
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
	const end = async (state: Exclude<StepState, "continue">, error?: string) => {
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

	if (await input.isSuperseded?.()) {
		await end("superseded");
		return { state: "superseded", usage: noUsage, models: [] };
	}
	if (await overDailyCap()) {
		await end("failed", DAILY_LIMIT_MESSAGE);
		return {
			state: "failed",
			usage: noUsage,
			models: [],
			error: DAILY_LIMIT_MESSAGE,
		};
	}

	const ownWorkDir = input.workDir === undefined;
	const workDir = input.workDir ?? mkdtempSync(join(tmpdir(), "dev-step-"));
	let session: AgentSession | undefined;
	let started: number | undefined;
	let logError: unknown;
	const logged = async (write: () => Promise<void>) => {
		try {
			await write();
		} catch (error) {
			logError ??= error;
		}
	};

	let asked = false;
	const api = input.chatActions.questions;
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
	});

	const logExtension = (pi: ExtensionAPI) => {
		const forward = (event: unknown) =>
			logged(() => writer.event(event as Parameters<typeof writer.event>[0]));
		pi.on("message_start", forward);
		pi.on("message_update", forward);
		pi.on("message_end", forward);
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

	const events = turn.kind === "events";
	const chat = input.chatActions;
	const withSkills = input.skills !== undefined && definition.skills.length > 0;
	const extensions: InlineExtension[] = [
		...(pdevEmbedResources({
			host: boxHostClient(input.boxHost, input.session.id),
			cwd: definition.instructions.agentDir,
			checkInterruptedCall: (call) =>
				call.name.startsWith("mcp__")
					? appCallNote(session, call)
					: CHAT_POSTS.has(call.name)
						? chatPostNote(input.chatActions, call)
						: undefined,
			durableShells: {
				monitor: true,
				followInProcess: false,
				hostNotify: true,
				...(input.onJobStarted ? { onStarted: input.onJobStarted } : {}),
			},
			agentsMd: false,
			askUserQuestion: false,
			helperAgents: false,
			skills: false,
			claudeCompat: false,
		}).extensionFactories ?? []),
		logExtension,
		...(events
			? [reportEventsExtension(chat)]
			: [
					replyExtension(chat),
					updateExtension(chat),
					questionExtension(ui.askForm),
				]),
		...(withSkills
			? [loadSkillExtension({ index: definition.skills, store: input.skills! })]
			: []),
		...(input.apps
			? [
					createMcpExtension({
						loadConfig: () => ({
							servers: input.apps!.servers as never,
							errors: [],
						}),
						createTransport: input.apps.createTransport as never,
						logPath: devNull,
					}),
					input.apps.extension,
					createToolSearchExtension(),
				]
			: []),
	] as InlineExtension[];

	try {
		sessionManager = SessionManager.inMemory(
			workDir,
			{ id: input.session.id },
			rows.map((row) => row.entry) as never,
		);
		written = sessionManager.getEntries().length;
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
			tools: [
				...BOX_TOOLS,
				...SHELL_TOOLS,
				...(events ? ["report_events"] : ["reply", "send_update", "question"]),
				...(withSkills ? ["load_skill"] : []),
				...(input.apps ? ["tool_search", "mcp__*"] : []),
			],
		}));
		started = sessionManager.getEntries().length;

		const budget = stepBudget(session.agent, {
			budgetMs: input.budgetMs ?? definition.limits.stepBudgetMs,
			now,
		});
		let superseded = false;
		let capped = false;
		endAfterToolRound(session.agent, async () => {
			if (logError || asked) return true;
			superseded = (await input.isSuperseded?.()) ?? false;
			capped = !superseded && (await overDailyCap());
			return superseded || capped;
		});

		await session.bindExtensions({
			uiContext: ui as unknown as ExtensionUIContext,
			mode: "rpc",
		});
		if (turn.step === 0 && !resumed)
			await writer.flush({ turnStart: { startedAtMs: turn.startedAtMs } });

		await session.prompt(resumed ? RESUME_TEXT : turn.input);
		await writer.flush();
		if (logError) throw logError;

		const models = stepUsage(sessionManager.getEntries().slice(started));
		const usage = total(models);
		const last = [...session.messages]
			.reverse()
			.find(
				(message): message is AssistantMessage => message.role === "assistant",
			);
		if (last?.stopReason === "error") {
			const error = last.errorMessage ?? "The model failed";
			await end("failed", error);
			return { state: "failed", usage, models, error };
		}
		if (superseded) {
			await end("superseded");
			return { state: "superseded", usage, models };
		}
		if (capped) {
			await end("failed", DAILY_LIMIT_MESSAGE);
			return { state: "failed", usage, models, error: DAILY_LIMIT_MESSAGE };
		}
		if (asked) {
			await end("asked");
			return { state: "asked", usage, models };
		}
		if (budget.ended) return { state: "continue", usage, models };
		await end("done");
		return { state: "done", usage, models };
	} finally {
		turnAbort.abort();
		const spent =
			started === undefined
				? []
				: stepUsage(sessionManager?.getEntries().slice(started) ?? []);
		if (spent.length > 0 && input.onUsage) {
			await input
				.onUsage(spent)
				.catch((error: unknown) =>
					console.error(
						`[dev-runtime] turn ${turn.id}: usage not recorded:`,
						error,
					),
				);
		}
		if (session) {
			await session.extensionRunner
				.emit({ type: "session_shutdown", reason: "quit" })
				.catch(() => {});
			session.dispose();
		}
		if (ownWorkDir) rmSync(workDir, { recursive: true, force: true });
	}
}
