import { createHash } from "node:crypto";
import { db, dbWs } from "@superset/db/client";
import {
	chatsAgents,
	chatsHelperMessages,
	chatsJobs,
	chatsSessions,
	chatsTurns,
} from "@superset/db/schema";
import { readAgentFiles } from "@superset/dev-runtime/agentFiles";
import { StepAppTransport, turnAppServers } from "@superset/dev-runtime/apps";
import { noticeText } from "@superset/dev-runtime/background";
import { createBoxHost } from "@superset/dev-runtime/boxHost";
import { AGENT_DIR } from "@superset/dev-runtime/definition";
import {
	boxHostClient,
	type ModelUsage,
	runTurnStep,
} from "@superset/dev-runtime/runTurnStep";
import { syncBoxSkills } from "@superset/dev-runtime/skills";
import {
	type AgentRun,
	agentEnd,
	agentTypeNamed,
	DEFAULT_LIMITS,
	inTurnResult,
	movedToBackground,
	rolePrompt,
	runBudget,
	type SubagentActions,
} from "@superset/dev-runtime/subagents";
import type { SubagentFolders } from "@superset/dev-runtime/subagentTools";
import { and, asc, count, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { recordUsage, spentTodaySql } from "./box-api";
import type { BoxClaims } from "./box-auth";
import { signTurnToken } from "./box-tokens";
import { resolveTurnDev } from "./dev-definition";
import {
	enqueueNoticeTurn,
	ensureBox,
	isTurnSettled,
	runtimeForTurn,
	stopIfIdle,
	type TurnDeps,
} from "./engine";
import type { HelperOutcome, HelperRun, HelperStepResult } from "./helper-flow";
import { stepChecks } from "./step-checks";
import { dropEndedHelpers, tidyDev } from "./tidy";

/** Helpers of one Dev that may work in the background at once, across its chats. */
export const MAX_BACKGROUND_HELPERS = DEFAULT_LIMITS.background;
/** Helpers one turn may keep working in it at once. */
export const MAX_IN_TURN_HELPERS = DEFAULT_LIMITS.concurrent;
/** How long a helper's run has to take its job before the job counts as lost. */
export const HELPER_CLAIM_MS = 2 * 60_000;

/** The Dev's turn that starts or messages a helper, in the session it runs in. */
export interface HelperParent {
	agentId: string;
	groupId: string;
	sessionId: string;
	turnId: string;
	userId: string | null;
	/** Whether the turn may move work to the background: a chat's own turn. */
	canBackground: boolean;
	/** A trigger's turn: it starts no helpers. */
	trigger?: boolean;
}

type JobRow = typeof chatsJobs.$inferSelect;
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

const runningHelpers = (agentId: string) =>
	and(
		eq(chatsJobs.agentId, agentId),
		eq(chatsJobs.kind, "helper"),
		eq(chatsJobs.status, "running"),
	);

const FULL = `${MAX_BACKGROUND_HELPERS} agents are working in the background already. Don't retry: wait for one's notice, or do this yourself.`;
const TURN_FULL = `${MAX_IN_TURN_HELPERS} agents are working in this turn already, the most at once. Start this one in the background, or after their results come.`;

/** Whether one more helper may work: all the Dev's working helpers, as any may move to the background, or this turn's own. */
const NO_HELPERS_IN_TRIGGER =
	"A trigger's turn starts no agents. Do this part yourself in this turn, or leave it for a turn in the chat.";

async function hasRoom(
	tx: HelperTx,
	parent: HelperParent,
	background: boolean,
): Promise<string | null> {
	if (parent.trigger) return NO_HELPERS_IN_TRIGGER;
	const [working] = await tx
		.select({ n: count() })
		.from(chatsJobs)
		.where(
			and(
				runningHelpers(parent.agentId),
				background ? undefined : eq(chatsJobs.waitingTurnId, parent.turnId),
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

/**
 * Starts a helper: its session and its running job, under the Dev's row lock
 * so the limits hold, then its run. A retried call returns the helper it
 * started.
 */
export async function startHelper(
	deps: TurnDeps,
	parent: HelperParent,
	input: Parameters<SubagentActions["start"]>[0],
): Promise<{ id: string }> {
	const id = helperId(parent.sessionId, input.toolCallId);
	const run = helperRun(deps, parent, {
		id,
		type: input.type,
		prompt: input.prompt,
	});
	let lost: LostHelper[] = [];
	const claimed = await dbWs.transaction(async (tx) => {
		await lockDev(tx, parent.agentId);
		lost = await markLostHelpers(tx, parent.agentId, nowOf(deps));
		const [known] = await tx
			.select({ id: chatsSessions.id })
			.from(chatsSessions)
			.where(eq(chatsSessions.id, id));
		if (known) return "known" as const;
		const full = await hasRoom(tx, parent, input.background);
		if (full) return full;
		await tx.insert(chatsSessions).values({
			id,
			agentId: parent.agentId,
			groupId: parent.groupId,
			parentSessionId: parent.sessionId,
			name: input.name ?? null,
		});
		await tx.insert(chatsJobs).values({
			id,
			agentId: parent.agentId,
			groupId: parent.groupId,
			turnId: parent.turnId,
			sessionId: parent.sessionId,
			kind: "helper",
			description: input.description,
			agentType: input.type,
			background: input.background,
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
 * Tells a helper of this Dev in this chat more. A working one reads it before
 * its next step. An ended one takes it as its next run, with its history,
 * under the Dev's row lock so the limits hold.
 */
export async function messageHelper(
	deps: TurnDeps,
	parent: HelperParent,
	input: Parameters<SubagentActions["message"]>[0],
): Promise<"queued" | "started"> {
	const runId = crypto.randomUUID();
	let lost: LostHelper[] = [];
	const claimed = await dbWs.transaction(async (tx) => {
		await lockDev(tx, parent.agentId);
		lost = await markLostHelpers(tx, parent.agentId, nowOf(deps));
		const [job] = await tx
			.select()
			.from(chatsJobs)
			.where(
				and(
					eq(chatsJobs.agentId, parent.agentId),
					eq(chatsJobs.groupId, parent.groupId),
					eq(chatsJobs.id, input.id),
					eq(chatsJobs.kind, "helper"),
				),
			)
			.for("update");
		if (!job) return { refused: `No agent ${input.id} in this chat.` };
		if (job.status === "running") {
			await tx
				.insert(chatsHelperMessages)
				.values({ sessionId: job.id, text: input.message });
			return { job, how: "queued" as const };
		}
		const full = await hasRoom(tx, parent, input.background);
		if (full) return { refused: full };
		await tx
			.update(chatsJobs)
			.set({
				turnId: parent.turnId,
				status: "running",
				exitCode: null,
				result: null,
				steps: null,
				stopReason: null,
				background: input.background,
				waitingTurnId: input.background ? null : parent.turnId,
				startedAt: nowOf(deps),
				endedAt: null,
				claimedAt: null,
				runId,
			})
			.where(
				and(eq(chatsJobs.agentId, parent.agentId), eq(chatsJobs.id, job.id)),
			);
		return { job, how: "started" as const };
	});
	await noticeLostHelpers(deps, lost);
	if ("refused" in claimed) throw new Error(claimed.refused);
	if (claimed.how === "started")
		await deps.turnRuns.runHelper(
			helperRun(
				deps,
				parent,
				{
					id: claimed.job.id,
					type: claimed.job.agentType ?? "researcher",
					prompt: input.message,
				},
				runId,
			),
		);
	return claimed.how;
}

function helperRun(
	deps: TurnDeps,
	parent: HelperParent,
	helper: { id: string; type: string; prompt: string },
	runId: string = crypto.randomUUID(),
): HelperRun {
	return {
		agentId: parent.agentId,
		groupId: parent.groupId,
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
				.select({ waitingTurnId: chatsJobs.waitingTurnId })
				.from(chatsJobs)
				.where(
					and(eq(chatsJobs.agentId, parent.agentId), eq(chatsJobs.id, id)),
				);
			return known
				? { id, inTurn: known.waitingTurnId === parent.turnId }
				: null;
		},
	};
}

/**
 * Whether the helper's job still runs and its session is kept (a deleted
 * chat, Dev or parent session stops it), and what its payer spent today.
 */
function helperChecks(
	run: Pick<HelperRun, "agentId" | "sessionId" | "turnId">,
	claims: BoxClaims,
	now: () => Date,
) {
	return stepChecks(async () => {
		const [job] = await db
			.select({ spent: spentTodaySql(claims, now()) })
			.from(chatsJobs)
			.innerJoin(
				chatsSessions,
				sql`${chatsSessions.id}::text = ${chatsJobs.id}`,
			)
			.where(
				and(
					eq(chatsJobs.agentId, run.agentId),
					eq(chatsJobs.id, run.sessionId),
					eq(chatsJobs.status, "running"),
					eq(chatsJobs.runId, run.turnId),
				),
			);
		return { superseded: !job, spent: Number(job?.spent ?? 0) };
	});
}

/** The Dev's messages to a working helper that it has not read yet, oldest first. */
export function unreadHelperMessages(
	sessionId: string,
): Promise<{ id: string; text: string }[]> {
	return db
		.select({ id: chatsHelperMessages.id, text: chatsHelperMessages.text })
		.from(chatsHelperMessages)
		.where(
			and(
				eq(chatsHelperMessages.sessionId, sessionId),
				isNull(chatsHelperMessages.readAt),
			),
		)
		.orderBy(asc(chatsHelperMessages.createdAt));
}

/** Marks the messages read once the helper's session log has them, so a step that dies first reads them again. */
export async function markHelperMessagesRead(ids: string[], now: Date) {
	if (ids.length === 0) return;
	await db
		.update(chatsHelperMessages)
		.set({ readAt: now })
		.where(inArray(chatsHelperMessages.id, ids));
}

/** The messages an ended helper never read, as text, marked read so its end notice reports them once. */
async function takeHelperMessages(
	sessionId: string,
	now: Date,
): Promise<string[]> {
	const unread = await unreadHelperMessages(sessionId);
	await markHelperMessagesRead(
		unread.map((message) => message.id),
		now,
	);
	return unread.map((message) => message.text);
}

const AGENT_FILE_MAX_BYTES = 64 * 1024;
const NOT_HERE = "helpers don't run in this deployment";

/** The run's first step takes its job; a job marked lost or given to a newer run meanwhile is not taken. A retried step takes it again. */
async function claimHelperJob(
	run: Pick<HelperRun, "agentId" | "sessionId" | "turnId">,
	now: Date,
): Promise<boolean> {
	const claimed = await db
		.update(chatsJobs)
		.set({ claimedAt: sql`coalesce(${chatsJobs.claimedAt}, ${now})` })
		.where(
			and(
				eq(chatsJobs.agentId, run.agentId),
				eq(chatsJobs.id, run.sessionId),
				eq(chatsJobs.status, "running"),
				eq(chatsJobs.runId, run.turnId),
			),
		)
		.returning({ id: chatsJobs.id });
	return claimed.length > 0;
}

const LOST = "its run never started";
const AT_LIMIT =
	"it reached its limit of steps or time. `send_message` to it lets it go on with everything it did";

type LostHelper = JobRow & { name: string | null };

/** Marks lost the Dev's helper jobs that stayed running with no run to take them. */
async function markLostHelpers(
	tx: HelperTx,
	agentId: string,
	now: Date,
): Promise<LostHelper[]> {
	const lost = await tx
		.update(chatsJobs)
		.set({ status: "lost", endedAt: now, result: LOST })
		.where(
			and(
				runningHelpers(agentId),
				isNull(chatsJobs.claimedAt),
				lt(chatsJobs.startedAt, new Date(now.getTime() - HELPER_CLAIM_MS)),
			),
		)
		.returning();
	if (lost.length === 0) return [];
	const names = await tx
		.select({ id: chatsSessions.id, name: chatsSessions.name })
		.from(chatsSessions)
		.where(
			inArray(
				chatsSessions.id,
				lost.map((job) => job.id),
			),
		);
	return lost.map((job) => ({
		...job,
		name: names.find((row) => row.id === job.id)?.name ?? null,
	}));
}

/** How a helper's run ended, from its closed job row. */
export function agentRunOf(job: JobRow, name: string | null): AgentRun {
	const status =
		job.status === "killed"
			? "stopped"
			: job.status === "lost"
				? "lost"
				: job.exitCode === 0
					? "completed"
					: "failed";
	const failed = status === "failed" || status === "lost";
	const limited = job.stopReason === "limit";
	return {
		id: job.id,
		...(name ? { name } : {}),
		type: job.agentType ?? "researcher",
		description: job.description ?? "helper",
		status,
		output: failed && !limited ? "" : (job.result ?? ""),
		...(limited
			? { error: AT_LIMIT }
			: failed && job.result
				? { error: job.result }
				: {}),
		steps: job.steps ?? 0,
		ms: (job.endedAt ?? job.startedAt).getTime() - job.startedAt.getTime(),
	};
}

/** The person whose turn started a job, who is charged for its notice turn. */
async function userOfTurn(turnId: string | null): Promise<string | null> {
	if (!turnId) return null;
	const [turn] = await db
		.select({ userId: chatsTurns.userId })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turnId));
	return turn?.userId ?? null;
}

/** A notice turn in the chat of the work's session, with Claude Code's `<task-notification>`. */
export async function sendTaskNotice(
	deps: TurnDeps,
	job: Pick<JobRow, "id" | "agentId" | "groupId" | "turnId">,
	text: string,
	runtime?: ReturnType<typeof runtimeForTurn>,
): Promise<void> {
	await enqueueNoticeTurn(
		deps,
		{
			agentId: job.agentId,
			groupId: job.groupId,
			userId: await userOfTurn(job.turnId),
		},
		text,
		runtime,
		null,
	).catch((error: unknown) =>
		console.error(`[chats] job ${job.id} of ${job.agentId}: no notice:`, error),
	);
}

/** Tells the Dev that these helpers' runs never started: a turn that waits for one reads it, the rest come as notices. */
async function noticeLostHelpers(
	deps: TurnDeps,
	lost: LostHelper[],
): Promise<void> {
	await Promise.all(
		lost.map(async (job) => {
			if (job.waitingTurnId && !(await isTurnSettled(job.waitingTurnId)))
				return deps.turnRuns.agentsEnded(job.waitingTurnId);
			if (job.waitingTurnId && !(await mayNotice(job.waitingTurnId))) return;
			await sendTaskNotice(
				deps,
				job,
				noticeText(
					{ id: job.id, kind: "agent" },
					agentEnd(agentRunOf(job, job.name)),
				),
			);
		}),
	);
}

/**
 * Helper jobs of the Dev that stayed running with no run to take them, as a
 * crash between storing a helper and starting its run leaves them: each is
 * lost, and the Dev hears so in a notice. Returns how many there were.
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
 * session, on the Dev's box. It has its type's role prompt and tools, never
 * the Dev's prompt, chat or memory; only a researcher gets the Dev's apps.
 * The Dev's messages sent while it works are read before each model call.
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
		userId: run.userId,
		turnId: run.parentTurnId,
	};
	const now = () => nowOf(deps);
	const checks = helperChecks(run, claims, now);
	const working =
		step === 0
			? await claimHelperJob(run, now())
			: !(await checks.isSuperseded());
	if (!working) return { state: "superseded" };
	checks.readAhead();
	const ensureHelperBox = (key: string) => ensureBox(deps, key);
	const readHost = createBoxHost({
		boxKey: run.agentId,
		ensureBox: ensureHelperBox,
		fetch: deps.execFetch,
		now: () => now().getTime(),
	});
	const { definition, store } = await resolveTurnDev(
		{
			devId: run.agentId,
			turnId: run.parentTurnId,
			turn: {
				agentId: run.agentId,
				groupId: run.groupId,
				parentTurnId: null,
				triggerId: null,
			},
		},
		{
			readFiles: () =>
				readAgentFiles(boxHostClient(readHost, run.sessionId), {
					chatId: run.groupId,
					maxBytes: AGENT_FILE_MAX_BYTES,
				}),
			readPlugin: fn.readPlugin,
		},
	);
	const folders = helperFolders(run.groupId);
	const boxHost = createBoxHost({
		boxKey: run.agentId,
		ensureBox: ensureHelperBox,
		env: {
			...definition.boxEnv,
			DEV_GROUP_ID: run.groupId,
			DEV_TURN_ID: run.parentTurnId,
		},
		fetch: deps.execFetch,
		now: () => now().getTime(),
		prepare: async (client) => {
			await client.call("fs/createDirectory", { path: folders.scratch });
			await syncBoxSkills({
				client,
				skills: definition.skills,
				store,
				sessionId: run.sessionId,
			});
		},
	});
	const apps =
		type.tools.includes("mcp") && definition.apps.length > 0
			? turnAppServers({
					apps: definition.apps,
					transport: StepAppTransport,
					apiUrl: fn.apiUrl,
					chatId: run.groupId,
					turnToken: async () =>
						signTurnToken(await deps.boxKeys(), {
							turnId: run.parentTurnId,
							agentId: run.agentId,
							groupId: run.groupId,
							helperId: run.sessionId,
							now: now().getTime(),
						}),
				})
			: undefined;
	const startedAtMs = new Date(run.startedAt).getTime();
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
		sessionLog: fn.sessionLog(run.sessionId),
		boxHost,
		helper: { type, folders },
		steering: {
			unread: () => unreadHelperMessages(run.sessionId),
			read: (ids) => markHelperMessagesRead(ids, now()),
		},
		runLimits: {
			modelCalls: run.budget.steps,
			untilMs: startedAtMs + run.budget.timeMs,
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

/**
 * A helper's run ended: its job closes with its result. A helper the turn
 * waits for wakes that turn, whose next step reads the result; one in the
 * background, or whose turn is over, sends a notice to its chat. A helper
 * stopped from outside sends nothing. The box the helper woke gets its idle
 * stop. A retry after the job closed finds it closed by this run and goes
 * on; the notice comes last but for dropping the helper when the session
 * that started it has ended, which never throws.
 */
export async function endHelper(
	deps: TurnDeps,
	run: HelperRun,
	outcome: HelperOutcome,
): Promise<void> {
	if ("cancelled" in outcome) return;
	const now = nowOf(deps);
	const thisRun = and(
		eq(chatsJobs.agentId, run.agentId),
		eq(chatsJobs.id, run.sessionId),
		eq(chatsJobs.runId, run.turnId),
	);
	const [updated] = await db
		.update(chatsJobs)
		.set({
			status: "exited",
			exitCode: "error" in outcome ? 1 : 0,
			result: outcome.answer ?? ("error" in outcome ? outcome.error : null),
			stopReason:
				"error" in outcome && outcome.answer !== undefined ? "limit" : null,
			steps: outcome.steps ?? null,
			endedAt: now,
		})
		.where(and(thisRun, eq(chatsJobs.status, "running")))
		.returning();
	const [closed] = updated
		? [updated]
		: await db
				.select()
				.from(chatsJobs)
				.where(and(thisRun, eq(chatsJobs.status, "exited")));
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
	if (box) await deps.turnRuns.idleStop(run.agentId);
	const [[session], unread] = await Promise.all([
		db
			.select({ name: chatsSessions.name })
			.from(chatsSessions)
			.where(eq(chatsSessions.id, run.sessionId)),
		takeHelperMessages(run.sessionId, now),
	]);
	await sendTaskNotice(
		deps,
		closed,
		noticeText(
			{ id: closed.id, kind: "agent" },
			agentEnd({ ...agentRunOf(closed, session?.name ?? null), unread }),
		),
		runtime,
	);
	if (closed.sessionId)
		await dropEndedHelpers(deps, {
			parentSessionIds: [closed.sessionId],
		}).catch((error: unknown) =>
			console.error(`[chats] helper ${closed.id}: not dropped:`, error),
		);
}

/** Whether a turn's work may end in a notice: a chat's own turn, not a trigger's or another Dev's question. */
async function mayNotice(turnId: string): Promise<boolean> {
	const [turn] = await db
		.select({
			triggerId: chatsTurns.triggerId,
			parentTurnId: chatsTurns.parentTurnId,
		})
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turnId));
	return Boolean(turn && !turn.triggerId && !turn.parentTurnId);
}

/**
 * The helpers a turn waits for, once each has a result: null while one still
 * works. In a turn that may move work to the background, a helper that
 * worked past the auto-background time moves there while the Dev has room
 * there, and its end comes as a notice. The parts are for the next step's
 * input.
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
			.select({
				row: chatsJobs,
				name: chatsSessions.name,
			})
			.from(chatsJobs)
			.leftJoin(chatsSessions, sql`${chatsSessions.id}::text = ${chatsJobs.id}`)
			.where(and(eq(chatsJobs.kind, "helper"), inArray(chatsJobs.id, ids)))
			.orderBy(asc(chatsJobs.startedAt));
	let rows = await read();
	const unclaimed = rows.find(
		({ row }) => row.status === "running" && !row.claimedAt,
	);
	if (unclaimed) {
		await endLostHelpers(deps, unclaimed.row.agentId);
		rows = await read();
	}
	const running = rows
		.map(({ row }) => row)
		.filter((row) => row.status === "running" && row.waitingTurnId === turnId);
	const [first] = running;
	if (first) {
		const due = running.every(
			(row) =>
				now.getTime() - row.startedAt.getTime() >=
				DEFAULT_LIMITS.autoBackgroundMs,
		);
		if (!due || !(await mayNotice(turnId))) return null;
		const moved = await dbWs.transaction(async (tx) => {
			await lockDev(tx, first.agentId);
			const [inBackground] = await tx
				.select({ n: count() })
				.from(chatsJobs)
				.where(
					and(runningHelpers(first.agentId), eq(chatsJobs.background, true)),
				);
			const room = MAX_BACKGROUND_HELPERS - (inBackground?.n ?? 0);
			if (room <= 0) return [];
			return tx
				.update(chatsJobs)
				.set({ background: true, waitingTurnId: null })
				.where(
					and(
						runningHelpers(first.agentId),
						inArray(
							chatsJobs.id,
							running.slice(0, room).map((row) => row.id),
						),
						eq(chatsJobs.waitingTurnId, turnId),
					),
				)
				.returning({ id: chatsJobs.id });
		});
		if (moved.length < running.length) return null;
	}
	return Promise.all(
		(await read()).map(async ({ row, name }) =>
			row.waitingTurnId !== turnId
				? movedToBackground(
						{ id: row.id, ...(name ? { name } : {}) },
						now.getTime() - row.startedAt.getTime(),
					)
				: inTurnResult({
						...agentRunOf(row, name),
						unread: await takeHelperMessages(row.id, now),
					}),
		),
	);
}
