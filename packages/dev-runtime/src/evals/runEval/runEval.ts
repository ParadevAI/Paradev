import { randomUUID } from "node:crypto";
import { join } from "node:path";
import {
	agentFileReader,
	agentSkillFiles,
	readAgentFiles,
} from "../../agentFiles/index.ts";
import { StepAppTransport, turnAppServers } from "../../apps/index.ts";
import type { TaskRecord } from "../../background/index.ts";
import {
	buildDevDefinition,
	type DevDefinition,
} from "../../definition/index.ts";
import { stepPrompt, turnInput } from "../../prompt/stepPrompt/index.ts";
import type { RolloverReason } from "../../rollover/index.ts";
import {
	RESUME_TEXT,
	runTurnStep,
	type StepState,
	type TurnStepModel,
	type TurnStepResult,
	writeHandoverNote,
} from "../../runTurnStep/index.ts";
import {
	buildSkillIndex,
	createSkillStore,
	type SkillStore,
	skillsPrompt,
	syncBoxSkills,
} from "../../skills/index.ts";
import {
	agentTypeNamed,
	rolePrompt,
	waitedInput,
} from "../../subagents/index.ts";
import type { EvalCase, EvalTurn } from "../evalCase/index.ts";
import type { EvalModel } from "../scriptedModel/index.ts";
import {
	EVAL_API_URL,
	evalAppRoutes,
	turnAppOf,
} from "../utils/evalApps/index.ts";
import {
	createEvalBackground,
	type HelperStep,
} from "../utils/evalBackground/index.ts";
import { type BoxCall, createEvalBox } from "../utils/evalBox/index.ts";
import { type ChatRecord, createEvalChat } from "../utils/evalChat/index.ts";
import { memoryLog } from "../utils/memoryLog/index.ts";

/** A tool call and, once it ran, its result. */
export interface ToolCallRecord {
	tool: string;
	args: Record<string, unknown>;
	result?: { isError: boolean; text: string };
}

/** What happened in one turn of an eval. */
export interface EvalTurnRun {
	steps: StepState[];
	/** The last step's state; `failed` when a step threw. */
	state: StepState;
	error?: string;
	input: string;
	prompt: string;
	calls: ToolCallRecord[];
	chat: ChatRecord;
	box: BoxCall[];
	/** Background work recorded in the turn. */
	started: TaskRecord[];
	/** What helpers were told in or after the turn. */
	helperSaw: string[];
	/** The Dev's folder after the turn. */
	files: Record<string, string>;
	rollover: RolloverReason | null;
	handover: string | null;
	/** What went wrong outside the checks: the model's script out of step, a turn that never ended. */
	problems: string[];
}

export interface EvalRun {
	name: string;
	turns: EvalTurnRun[];
}

export interface RunEvalOptions {
	model: EvalModel;
	/** A turn still going after this many steps is stopped and reported. */
	maxSteps?: number;
}

const AGENT_FILE_MAX_BYTES = 64 * 1024;
const DAILY_TOKENS = 1_000_000_000;

interface Entry {
	message?: {
		role?: string;
		toolCallId?: string;
		isError?: boolean;
		content?: unknown;
	};
}

type Part = {
	type: string;
	id?: string;
	name?: string;
	arguments?: unknown;
	text?: string;
};

const partsOf = (content: unknown): Part[] =>
	Array.isArray(content) ? (content as Part[]) : [];

function toolCallsOf(entries: unknown[]): ToolCallRecord[] {
	const calls = new Map<string, ToolCallRecord>();
	for (const { message } of entries as Entry[]) {
		if (message?.role === "assistant")
			for (const part of partsOf(message.content))
				if (part.type === "toolCall" && part.id && part.name)
					calls.set(part.id, {
						tool: part.name,
						args: (part.arguments ?? {}) as Record<string, unknown>,
					});
		const call = message?.toolCallId && calls.get(message.toolCallId);
		if (message?.role === "toolResult" && call)
			call.result = {
				isError: message.isError === true,
				text: partsOf(message.content)
					.map((part) => part.text ?? "")
					.join(""),
			};
	}
	return [...calls.values()];
}

const messageOf = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

/**
 * Runs a case's conversation through runTurnStep, as a function turn runs it: the Dev's files are read from its
 * folder through the box, its skills are put in the box on the first box call, its apps are reached through the
 * API's routes, a step ended by its budget is followed by the next, and a session due for a rollover writes its
 * handover note and is replaced. The box, the chat, the apps and the session log are all in this process.
 */
export async function runEval(
	evalCase: EvalCase,
	options: RunEvalOptions,
): Promise<EvalRun> {
	const { dev } = evalCase;
	const maxSteps = options.maxSteps ?? 5;
	const forward = {
		background: null as null | ReturnType<typeof createEvalBackground>,
	};
	const box = await createEvalBox(dev.files, async ({ jobId }) => {
		const background = forward.background;
		const sessionId = background?.sessionOf(jobId);
		if (!background || !sessionId) return;
		const report = await box
			.host({ env, recorded: false })
			.jobStatus({ sessionId, jobId, take: true });
		if (!report) return;
		if (report.lines.length > 0)
			background.notifier.matched({ jobId, lines: report.lines });
		if (report.status !== "running")
			background.notifier.exited({
				jobId,
				sessionId,
				status: report.status,
				exitCode: report.exitCode,
			});
	});
	const chat = createEvalChat();
	const apps = dev.apps ?? [];
	const routes = evalAppRoutes(apps);
	const env = { HOME: box.home, PATH: process.env.PATH ?? "/usr/bin:/bin" };
	let clock = 0;
	const now = () => clock++;
	const chatId = "eval-chat";
	const freshSession = () => ({ id: randomUUID(), ...memoryLog() });
	let session = freshSession();
	let handover: string | null = null;
	const turns: EvalTurnRun[] = [];
	const background = createEvalBackground({
		jobsDir: box.jobsDir,
		now: Date.now,
		readOutput: async (sessionId, jobId) => {
			const host = box.host({ env, recorded: false });
			let output = "";
			let offset = 0;
			for (;;) {
				const read = await host.output({
					sessionId,
					jobId,
					fromOffset: offset,
					waitMs: 0,
				});
				output += read.chunk;
				if (read.chunk === "") return output;
				offset = read.nextOffset;
			}
		},
	});
	forward.background = background;
	const kill = (sessionId: string) => async (jobId: string) => {
		await box.host({ env, recorded: false }).kill({
			sessionId,
			jobId,
		});
	};
	const helperFolders = {
		scratch: join(box.tmpDir, "dev-agents", chatId),
		read: [join(box.agentDir, "apps"), join(box.agentDir, "skills")],
	};
	let definition: DevDefinition | undefined;
	let skillStore: SkillStore | undefined;
	const appServers = (devApps: DevDefinition["apps"]) =>
		apps.length > 0
			? {
					apps: turnAppServers({
						apps: devApps,
						transport: StepAppTransport,
						apiUrl: EVAL_API_URL,
						chatId,
						turnToken: async () => ({
							token: "eval-turn-token",
							expiresAt: Number.MAX_SAFE_INTEGER,
						}),
						fetch: routes.fetch,
					}),
				}
			: {};
	const helperSaw = () =>
		[...background.helpers.values()].flatMap((helper) =>
			helper.log.rows.flatMap((row) => {
				const entry = row.entry as {
					type?: string;
					message?: { role?: string; content?: unknown };
				};
				if (entry.type !== "message" || entry.message?.role !== "user")
					return [];
				const content = entry.message.content;
				return [
					typeof content === "string"
						? content
						: (content as { text?: string }[])
								.map((part) => part.text ?? "")
								.join(""),
				];
			}),
		);
	const helperStep =
		(model: TurnStepModel, turn: EvalTurn) => (step: HelperStep) => {
			const type = agentTypeNamed(step.helper.record.agentType ?? "");
			if (!type || !definition || !skillStore)
				throw new Error("no helper type or Dev");
			const skills = definition.skills;
			const store = skillStore;
			const sessionId = step.helper.record.id;
			return runTurnStep({
				turn: {
					id: step.turnId,
					step: step.step,
					attempt: 0,
					input: step.input,
					startedAtMs: step.startedAtMs,
					kind: "notice",
				},
				session: { id: step.helper.record.id },
				definition,
				prompt: {
					preamble: () => rolePrompt(type, helperFolders),
					sections: () => [],
				},
				sessionLog: step.helper.log.log,
				box: box.host({
					env,
					prepare: (client) =>
						syncBoxSkills({
							client,
							skills,
							store,
							sessionId,
							paths: { home: box.home, drive: box.agentDir },
						}).then(() => {}),
				}),
				helper: { type, folders: helperFolders },
				skills: store,
				...appServers(definition.apps),
				commandLimits: { minMs: 50 },
				model,
				...(turn.helperStepBudgetMs === undefined
					? {}
					: { budgetMs: turn.helperStepBudgetMs }),
				steering: step.steering,
				isSuperseded: step.isSuperseded,
				runLimits: {
					modelCalls: step.budget.steps,
					untilMs: step.startedAtMs + step.budget.timeMs,
				},
				now,
			});
		};

	try {
		for (const [index, turn] of evalCase.turns.entries()) {
			const turnId = `turn-${index + 1}`;
			const steps: StepState[] = [];
			const problems: string[] = [];
			const rowsBefore = session.rows.length;
			const boxBefore = box.calls.length;
			const recordsBefore = (
				await background.host(session.id, kill(session.id)).inChat()
			).length;
			const sawBefore = helperSaw().length;
			const fresh = session.rows.length === 0;
			const notice = turn.notice ? await background.nextNotice(3_000) : null;
			if (turn.notice && notice === null)
				problems.push("no background notice came for this turn");
			const input = turnInput(
				turn.notice
					? `## Background notice\n\n${notice ?? ""}`
					: `## New message\n${dev.ownerName}: ${turn.says}`,
				{ recent: [], roster: `- ${dev.ownerName} (owner)` },
				{ fresh, handover: fresh ? handover : null },
			);
			const kind = turn.notice ? "notice" : turn.kind;
			let resumeInput: string | undefined;
			const startedAtMs = now();
			let result: TurnStepResult | undefined;
			let error: string | undefined;
			let prompt = "";
			const model = options.model.turn(turn);

			for (let step = 0; step < maxSteps; step++) {
				const readHost = box.host({ env, recorded: false });
				const files = await readAgentFiles(readHost, {
					agentDir: box.agentDir,
					chatId,
					maxBytes: AGENT_FILE_MAX_BYTES,
				});
				const store = createSkillStore({
					platform: [],
					readPlugin: async () => null,
					devFiles: agentSkillFiles(files),
				});
				const built = buildDevDefinition({
					devId: "eval-dev",
					chatId,
					dev: { kind: "personal", name: dev.name, description: "" },
					groupName: null,
					ownerName: dev.ownerName,
					ownerOneToOne: true,
					devAsk: false,
					apps: apps.map(turnAppOf),
					skills: await buildSkillIndex({ store, plugins: [] }),
					dailyTokens: DAILY_TOKENS,
				});
				definition = {
					...built,
					instructions: { ...built.instructions, agentDir: box.agentDir },
				};
				skillStore = store;
				const stepPromptParts = stepPrompt(
					definition,
					agentFileReader(files, box.agentDir),
				);
				if (step === 0)
					prompt = [
						stepPromptParts.preamble(),
						...stepPromptParts.sections(),
						...skillsPrompt(definition.skills),
					].join("\n\n");
				const sessionId = session.id;
				const skills = definition.skills;
				const stepBox = box.host({
					env,
					prepare: (client) =>
						syncBoxSkills({
							client,
							skills,
							store,
							sessionId,
							paths: { home: box.home, drive: box.agentDir },
						}).then(() => {}),
				});
				try {
					result = await runTurnStep({
						turn: {
							id: turnId,
							step,
							attempt: 0,
							input,
							...(resumeInput ? { resumeInput } : {}),
							startedAtMs,
							...(kind ? { kind } : {}),
						},
						session: { id: session.id },
						definition,
						prompt: stepPromptParts,
						sessionLog: session.log,
						box: stepBox,
						chatActions: chat.actions,
						model,
						...(turn.stepBudgetMs === undefined
							? {}
							: { budgetMs: turn.stepBudgetMs }),
						...appServers(definition.apps),
						skills: store,
						background: background.host(session.id, kill(session.id)),
						subagents: background.subagents(session.id, turnId),
						jobsDir: box.jobsDir,
						commandLimits: { minMs: 50 },
						...(evalCase.rollover ? { rollover: evalCase.rollover } : {}),
						now,
					});
				} catch (thrown) {
					error = messageOf(thrown);
					steps.push("failed");
					break;
				}
				steps.push(result.state);
				if (result.state === "waiting") {
					await background.runHelpers(
						{ waitingTurnId: turnId },
						helperStep(model, turn),
					);
					resumeInput = waitedInput(background.takeWaited(turnId));
					continue;
				}
				resumeInput = RESUME_TEXT;
				if (result.state !== "continue") break;
			}
			if (steps.at(-1) === "continue")
				problems.push(`the turn was still going after ${maxSteps} steps`);
			problems.push(...options.model.problems(turn));
			if (turn.helpers) {
				const helperModel = options.model.helpers(turn);
				await background.runHelpers(
					"background",
					helperStep(helperModel, turn),
					turn.helperSteps,
				);
				problems.push(
					...options.model.problems(turn).map((p) => `helpers: ${p}`),
				);
			}

			const entries = session.rows.slice(rowsBefore).map((row) => row.entry);
			let note: string | null = null;
			const rollover = result?.rollover ?? null;
			if (rollover && !error) {
				try {
					note =
						rollover === "overflow"
							? null
							: (
									await writeHandoverNote({
										sessionId: session.id,
										entries: session.rows.map((row) => row.entry),
										model: options.model.handover(turn),
										prompt: { preamble: () => prompt, sections: () => [] },
									})
								).note;
				} catch (thrown) {
					problems.push(`the handover note failed: ${messageOf(thrown)}`);
				}
				handover = note;
				session = freshSession();
			}

			turns.push({
				steps,
				state: error ? "failed" : (steps.at(-1) ?? "failed"),
				...(error || result?.error ? { error: error ?? result?.error } : {}),
				input,
				prompt,
				calls: toolCallsOf(entries),
				chat: chat.take(),
				box: box.calls.slice(boxBefore),
				started: (await background.host(session.id, kill(session.id)).inChat())
					.slice(0, -recordsBefore || undefined)
					.reverse(),
				helperSaw: helperSaw().slice(sawBefore),
				files: box.files(),
				rollover,
				handover: note,
				problems,
			});
		}
	} finally {
		await box.close();
	}
	return { name: evalCase.name, turns };
}
