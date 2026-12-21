import { randomUUID } from "node:crypto";
import type { JobStatus } from "@superset_sh/harness/embed";
import {
	type BackgroundHost,
	commandEnd,
	jobLogPath,
	monitorEnd,
	monitorEvent,
	noticeText,
	type TaskRecord,
} from "../../../background/index.ts";
import { DEFAULT_COMMAND_LIMITS } from "../../../backgroundTools/index.ts";
import type { Steering, TurnStepResult } from "../../../runTurnStep/index.ts";
import {
	type AgentRun,
	agentEnd,
	DEFAULT_LIMITS,
	inTurnResult,
	runBudget,
	type SubagentActions,
} from "../../../subagents/index.ts";
import { memoryLog } from "../memoryLog/index.ts";

/** One step of a helper's run, as runEval runs it. */
export interface HelperStep {
	helper: EvalHelper;
	step: number;
	/** The run's first input; later steps of the run go on from it. */
	input: string;
	turnId: string;
	startedAtMs: number;
	budget: { steps: number; timeMs: number };
	steering: Steering;
	isSuperseded: () => Promise<boolean>;
}

export interface EvalHelper {
	record: TaskRecord;
	log: ReturnType<typeof memoryLog>;
	/** The current run, while it works. */
	run: {
		input: string;
		turnId: string;
		step: number;
		steps: number;
		startedAtMs: number;
		waitingTurnId: string | null;
	} | null;
	unread: { id: string; text: string }[];
	output: string;
}

/**
 * The API's background work for an eval, in this process: commands, monitors and helpers recorded in memory, each
 * end a `<task-notification>` notice, as chats.jobs and notice turns keep them. Helpers run only when runEval drives
 * them, so a case decides when their steps happen.
 */
export function createEvalBackground(options: {
	jobsDir: string;
	readOutput: (sessionId: string, jobId: string) => Promise<string>;
	now: () => number;
}) {
	const records: (TaskRecord & { lifeMs?: number })[] = [];
	const helpers = new Map<string, EvalHelper>();
	const notices: string[] = [];
	const pending = new Set<Promise<void>>();
	const waitedResults = new Map<string, string[]>();

	const notice = (record: TaskRecord, end: Parameters<typeof noticeText>[1]) =>
		notices.push(noticeText(record, end));

	function track(work: Promise<void>) {
		pending.add(work);
		void work.finally(() => pending.delete(work));
	}

	/** A job's end, as its box confirmed it. */
	function exited(event: {
		jobId: string;
		sessionId: string;
		status: JobStatus;
		exitCode: number | null;
	}) {
		const record = records.find((r) => r.id === event.jobId);
		if (record?.status !== "running" || record.kind === "agent") return;
		record.status = event.exitCode === 0 ? "completed" : "failed";
		track(
			options.readOutput(event.sessionId, event.jobId).then((output) => {
				const outputFile = jobLogPath(
					options.jobsDir,
					event.sessionId,
					event.jobId,
				);
				const how = event.status === "timed_out" ? "expired" : "exited";
				const lifeMs = record.lifeMs ?? 0;
				notice(
					record,
					record.kind === "monitor"
						? monitorEnd({
								description: record.description,
								exitCode: event.exitCode,
								how,
								lifeMs,
								perHour: DEFAULT_COMMAND_LIMITS.monitorPerHour,
								outputFile,
								output,
							})
						: commandEnd({
								description: record.description,
								exitCode: event.exitCode,
								how,
								lifeMs,
								outputFile,
								output,
							}),
				);
			}),
		);
	}

	/** A monitor's lines, as its box gave them. */
	function matched(event: { jobId: string; lines: string[] }) {
		const record = records.find((r) => r.id === event.jobId);
		if (record?.kind !== "monitor" || record.status !== "running") return;
		notice(record, monitorEvent(record.description, event.lines));
	}

	function host(sessionId: string, kill: (id: string) => Promise<void>) {
		const background: BackgroundHost = {
			async start(record) {
				if (records.some((r) => r.id === record.id)) return true;
				const running = records.filter(
					(r) => r.kind === record.kind && r.status === "running",
				).length;
				if (record.limit !== undefined && running >= record.limit) return false;
				records.unshift({
					id: record.id,
					kind: record.kind,
					sessionId,
					description: record.description,
					background: true,
					status: "running",
					startedAt: new Date(options.now()).toISOString(),
					lifeMs: record.lifeMs,
				});
				return true;
			},
			async stop(id) {
				const record = records.find((r) => r.id === id);
				if (record?.status !== "running") return undefined;
				record.status = "stopped";
				if (record.kind !== "agent") await kill(id);
				return {};
			},
			get: async (ref) => records.find((r) => r.id === ref || r.name === ref),
			inChat: async () => [...records],
			running: async (kind) =>
				records.filter((r) => r.kind === kind && r.status === "running").length,
		};
		return background;
	}

	function begin(
		helper: EvalHelper,
		input: string,
		waitingTurnId: string | null,
	) {
		helper.record.status = "running";
		helper.record.background = waitingTurnId === null;
		helper.run = {
			input,
			turnId: `run-${randomUUID()}`,
			step: 0,
			steps: 0,
			startedAtMs: options.now(),
			waitingTurnId,
		};
	}

	function subagents(sessionId: string, turnId: string): SubagentActions {
		return {
			async start(input) {
				if (
					input.background &&
					records.filter(
						(r) => r.kind === "agent" && r.status === "running" && r.background,
					).length >= DEFAULT_LIMITS.background
				)
					throw new Error(
						`${DEFAULT_LIMITS.background} agents are working in the background already. Don't retry: wait for one's notice, or do this yourself.`,
					);
				const id = randomUUID();
				const record: TaskRecord = {
					id,
					...(input.name ? { name: input.name } : {}),
					kind: "agent",
					sessionId,
					description: input.description,
					agentType: input.type,
					background: input.background,
					status: "running",
					startedAt: new Date(options.now()).toISOString(),
				};
				records.unshift(record);
				const helper: EvalHelper = {
					record,
					log: memoryLog(),
					run: null,
					unread: [],
					output: "",
				};
				helpers.set(id, helper);
				begin(helper, input.prompt, input.background ? null : turnId);
				return { id };
			},
			async message(input) {
				const helper = helpers.get(input.id);
				if (!helper) throw new Error(`No agent ${input.id} in this chat.`);
				if (helper.record.status === "running") {
					helper.unread.push({
						id: randomUUID(),
						text: input.message,
					});
					return "queued";
				}
				begin(helper, input.message, input.background ? null : turnId);
				return "started";
			},
		};
	}

	/** Ends a helper's run: a notice from the background, or a result for the turn that waits. */
	function end(
		helper: EvalHelper,
		result: TurnStepResult | { state: "superseded" },
	) {
		const run = helper.run;
		if (!run) return;
		helper.run = null;
		const stopped =
			result.state === "superseded" || helper.record.status === "stopped";
		helper.record.status = stopped
			? "stopped"
			: result.state === "failed"
				? "failed"
				: "completed";
		if ("answer" in result && result.answer !== undefined)
			helper.output = result.answer;
		const ended: AgentRun = {
			id: helper.record.id,
			...(helper.record.name ? { name: helper.record.name } : {}),
			type: helper.record.agentType ?? "researcher",
			description: helper.record.description,
			status: helper.record.status as AgentRun["status"],
			output: helper.output,
			...("error" in result && result.error ? { error: result.error } : {}),
			steps: run.steps,
			ms: options.now() - run.startedAtMs,
		};
		if (run.waitingTurnId) {
			const list = waitedResults.get(run.waitingTurnId) ?? [];
			list.push(inTurnResult(ended));
			waitedResults.set(run.waitingTurnId, list);
			return;
		}
		if (!stopped) notice(helper.record, agentEnd(ended));
	}

	/** Runs helpers' steps: those a turn waits for, or those in the background; at most `steps` each, else to their end. */
	async function runHelpers(
		which: { waitingTurnId: string } | "background",
		runStep: (step: HelperStep) => Promise<TurnStepResult>,
		steps = Number.POSITIVE_INFINITY,
		canBackground = true,
	) {
		const chosen = [...helpers.values()].filter((h) =>
			which === "background"
				? h.run && h.run.waitingTurnId === null
				: h.run?.waitingTurnId === which.waitingTurnId,
		);
		for (const helper of chosen) {
			for (let taken = 0; taken < steps && helper.run; taken++) {
				const run = helper.run;
				if (helper.record.status !== "running") {
					end(helper, { state: "superseded" });
					break;
				}
				const result = await runStep({
					helper,
					step: run.step,
					input: run.input,
					turnId: run.turnId,
					startedAtMs: run.startedAtMs,
					budget: runBudget(canBackground),
					steering: {
						unread: async () => helper.unread,
						read: async (ids) => {
							helper.unread = helper.unread.filter(
								(message) => !ids.includes(message.id),
							);
						},
					},
					isSuperseded: async () => helper.record.status !== "running",
				});
				run.step++;
				run.steps += result.modelCalls;
				if (result.state !== "continue") end(helper, result);
			}
		}
	}

	return {
		host,
		subagents,
		helpers,
		runHelpers,
		/** The results a turn waited for, taken once. */
		takeWaited(turnId: string) {
			const list = waitedResults.get(turnId) ?? [];
			waitedResults.delete(turnId);
			return list;
		},
		notifier: { exited, matched },
		/** The session that started a command or monitor; undefined for one not in the background. */
		sessionOf: (jobId: string) =>
			records.find((r) => r.id === jobId && r.kind !== "agent")?.sessionId,
		/** The oldest notice, once one came; null after `waitMs`. */
		async nextNotice(waitMs: number) {
			const until = Date.now() + waitMs;
			while (notices.length === 0 && Date.now() < until) {
				await Promise.all([...pending]);
				if (notices.length === 0) await new Promise((r) => setTimeout(r, 5));
			}
			return notices.shift() ?? null;
		},
		pendingNotices: () => notices.length,
	};
}

export type EvalBackground = ReturnType<typeof createEvalBackground>;
