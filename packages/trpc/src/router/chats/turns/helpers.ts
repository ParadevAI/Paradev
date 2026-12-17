import { createHash } from "node:crypto";
import { db, dbWs } from "@superset/db/client";
import {
	chatsAgents,
	chatsJobs,
	chatsSessions,
	chatsTurns,
} from "@superset/db/schema";
import {
	agentFileReader,
	readAgentFiles,
} from "@superset/dev-runtime/agentFiles";
import { turnAppServers } from "@superset/dev-runtime/apps";
import { createBoxHost } from "@superset/dev-runtime/boxHost";
import {
	type HelperActions,
	helperInput,
	helperPrompt,
} from "@superset/dev-runtime/helperTools";
import { stepPrompt } from "@superset/dev-runtime/prompt/step";
import {
	boxHostClient,
	type ModelUsage,
	runTurnStep,
	StepAppTransport,
} from "@superset/dev-runtime/runTurnStep";
import { syncBoxSkills } from "@superset/dev-runtime/skills";
import {
	and,
	count,
	eq,
	inArray,
	isNotNull,
	isNull,
	lt,
	sql,
} from "drizzle-orm";
import { recordUsage, spentTodaySql } from "./box-api";
import type { BoxClaims } from "./box-auth";
import { signTurnToken } from "./box-tokens";
import { resolveTurnDev } from "./dev-definition";
import {
	enqueueNoticeTurn,
	ensureBox,
	runtimeForTurn,
	stopIfIdle,
	type TurnDeps,
} from "./engine";
import type { HelperOutcome, HelperRun, HelperStepResult } from "./helper-flow";
import { stepChecks } from "./step-checks";

/** Helpers of one Dev that may work at once, across its chats. */
export const MAX_RUNNING_HELPERS = 4;
/** As much of a helper's report as its notice carries. */
export const NOTICE_REPORT_MAX = 4_000;
/** How long a helper's run has to take its job before the job counts as lost. */
export const HELPER_CLAIM_MS = 2 * 60_000;

const AGENT_FILE_MAX_BYTES = 64 * 1024;

/** The Dev's turn that starts or messages a helper, in the session it runs in. */
export interface HelperParent {
	agentId: string;
	groupId: string;
	sessionId: string;
	turnId: string;
	userId: string | null;
}

const nowOf = (deps: Pick<TurnDeps, "now">) => deps.now?.() ?? new Date();

/** The same id for the same call, so a retried `agent_background` finds the helper it started. */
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

const runningHelpers = (agentId: string) =>
	and(
		eq(chatsJobs.agentId, agentId),
		eq(chatsJobs.kind, "helper"),
		eq(chatsJobs.status, "running"),
	);

const FULL = `You have ${MAX_RUNNING_HELPERS} helpers working, the most at once. Wait for a notice from one of them, then start this one, or send this work to a helper that is done with agent_message.`;

function refuse(claimed: "full" | "busy" | "missing", id: string) {
	if (claimed === "full") return new Error(FULL);
	if (claimed === "busy")
		return new Error(
			`The helper ${id} is still working on its last message. Its notice comes when it ends: send this then.`,
		);
	return new Error(`You have no helper ${id} in this chat.`);
}

/**
 * Starts a helper: its session and its running job, under the Dev's row lock
 * so the limit holds, then its turn's run. A retried call returns the helper
 * it started.
 */
export async function startHelper(
	deps: TurnDeps,
	parent: HelperParent,
	input: { name: string; prompt: string; toolCallId: string },
): Promise<{ id: string }> {
	const id = helperId(parent.sessionId, input.toolCallId);
	let lost: LostHelper[] = [];
	const claimed = await dbWs.transaction(
		async (tx): Promise<"new" | "known" | "full"> => {
			await tx
				.select({ id: chatsAgents.id })
				.from(chatsAgents)
				.where(eq(chatsAgents.id, parent.agentId))
				.for("update");
			lost = await markLostHelpers(tx, parent.agentId, nowOf(deps));
			const [known] = await tx
				.select({ id: chatsSessions.id })
				.from(chatsSessions)
				.where(eq(chatsSessions.id, id));
			if (known) return "known";
			const [working] = await tx
				.select({ n: count() })
				.from(chatsJobs)
				.where(runningHelpers(parent.agentId));
			if ((working?.n ?? 0) >= MAX_RUNNING_HELPERS) return "full";
			await tx.insert(chatsSessions).values({
				id,
				agentId: parent.agentId,
				groupId: parent.groupId,
				parentSessionId: parent.sessionId,
				name: input.name,
			});
			await tx.insert(chatsJobs).values({
				id,
				agentId: parent.agentId,
				groupId: parent.groupId,
				turnId: parent.turnId,
				kind: "helper",
			});
			return "new";
		},
	);
	await noticeLostHelpers(deps, parent.agentId, lost);
	if (claimed === "full") throw refuse(claimed, id);
	if (claimed === "new") {
		await deps.turnRuns.runHelper(
			helperRun(deps, parent, { id, name: input.name, prompt: input.prompt }),
		);
	}
	return { id };
}

/**
 * Sends a helper of this Dev in this chat more work: its job runs again, under
 * the Dev's row lock, unless it still works or the Dev has the most helpers
 * working.
 */
export async function messageHelper(
	deps: TurnDeps,
	parent: HelperParent,
	input: { id: string; prompt: string },
): Promise<void> {
	const helper = await db
		.select({ id: chatsSessions.id, name: chatsSessions.name })
		.from(chatsSessions)
		.where(
			and(
				eq(chatsSessions.id, input.id),
				eq(chatsSessions.agentId, parent.agentId),
				eq(chatsSessions.groupId, parent.groupId),
				isNotNull(chatsSessions.parentSessionId),
			),
		)
		.then(([row]) => row)
		.catch(() => undefined);
	if (!helper) throw refuse("missing", input.id);
	let lost: LostHelper[] = [];
	const claimed = await dbWs.transaction(
		async (tx): Promise<"new" | "busy" | "full"> => {
			await tx
				.select({ id: chatsAgents.id })
				.from(chatsAgents)
				.where(eq(chatsAgents.id, parent.agentId))
				.for("update");
			lost = await markLostHelpers(tx, parent.agentId, nowOf(deps));
			const [job] = await tx
				.select({ status: chatsJobs.status })
				.from(chatsJobs)
				.where(
					and(
						eq(chatsJobs.agentId, parent.agentId),
						eq(chatsJobs.id, helper.id),
					),
				);
			if (job?.status === "running") return "busy";
			const [working] = await tx
				.select({ n: count() })
				.from(chatsJobs)
				.where(runningHelpers(parent.agentId));
			if ((working?.n ?? 0) >= MAX_RUNNING_HELPERS) return "full";
			const fields = {
				turnId: parent.turnId,
				status: "running" as const,
				exitCode: null,
				startedAt: nowOf(deps),
				endedAt: null,
				claimedAt: null,
			};
			await tx
				.insert(chatsJobs)
				.values({
					id: helper.id,
					agentId: parent.agentId,
					groupId: parent.groupId,
					kind: "helper",
					...fields,
				})
				.onConflictDoUpdate({
					target: [chatsJobs.agentId, chatsJobs.id],
					set: fields,
				});
			return "new";
		},
	);
	await noticeLostHelpers(deps, parent.agentId, lost);
	if (claimed !== "new") throw refuse(claimed, helper.id);
	await deps.turnRuns.runHelper(
		helperRun(deps, parent, {
			id: helper.id,
			name: helper.name ?? "helper",
			prompt: input.prompt,
		}),
	);
}

function helperRun(
	deps: TurnDeps,
	parent: HelperParent,
	helper: { id: string; name: string; prompt: string },
): HelperRun {
	return {
		agentId: parent.agentId,
		groupId: parent.groupId,
		sessionId: helper.id,
		name: helper.name,
		turnId: crypto.randomUUID(),
		parentTurnId: parent.turnId,
		userId: parent.userId,
		prompt: helper.prompt,
		startedAt: nowOf(deps).toISOString(),
	};
}

/** The helper tools of a Dev's step. */
export function helperActions(
	deps: TurnDeps,
	parent: HelperParent,
): HelperActions {
	return {
		start: (input) => startHelper(deps, parent, input),
		message: (input) => messageHelper(deps, parent, input),
		async findStarted(toolCallId) {
			const id = helperId(parent.sessionId, toolCallId);
			const [known] = await db
				.select({ id: chatsSessions.id })
				.from(chatsSessions)
				.where(eq(chatsSessions.id, id));
			return known ?? null;
		},
	};
}

/**
 * Whether the helper's job still runs and its session is kept (a deleted
 * chat, Dev or parent session stops it), and what its payer spent today.
 */
function helperChecks(
	run: Pick<HelperRun, "agentId" | "sessionId">,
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
				),
			);
		return { superseded: !job, spent: Number(job?.spent ?? 0) };
	});
}

const NOT_HERE = "helpers don't run in this deployment";

/** The run's first step takes its job; a job marked lost meanwhile is not taken. A retried step takes it again. */
async function claimHelperJob(
	run: Pick<HelperRun, "agentId" | "sessionId">,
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
			),
		)
		.returning({ id: chatsJobs.id });
	return claimed.length > 0;
}

const LOST = "its work never started";

type HelperTx = Parameters<Parameters<typeof dbWs.transaction>[0]>[0];
type LostHelper = { id: string; groupId: string; turnId: string | null };

/** Marks lost the Dev's helper jobs that stayed running with no run to take them. */
function markLostHelpers(
	tx: HelperTx,
	agentId: string,
	now: Date,
): Promise<LostHelper[]> {
	return tx
		.update(chatsJobs)
		.set({ status: "lost", endedAt: now })
		.where(
			and(
				runningHelpers(agentId),
				isNull(chatsJobs.claimedAt),
				lt(chatsJobs.startedAt, new Date(now.getTime() - HELPER_CLAIM_MS)),
			),
		)
		.returning({
			id: chatsJobs.id,
			groupId: chatsJobs.groupId,
			turnId: chatsJobs.turnId,
		});
}

/** Tells the Dev, in a notice for each, that these helpers' work never started. */
async function noticeLostHelpers(
	deps: TurnDeps,
	agentId: string,
	lost: LostHelper[],
): Promise<void> {
	if (lost.length === 0) return;
	const turnIds = lost.flatMap((job) => (job.turnId ? [job.turnId] : []));
	const [sessions, turns] = await Promise.all([
		db
			.select({ id: chatsSessions.id, name: chatsSessions.name })
			.from(chatsSessions)
			.where(
				inArray(
					chatsSessions.id,
					lost.map((job) => job.id),
				),
			),
		turnIds.length > 0
			? db
					.select({ id: chatsTurns.id, userId: chatsTurns.userId })
					.from(chatsTurns)
					.where(inArray(chatsTurns.id, turnIds))
			: [],
	]);
	await Promise.all(
		lost.map((job) =>
			enqueueNoticeTurn(
				deps,
				{
					agentId,
					groupId: job.groupId,
					userId: turns.find((turn) => turn.id === job.turnId)?.userId ?? null,
				},
				helperNotice(
					{
						name:
							sessions.find((session) => session.id === job.id)?.name ??
							"helper",
						sessionId: job.id,
					},
					{ error: LOST },
				),
			).catch((error: unknown) =>
				console.error(
					`[chats] helper ${job.id} of ${agentId}: no notice:`,
					error,
				),
			),
		),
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
	await noticeLostHelpers(deps, agentId, lost);
	return lost.length;
}

/** The idle stop, after any lost helper is ended: its notice brings a turn, whose end schedules the stop again. */
export async function stopIdleDev(
	deps: TurnDeps,
	agentId: string,
): Promise<boolean> {
	if ((await endLostHelpers(deps, agentId)) > 0) return false;
	return stopIfIdle(deps, agentId);
}

/**
 * One step of a helper's turn: runTurnStep on the helper's session, on the
 * Dev's box, with the Dev's files, skills and apps but no chat tools, no
 * helpers and no background jobs. Its session never rolls over.
 */
export async function runHelperStep(
	deps: TurnDeps,
	run: HelperRun,
	step: number,
	attempt: number,
): Promise<HelperStepResult> {
	const fn = deps.functionTurns;
	if (!fn) return { state: "failed", error: NOT_HERE };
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
	const { definition, store, files } = await resolveTurnDev(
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
					maxBytes: AGENT_FILE_MAX_BYTES,
				}),
			readPlugin: fn.readPlugin,
		},
	);
	const boxHost = createBoxHost({
		boxKey: run.agentId,
		ensureBox: ensureHelperBox,
		env: { ...definition.boxEnv, DEV_GROUP_ID: run.groupId },
		fetch: deps.execFetch,
		now: () => now().getTime(),
		prepare: async (client) => {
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
	const devPrompt = stepPrompt(definition, agentFileReader(files));
	const result = await runTurnStep({
		turn: {
			id: run.turnId,
			step,
			attempt,
			input: helperInput(run.prompt),
			startedAtMs: new Date(run.startedAt).getTime(),
			kind: "notice",
		},
		session: { id: run.sessionId },
		definition,
		prompt: {
			preamble: devPrompt.preamble,
			sections: () => [...devPrompt.sections(), helperPrompt(run.name)],
		},
		sessionLog: fn.sessionLog(run.sessionId),
		boxHost,
		backgroundJobs: false,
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
		state: result.state,
		...(result.answer !== undefined ? { answer: result.answer } : {}),
		...(result.error ? { error: result.error } : {}),
	};
}

/** What the Dev hears in its chat when a helper's turn ends. */
export function helperNotice(
	run: Pick<HelperRun, "name" | "sessionId">,
	outcome: { answer: string } | { error: string },
): string {
	const helper = `Your helper "${run.name}" (id ${run.sessionId})`;
	const more = `Send it more work with agent_message and this id: it keeps what it did.`;
	if ("error" in outcome) return `${helper} failed: ${outcome.error}.\n${more}`;
	const answer = outcome.answer.trim();
	const report =
		answer === ""
			? "It gave no report."
			: answer.length > NOTICE_REPORT_MAX
				? `Its report, cut to ${NOTICE_REPORT_MAX} characters:\n<report>\n${answer.slice(0, NOTICE_REPORT_MAX)}\n</report>`
				: `Its report:\n<report>\n${answer}\n</report>`;
	return `${helper} finished.\n${report}\n${more}`;
}

/**
 * A helper's turn ended: its job closes and the Dev hears of it in a notice
 * turn in the helper's chat. A helper ended from outside brings no notice.
 * The box the helper woke gets its idle stop.
 */
export async function endHelper(
	deps: TurnDeps,
	run: HelperRun,
	outcome: HelperOutcome,
): Promise<void> {
	const now = nowOf(deps);
	const closed = await db
		.update(chatsJobs)
		.set({
			status: "exited",
			exitCode: "error" in outcome ? 1 : 0,
			endedAt: now,
		})
		.where(
			and(
				eq(chatsJobs.agentId, run.agentId),
				eq(chatsJobs.id, run.sessionId),
				eq(chatsJobs.status, "running"),
			),
		)
		.returning({ id: chatsJobs.id });
	if (closed.length === 0 || "cancelled" in outcome) return;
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
	await enqueueNoticeTurn(
		deps,
		{ agentId: run.agentId, groupId: run.groupId, userId: run.userId },
		helperNotice(run, outcome),
		runtime,
	).catch((error: unknown) =>
		console.error(
			`[chats] helper ${run.sessionId} of ${run.agentId}: no notice:`,
			error,
		),
	);
	if (box) await deps.turnRuns.idleStop(run.agentId);
}
