import { createHash } from "node:crypto";
import { db, dbWs } from "@superset/db/client";
import {
	chatsAgents,
	chatsHelpers,
	chatsSessions,
	chatsTurns,
} from "@superset/db/schema";
import { readAgentFiles } from "@superset/dev-runtime/agentFiles";
import { StepAppTransport, turnAppServers } from "@superset/dev-runtime/apps";
import { noticeText } from "@superset/dev-runtime/background";
import { AGENT_DIR } from "@superset/dev-runtime/definition";
import {
	type ModelUsage,
	runTurnStep,
} from "@superset/dev-runtime/runTurnStep";
import {
	type SessionLogClient,
	SessionLogGone,
} from "@superset/dev-runtime/sessionLog";
import { syncBoxSkills } from "@superset/dev-runtime/skills";
import {
	type AgentRun,
	agentEnd,
	agentTypeNamed,
	DEFAULT_LIMITS,
	type HelperResult,
	helperResultEntry,
	helperResultKey,
	helperResultOf,
	inTurnResult,
	movedToBackground,
	rolePrompt,
	runBudget,
	type SubagentActions,
} from "@superset/dev-runtime/subagents";
import type { SubagentFolders } from "@superset/dev-runtime/subagentTools";
import { and, asc, count, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { inPlace, type Place } from "../threads/place";
import { recordUsage, spentTodaySql } from "./box-api";
import type { BoxClaims } from "./box-auth";
import { devBoxClient } from "./box-exec";
import { commandTokenMs, signTurnToken } from "./box-tokens";
import { resolveTurnDev } from "./dev-definition";
import {
	enqueueNoticeTurn,
	ensureBox,
	isTurnSettled,
	runtimeForTurn,
	stopIfIdle,
	type TurnDeps,
	TurnNotStarted,
} from "./engine";
import { STEP_MAX_MS } from "./flow";
import type { HelperOutcome, HelperRun, HelperStepResult } from "./helper-flow";
import { scheduleIdleStop } from "./idle-stop";
import { stepChecks } from "./step-checks";
import { archiveSessionLog, dropEndedHelpers, tidyDev } from "./tidy";

/** Helpers of one Dev that may work in the background at once, across its chats. */
export const MAX_BACKGROUND_HELPERS = DEFAULT_LIMITS.background;
/** Helpers one turn may keep working in it at once. */
export const MAX_IN_TURN_HELPERS = DEFAULT_LIMITS.concurrent;
/** How long a helper's run has to take it before it counts as lost. */
export const HELPER_CLAIM_MS = 2 * 60_000;
/** A helper that works for longer than this lost its run: no run keeps one that long. */
const STALE_HELPER_MS =
	Math.max(DEFAULT_LIMITS.timeMs, DEFAULT_LIMITS.backgroundTimeMs) +
	STEP_MAX_MS +
	60_000;

/** The Dev's turn that starts or messages a helper, in the session it runs in. */
export interface HelperParent extends Place {
	agentId: string;
	sessionId: string;
	turnId: string;
	userId: string | null;
	/** Whether the turn may move work to the background: a chat's own turn. */
	canBackground: boolean;
}

export type HelperRow = typeof chatsHelpers.$inferSelect;
type HelperType = HelperRow["type"];
type HelperTx = Parameters<Parameters<typeof dbWs.transaction>[0]>[0];

const nowOf = (deps: Pick<TurnDeps, "now">) => deps.now?.() ?? new Date();

/** The same id for the same call, so a retried `agent` finds the helper it started. */
export function helperId(parentSessionId: string, toolCallId: string): string {
	const hex = createHash("sha256")
		.update(`${parentSessionId}:${toolCallId}`)
		.digest("hex");
	return [
		hex.slice(0, 8),
		hex.slice(8, 12),
		`4${hex.slice(13, 16)}`,
		`${((Number.parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}`,
		hex.slice(20, 32),
	].join("-");
}

/** A helper's scratch folder and the Dev's folders it may read, in the box. */
export const helperFolders = (groupId: string): SubagentFolders => ({
	scratch: `/tmp/dev-agents/${groupId}`,
	read: [`${AGENT_DIR}/apps`, `${AGENT_DIR}/skills`],
});

const NOT_HERE = "helpers don't run in this deployment";

/** The helper's session log, where its tasks, the Dev's messages and its results are. */
function helperLog(deps: TurnDeps, sessionId: string): SessionLogClient {
	const fn = deps.functionTurns;
	if (!fn) throw new Error(NOT_HERE);
	return fn.sessionLog(sessionId);
}

/** The Dev's helper sessions, in one place when it is given. */
export const helperSessionsOf = (agentId: string, place?: Place) =>
	db
		.select({ id: chatsSessions.id })
		.from(chatsSessions)
		.where(
			and(
				eq(chatsSessions.agentId, agentId),
				eq(chatsSessions.kind, "helper"),
				place ? inPlace(chatsSessions, place) : undefined,
			),
		);

export const runningHelpers = (agentId: string) =>
	and(
		inArray(chatsHelpers.sessionId, helperSessionsOf(agentId)),
		eq(chatsHelpers.status, "running"),
	);

const FULL = `${MAX_BACKGROUND_HELPERS} agents are working in the background already. Don't retry: wait for one's notice, or do this yourself.`;
const TURN_FULL = `${MAX_IN_TURN_HELPERS} agents are working in this turn already, the most at once. Start this one in the background, or after their results come.`;

/** Whether one more helper may work: all the Dev's working helpers, as any may move to the background, or this turn's own. */
async function hasRoom(
	tx: HelperTx,
	parent: HelperParent,
	background: boolean,
): Promise<string | null> {
	const [working] = await tx
		.select({ n: count() })
		.from(chatsHelpers)
		.where(
			and(
				runningHelpers(parent.agentId),
				background ? undefined : eq(chatsHelpers.waitingTurnId, parent.turnId),
			),
		);
	const n = working?.n ?? 0;
	if (background) return n >= MAX_BACKGROUND_HELPERS ? FULL : null;
	return n >= MAX_IN_TURN_HELPERS ? TURN_FULL : null;
}

const lockDev = (tx: HelperTx, agentId: string) =>
	tx
		.select({ id: chatsAgents.id })
		.from(chatsAgents)
		.where(eq(chatsAgents.id, agentId))
		.for("update");

function helperTypeOf(name: string): HelperType {
	const type = agentTypeNamed(name);
	if (!type) throw new Error(`No helper type ${name}`);
	return type.name as HelperType;
}

/**
 * Starts a helper: its session and its row, under the Dev's row lock so the
 * limits hold, then its run. A retried call returns the helper it started.
 */
export async function startHelper(
	deps: TurnDeps,
	parent: HelperParent,
	input: Parameters<SubagentActions["start"]>[0],
): Promise<{ id: string }> {
	const id = helperId(parent.sessionId, input.toolCallId);
	const type = helperTypeOf(input.type);
	const run = helperRun(deps, parent, { id, type, prompt: input.prompt });
	let lost: LostHelper[] = [];
	const claimed = await dbWs.transaction(async (tx) => {
		await lockDev(tx, parent.agentId);
		lost = await markLostHelpers(tx, parent.agentId, nowOf(deps));
		const [known] = await tx
			.select({ id: chatsHelpers.sessionId })
			.from(chatsHelpers)
			.where(eq(chatsHelpers.sessionId, id));
		if (known) return "known" as const;
		const full = await hasRoom(tx, parent, input.background);
		if (full) return full;
		await tx.insert(chatsSessions).values({
			id,
			agentId: parent.agentId,
			groupId: parent.groupId,
			threadId: parent.threadId,
			kind: "helper",
			parentSessionId: parent.sessionId,
		});
		await tx.insert(chatsHelpers).values({
			sessionId: id,
			type,
			name: input.name ?? null,
			description: input.description,
			userId: parent.userId,
			waitingTurnId: input.background ? null : parent.turnId,
			startedAt: nowOf(deps),
			runId: run.turnId,
		});
		return "new" as const;
	});
	await noticeLostHelpers(deps, lost);
	if (claimed !== "new" && claimed !== "known") throw new Error(claimed);
	if (claimed === "new") await deps.turnRuns.runHelper(run);
	return { id };
}

/**
 * Tells a helper of this Dev in this chat more: the message goes into its
 * session log, once per `send_message` call. A working one reads it before
 * its next step. An ended one takes it as the input of its next run, with its
 * history, under the Dev's row lock so the limits hold; one whose log has
 * expired is as if it were not there. The helper's row is
 * held while the message is written, so its end, which reports the messages
 * it did not read, comes after it.
 */
export async function messageHelper(
	deps: TurnDeps,
	parent: HelperParent,
	input: Parameters<SubagentActions["message"]>[0],
): Promise<"queued" | "started"> {
	const runId = crypto.randomUUID();
	const message = {
		messageId: helperId(input.id, input.toolCallId),
		text: input.message,
	};
	let lost: LostHelper[] = [];
	const claimed = await dbWs.transaction(async (tx) => {
		await lockDev(tx, parent.agentId);
		lost = await markLostHelpers(tx, parent.agentId, nowOf(deps));
		const [helper] = UUID.test(input.id)
			? await tx
					.select()
					.from(chatsHelpers)
					.where(
						and(
							eq(chatsHelpers.sessionId, input.id),
							inArray(
								chatsHelpers.sessionId,
								helperSessionsOf(parent.agentId, parent),
							),
						),
					)
					.for("update")
			: [];
		const unknown = { refused: `No agent ${input.id} in this chat.` };
		if (!helper) return unknown;
		const send = () =>
			helperLog(deps, helper.sessionId)
				.sendMessage(message)
				.then(
					() => true,
					(error: unknown) => {
						if (error instanceof SessionLogGone) return false;
						throw error;
					},
				);
		if (helper.status === "running")
			return (await send()) ? { helper, how: "queued" as const } : unknown;
		const full = await hasRoom(tx, parent, input.background);
		if (full) return { refused: full };
		if (!(await send())) return unknown;
		await tx
			.update(chatsHelpers)
			.set({
				status: "running",
				stopReason: null,
				userId: parent.userId,
				waitingTurnId: input.background ? null : parent.turnId,
				startedAt: nowOf(deps),
				endedAt: null,
				claimedAt: null,
				runId,
			})
			.where(eq(chatsHelpers.sessionId, helper.sessionId));
		return { helper, how: "started" as const };
	});
	await noticeLostHelpers(deps, lost);
	if ("refused" in claimed) throw new Error(claimed.refused);
	if (claimed.how === "started")
		await deps.turnRuns.runHelper(
			helperRun(
				deps,
				parent,
				{ id: claimed.helper.sessionId, type: claimed.helper.type, prompt: "" },
				runId,
			),
		);
	return claimed.how;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function helperRun(
	deps: TurnDeps,
	parent: HelperParent,
	helper: { id: string; type: string; prompt: string },
	runId: string = crypto.randomUUID(),
): HelperRun {
	return {
		agentId: parent.agentId,
		groupId: parent.groupId,
		threadId: parent.threadId,
		sessionId: helper.id,
		type: helper.type,
		turnId: runId,
		parentTurnId: parent.turnId,
		userId: parent.userId,
		prompt: helper.prompt,
		startedAt: nowOf(deps).toISOString(),
		budget: runBudget(parent.canBackground),
	};
}

/** The agent tools of a Dev's step. */
export function subagentActions(
	deps: TurnDeps,
	parent: HelperParent,
): SubagentActions {
	return {
		start: (input) => startHelper(deps, parent, input),
		message: (input) => messageHelper(deps, parent, input),
		async findStarted(toolCallId) {
			const id = helperId(parent.sessionId, toolCallId);
			const [known] = await db
				.select({ waitingTurnId: chatsHelpers.waitingTurnId })
				.from(chatsHelpers)
				.where(eq(chatsHelpers.sessionId, id));
			return known
				? { id, inTurn: known.waitingTurnId === parent.turnId }
				: null;
		},
	};
}

/**
 * Whether this run still owns the helper (a stopped helper, or a deleted
 * chat, Dev or parent session, stops it), and what its payer spent today.
 */
function helperChecks(
	run: Pick<HelperRun, "sessionId" | "turnId">,
	claims: BoxClaims,
	now: () => Date,
) {
	return stepChecks(async () => {
		const [helper] = await db
			.select({ spent: spentTodaySql(claims, now()) })
			.from(chatsHelpers)
			.where(
				and(
					eq(chatsHelpers.sessionId, run.sessionId),
					eq(chatsHelpers.status, "running"),
					eq(chatsHelpers.runId, run.turnId),
				),
			);
		return { superseded: !helper, spent: Number(helper?.spent ?? 0) };
	});
}

/** The messages an ended helper never read, as text, marked read so its end reports them once. */
async function takeHelperMessages(log: SessionLogClient): Promise<string[]> {
	const unread = await log.unread();
	await log.markRead(unread.map((message) => message.id));
	return unread.map((message) => message.text);
}

/** What the helper's run ended with, from its log; null before its end. */
async function helperResult(
	deps: TurnDeps,
	helper: Pick<HelperRow, "sessionId" | "runId">,
): Promise<HelperResult | null> {
	if (!deps.functionTurns) return null;
	return helperResultOf(
		await helperLog(deps, helper.sessionId).readStep(
			helperResultKey(helper.runId),
		),
	);
}

const AGENT_FILE_MAX_BYTES = 64 * 1024;

/** The run's first step takes the helper; a helper marked lost or given to a newer run meanwhile is not taken. A retried step takes it again. */
async function claimHelper(
	run: Pick<HelperRun, "sessionId" | "turnId">,
	now: Date,
): Promise<boolean> {
	const claimed = await db
		.update(chatsHelpers)
		.set({ claimedAt: sql`coalesce(${chatsHelpers.claimedAt}, ${now})` })
		.where(
			and(
				eq(chatsHelpers.sessionId, run.sessionId),
				eq(chatsHelpers.status, "running"),
				eq(chatsHelpers.runId, run.turnId),
			),
		)
		.returning({ id: chatsHelpers.sessionId });
	return claimed.length > 0;
}

const NOT_STARTED = "its run never started";
const STOPPED = "its run stopped";
const AT_LIMIT =
	"it reached its limit of steps or time. `send_message` to it lets it go on with everything it did";

type LostHelper = HelperRow & { agentId: string } & Place;

/** Marks lost the Dev's helpers that stayed running with no run to take them, or whose run died. */
async function markLostHelpers(
	tx: HelperTx,
	agentId: string,
	now: Date,
): Promise<LostHelper[]> {
	const lost = await tx
		.update(chatsHelpers)
		.set({ status: "ended", stopReason: "lost", endedAt: now })
		.where(
			and(
				runningHelpers(agentId),
				or(
					and(
						isNull(chatsHelpers.claimedAt),
						lt(
							chatsHelpers.startedAt,
							new Date(now.getTime() - HELPER_CLAIM_MS),
						),
					),
					lt(chatsHelpers.startedAt, new Date(now.getTime() - STALE_HELPER_MS)),
				),
			),
		)
		.returning();
	if (lost.length === 0) return [];
	const sessions = await tx
		.select({
			id: chatsSessions.id,
			groupId: chatsSessions.groupId,
			threadId: chatsSessions.threadId,
		})
		.from(chatsSessions)
		.where(
			inArray(
				chatsSessions.id,
				lost.map((helper) => helper.sessionId),
			),
		);
	return lost.map((helper) => {
		const session = sessions.find((row) => row.id === helper.sessionId);
		return {
			...helper,
			agentId,
			groupId: session?.groupId ?? "",
			threadId: session?.threadId ?? null,
		};
	});
}

/** How a helper's last run ended, from its closed row and the result in its log. */
export function agentRunOf(
	helper: HelperRow,
	result: HelperResult | null,
): AgentRun {
	const reason = helper.stopReason;
	const status =
		reason === "stopped"
			? "stopped"
			: reason === "lost"
				? "lost"
				: reason === "completed"
					? "completed"
					: "failed";
	const limited = reason === "limit";
	const error = limited
		? AT_LIMIT
		: reason === "lost"
			? helper.claimedAt
				? STOPPED
				: NOT_STARTED
			: status === "failed"
				? result?.error
				: undefined;
	return {
		id: helper.sessionId,
		...(helper.name ? { name: helper.name } : {}),
		type: helper.type,
		description: helper.description,
		status,
		output:
			(status === "failed" || status === "lost") && !limited
				? ""
				: (result?.answer ?? ""),
		...(error ? { error } : {}),
		steps: result?.steps ?? 0,
		ms:
			(helper.endedAt ?? helper.startedAt).getTime() -
			helper.startedAt.getTime(),
	};
}

/** Whose turn started a job, who is charged for its notice turn, and the thread the turn was in. */
async function startOfJob(
	turnId: string | null,
): Promise<{ userId: string | null; threadId: string | null }> {
	const [turn] = turnId
		? await db
				.select({ userId: chatsTurns.userId, threadId: chatsTurns.threadId })
				.from(chatsTurns)
				.where(eq(chatsTurns.id, turnId))
		: [];
	return turn ?? { userId: null, threadId: null };
}

/**
 * A notice turn in the place of the work's session, with Claude Code's `<task-notification>`; `userId` is charged for it.
 * One that could not be stored throws, so its step sends it again. One that did not start has told the chat already.
 */
async function noticeTurn(
	deps: TurnDeps,
	work: { id: string; agentId: string; userId: string | null } & Place,
	text: string,
	runtime?: ReturnType<typeof runtimeForTurn>,
): Promise<void> {
	await enqueueNoticeTurn(deps, work, text, runtime, null).catch(
		(error: unknown) => {
			if (!(error instanceof TurnNotStarted)) throw error;
			console.error(
				`[chats] work ${work.id} of ${work.agentId}: no notice:`,
				error,
			);
		},
	);
}

/** A notice turn for a job, charged to the person whose turn started it. */
export async function sendTaskNotice(
	deps: TurnDeps,
	job: { id: string; agentId: string; groupId: string; turnId: string | null },
	text: string,
	runtime?: ReturnType<typeof runtimeForTurn>,
): Promise<void> {
	await noticeTurn(
		deps,
		{ ...job, ...(await startOfJob(job.turnId)) },
		text,
		runtime,
	);
}

/** Tells the Dev that these helpers' runs never started or stopped: a turn that waits for one reads it, the rest come as notices. */
async function noticeLostHelpers(
	deps: TurnDeps,
	lost: LostHelper[],
): Promise<void> {
	await Promise.all([
		...lost.map((helper) => archiveSessionLog(deps, helper.sessionId)),
		...lost.map(async (helper) => {
			if (helper.waitingTurnId && !(await isTurnSettled(helper.waitingTurnId)))
				return deps.turnRuns.agentsEnded(helper.waitingTurnId);
			if (helper.waitingTurnId && !(await mayNotice(helper.waitingTurnId)))
				return;
			const unread = deps.functionTurns
				? await takeHelperMessages(helperLog(deps, helper.sessionId))
				: [];
			await noticeTurn(
				deps,
				{ ...helper, id: helper.sessionId },
				noticeText(
					{ id: helper.sessionId, kind: "agent" },
					agentEnd({ ...agentRunOf(helper, null), unread }),
				),
			).catch((error: unknown) =>
				console.error(
					`[chats] lost helper ${helper.sessionId}: no notice:`,
					error,
				),
			);
		}),
	]);
}

/**
 * Helpers of the Dev that stayed running with no run to take them, as a
 * crash between storing a helper and starting its run leaves them, or whose
 * run died: each is lost, and the Dev hears so in a notice. Returns how many
 * there were.
 */
export async function endLostHelpers(
	deps: TurnDeps,
	agentId: string,
): Promise<number> {
	const lost = await dbWs.transaction((tx) =>
		markLostHelpers(tx, agentId, nowOf(deps)),
	);
	await noticeLostHelpers(deps, lost);
	return lost.length;
}

/**
 * The idle stop, after the Dev's ended work is tidied and any lost helper is
 * ended: its notice brings a turn, whose end schedules the stop again.
 */
export async function stopIdleDev(
	deps: TurnDeps,
	agentId: string,
): Promise<boolean> {
	await tidyDev(deps, agentId);
	if ((await endLostHelpers(deps, agentId)) > 0) return false;
	return stopIfIdle(deps, agentId);
}

/**
 * One step of a helper's run: runTurnStep in helper mode on the helper's
 * session, on the Dev's box. It has its type's role prompt and tools, the
 * Dev's skills and apps, and `bash` in its folder, never the Dev's prompt,
 * chat or memory. Each command has its own token for its time limit.
 * The Dev's messages in its log are read before each model call; a run that
 * a message started has no other input.
 */
export async function runHelperStep(
	deps: TurnDeps,
	run: HelperRun,
	step: number,
	attempt: number,
): Promise<HelperStepResult> {
	const fn = deps.functionTurns;
	if (!fn) return { state: "failed", error: NOT_HERE };
	const type = agentTypeNamed(run.type);
	if (!type) return { state: "failed", error: `no helper type ${run.type}` };
	const claims: BoxClaims = {
		agentId: run.agentId,
		groupId: run.groupId,
		threadId: run.threadId ?? null,
		userId: run.userId,
		turnId: run.parentTurnId,
	};
	const now = () => nowOf(deps);
	const checks = helperChecks(run, claims, now);
	const working =
		step === 0 ? await claimHelper(run, now()) : !(await checks.isSuperseded());
	if (!working) return { state: "superseded" };
	checks.readAhead();
	const openBox = () => ensureBox(deps, run.agentId);
	const readHost = devBoxClient(deps, run.agentId, openBox);
	const { definition, store } = await resolveTurnDev(
		{
			devId: run.agentId,
			turnId: run.parentTurnId,
			turn: {
				agentId: run.agentId,
				groupId: run.groupId,
				parentTurnId: null,
			},
		},
		{
			readFiles: () =>
				readAgentFiles(readHost, {
					chatId: run.groupId,
					maxBytes: AGENT_FILE_MAX_BYTES,
				}),
			readPlugin: fn.readPlugin,
		},
	);
	const folders = helperFolders(run.groupId);
	const startedAtMs = new Date(run.startedAt).getTime();
	const untilMs = startedAtMs + run.budget.timeMs;
	const turnToken = async (ttlMs?: number) =>
		signTurnToken(await deps.boxKeys(), {
			turnId: run.parentTurnId,
			agentId: run.agentId,
			groupId: run.groupId,
			helperId: run.sessionId,
			now: now().getTime(),
			...(ttlMs === undefined ? {} : { ttlMs }),
		});
	const box = devBoxClient(deps, run.agentId, openBox, {
		env: {
			...definition.boxEnv,
			...(deps.boxApiUrl ? { DEV_API_URL: deps.boxApiUrl } : {}),
			DEV_GROUP_ID: run.groupId,
		},
		commandEnv: async ({ maxRuntimeMs }) => ({
			DEV_TURN_TOKEN: (
				await turnToken(commandTokenMs(maxRuntimeMs, untilMs - now().getTime()))
			).token,
		}),
		prepare: async (client) => {
			await client.mkdir({ path: folders.scratch });
			await syncBoxSkills({
				client,
				skills: definition.skills,
				store,
				sessionId: run.sessionId,
			});
		},
	});
	const apps =
		definition.apps.length > 0
			? turnAppServers({
					apps: definition.apps,
					transport: StepAppTransport,
					apiUrl: fn.apiUrl,
					chatId: run.groupId,
					turnToken,
				})
			: undefined;
	const log = fn.sessionLog(run.sessionId);
	const result = await runTurnStep({
		turn: {
			id: run.turnId,
			step,
			attempt,
			input: run.prompt,
			startedAtMs,
			kind: "notice",
		},
		session: { id: run.sessionId },
		definition,
		prompt: { preamble: () => rolePrompt(type, folders), sections: () => [] },
		sessionLog: log,
		box,
		helper: { type, folders },
		steering: { unread: () => log.unread(), read: (ids) => log.markRead(ids) },
		runLimits: {
			modelCalls: run.budget.steps,
			untilMs,
		},
		model: await fn.model(definition),
		budgetMs: fn.budgetMs,
		...(apps ? { apps } : {}),
		skills: store,
		isSuperseded: checks.isSuperseded,
		spentToday: checks.spentToday,
		onUsage: async (models: ModelUsage[]) => {
			await Promise.all(
				models.map(({ model, ...usage }) => recordUsage(claims, model, usage)),
			);
		},
		now: () => now().getTime(),
	});
	return {
		state: result.state === "waiting" ? "continue" : result.state,
		modelCalls: result.modelCalls,
		...(result.answer !== undefined ? { answer: result.answer } : {}),
		...(result.error ? { error: result.error } : {}),
	};
}

const stopReasonOf = (
	outcome: Exclude<HelperOutcome, { cancelled: true }>,
): NonNullable<HelperRow["stopReason"]> =>
	!("error" in outcome)
		? "completed"
		: outcome.answer !== undefined
			? "limit"
			: "failed";

/**
 * A helper's run ended: its result goes into its session log, then its row
 * closes and its log is archived. The log is written first, so a next run, which only a closed row
 * lets start, reads it after the run's last entry. A helper the turn waits
 * for wakes that turn, whose next step reads the result; one in the
 * background, or whose turn is over, sends a notice to its chat. A helper
 * stopped from outside sends nothing. The box the helper woke gets its idle
 * stop. A retry after the row closed finds it closed by this run and goes
 * on; the notice comes last but for dropping the helper when the session
 * that started it has ended, which never throws.
 */
export async function endHelper(
	deps: TurnDeps,
	run: HelperRun,
	outcome: HelperOutcome,
): Promise<void> {
	if (!deps.functionTurns) return;
	if ("cancelled" in outcome) return archiveSessionLog(deps, run.sessionId);
	const now = nowOf(deps);
	const thisRun = and(
		eq(chatsHelpers.sessionId, run.sessionId),
		eq(chatsHelpers.runId, run.turnId),
	);
	const [owned] = await db
		.select({ status: chatsHelpers.status })
		.from(chatsHelpers)
		.where(thisRun);
	if (!owned) return;
	const log = helperLog(deps, run.sessionId);
	const result: HelperResult = {
		...(outcome.answer !== undefined ? { answer: outcome.answer } : {}),
		...("error" in outcome ? { error: outcome.error } : {}),
		steps: outcome.steps ?? 0,
	};
	if (owned.status === "running") {
		const rows = await log.read();
		const last = rows.at(-1)?.entry as { id?: string } | undefined;
		await log.append({
			stepKey: helperResultKey(run.turnId),
			turnId: run.turnId,
			transcript: [helperResultEntry(result, last?.id ?? null, now)],
		});
	}
	const [[updated]] = await Promise.all([
		db
			.update(chatsHelpers)
			.set({ status: "ended", stopReason: stopReasonOf(outcome), endedAt: now })
			.where(and(thisRun, eq(chatsHelpers.status, "running")))
			.returning(),
		archiveSessionLog(deps, run.sessionId),
	]);
	const [closed] = updated
		? [updated]
		: await db
				.select()
				.from(chatsHelpers)
				.where(
					and(
						thisRun,
						inArray(chatsHelpers.stopReason, ["completed", "failed", "limit"]),
					),
				);
	if (!closed) return;
	if (closed.waitingTurnId && !(await isTurnSettled(closed.waitingTurnId))) {
		await deps.turnRuns.agentsEnded(closed.waitingTurnId);
		return;
	}
	if (closed.waitingTurnId && !(await mayNotice(closed.waitingTurnId))) return;
	const runtime = runtimeForTurn(deps, run.agentId);
	runtime.catch(() => {});
	const box = await deps.boxes.status(run.agentId);
	await Promise.all([
		db
			.update(chatsAgents)
			.set({ lastActiveAt: now })
			.where(eq(chatsAgents.id, run.agentId)),
		// A helper that woke the box of a Dev marked stopped leaves it idle, so the idle stop can stop it.
		box &&
			db
				.update(chatsAgents)
				.set({ status: "idle", boxId: box.id })
				.where(
					and(
						eq(chatsAgents.id, run.agentId),
						eq(chatsAgents.status, "stopped"),
					),
				),
	]);
	if (box) await scheduleIdleStop(deps, run.agentId);
	const [[session], unread] = await Promise.all([
		db
			.select({
				parentSessionId: chatsSessions.parentSessionId,
				threadId: chatsSessions.threadId,
			})
			.from(chatsSessions)
			.where(eq(chatsSessions.id, run.sessionId)),
		takeHelperMessages(log),
	]);
	await noticeTurn(
		deps,
		{
			id: run.sessionId,
			agentId: run.agentId,
			groupId: run.groupId,
			threadId: session?.threadId ?? null,
			userId: closed.userId,
		},
		noticeText(
			{ id: run.sessionId, kind: "agent" },
			agentEnd({ ...agentRunOf(closed, result), unread }),
		),
		runtime,
	);
	if (session?.parentSessionId)
		await dropEndedHelpers(deps, {
			parentSessionIds: [session.parentSessionId],
		}).catch((error: unknown) =>
			console.error(`[chats] helper ${run.sessionId}: not dropped:`, error),
		);
}

/** Whether a turn's work may end in a notice: a chat's own turn, not another Dev's question. */
async function mayNotice(turnId: string): Promise<boolean> {
	const [turn] = await db
		.select({ startedBy: chatsTurns.startedBy })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turnId));
	return Boolean(turn && turn.startedBy !== "ask");
}

/**
 * The helpers a turn waits for, once each has a result: null while one still
 * works. In a turn that may move work to the background, a helper that
 * worked past the auto-background time moves there while the Dev has room
 * there, and its end comes as a notice. The parts are for the next step's
 * input; each result is read from the helper's log.
 */
export async function waitedHelpers(
	deps: TurnDeps,
	turnId: string,
	ids: string[],
): Promise<string[] | null> {
	if (ids.length === 0) return [];
	const now = nowOf(deps);
	const read = () =>
		db
			.select({ row: chatsHelpers, agentId: chatsSessions.agentId })
			.from(chatsHelpers)
			.innerJoin(chatsSessions, eq(chatsSessions.id, chatsHelpers.sessionId))
			.where(
				inArray(
					chatsHelpers.sessionId,
					ids.filter((id) => UUID.test(id)),
				),
			)
			.orderBy(asc(chatsHelpers.startedAt));
	let rows = await read();
	const unclaimed = rows.find(
		({ row }) => row.status === "running" && !row.claimedAt,
	);
	if (unclaimed) {
		await endLostHelpers(deps, unclaimed.agentId);
		rows = await read();
	}
	const running = rows.filter(
		({ row }) => row.status === "running" && row.waitingTurnId === turnId,
	);
	const [first] = running;
	if (first) {
		const due = running.every(
			({ row }) =>
				now.getTime() - row.startedAt.getTime() >=
				DEFAULT_LIMITS.autoBackgroundMs,
		);
		if (!due || !(await mayNotice(turnId))) return null;
		const moved = await dbWs.transaction(async (tx) => {
			await lockDev(tx, first.agentId);
			const [inBackground] = await tx
				.select({ n: count() })
				.from(chatsHelpers)
				.where(
					and(
						runningHelpers(first.agentId),
						isNull(chatsHelpers.waitingTurnId),
					),
				);
			const room = MAX_BACKGROUND_HELPERS - (inBackground?.n ?? 0);
			if (room <= 0) return [];
			return tx
				.update(chatsHelpers)
				.set({ waitingTurnId: null })
				.where(
					and(
						runningHelpers(first.agentId),
						inArray(
							chatsHelpers.sessionId,
							running.slice(0, room).map(({ row }) => row.sessionId),
						),
						eq(chatsHelpers.waitingTurnId, turnId),
					),
				)
				.returning({ id: chatsHelpers.sessionId });
		});
		if (moved.length < running.length) return null;
	}
	return Promise.all(
		(await read()).map(async ({ row }) =>
			row.waitingTurnId !== turnId
				? movedToBackground(
						{ id: row.sessionId, ...(row.name ? { name: row.name } : {}) },
						now.getTime() - row.startedAt.getTime(),
					)
				: inTurnResult({
						...agentRunOf(row, await helperResult(deps, row)),
						unread: await takeHelperMessages(helperLog(deps, row.sessionId)),
					}),
		),
	);
}
