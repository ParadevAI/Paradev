import { db } from "@superset/db/client";
import { chatsTurns } from "@superset/db/schema";
import {
	agentFileReader,
	readAgentFiles,
} from "@superset/dev-runtime/agentFiles";
import { StepAppTransport, turnAppServers } from "@superset/dev-runtime/apps";
import { createBoxHost } from "@superset/dev-runtime/boxHost";
import {
	AGENT_DIR,
	type DevDefinition,
} from "@superset/dev-runtime/definition";
import { stepPrompt, turnInput } from "@superset/dev-runtime/prompt/step";
import type {
	RolloverLimits,
	RolloverReason,
} from "@superset/dev-runtime/rollover";
import {
	boxHostClient,
	type ModelUsage,
	RESUME_TEXT,
	restoreKeptFile,
	runTurnStep,
	type StepState,
	type TurnStepModel,
	writeHandoverNote,
} from "@superset/dev-runtime/runTurnStep";
import type { SessionLog } from "@superset/dev-runtime/sessionLog";
import type { PluginReader } from "@superset/dev-runtime/skills";
import { syncBoxSkills } from "@superset/dev-runtime/skills";
import { eq } from "drizzle-orm";
import { BOX_JOBS_DIR, backgroundHost } from "./background-host";
import { recordUsage, spentTodaySql } from "./box-api";
import type { BoxClaims } from "./box-auth";
import { signTurnToken } from "./box-tokens";
import { stepChatActions } from "./chat-actions";
import { resolveTurnDev } from "./dev-definition";
import {
	beginFunctionTurn,
	boxForFunctionTurn,
	ensureBox,
	functionTurnInput,
	isNoticeTurn,
	settleFunctionTurn,
	type TurnDeps,
} from "./engine";
import { type StepResult, TURN_MAX_MS } from "./flow";
import { subagentActions } from "./helpers";
import { sessionActions, sessionSteering } from "./session-messages";
import { openSession, rollOverSession } from "./sessions";
import { stepChecks } from "./step-checks";
import { markBatchHanded, reportTriggerEvents } from "./trigger-turns";

/** What a turn whose runtime is "function" runs on. */
export interface FunctionTurnDeps {
	/** The log of a chats.sessions row, the session's store. */
	sessionLog(sessionId: string): SessionLog;
	/** Deletes a session's log, for a deleted Dev or chat. */
	deleteSessionLog(sessionId: string): Promise<void>;
	/** The model of a step, for the Dev's definition. */
	model(definition: DevDefinition): Promise<TurnStepModel>;
	/** Where the API's app routes are, for the Dev's apps. */
	apiUrl: string;
	/** The step budget; the Dev's definition says it when absent. */
	budgetMs?: number;
	/** When a session is closed for a fresh one; DEFAULT_ROLLOVER unless a test lowers it. */
	rollover?: RolloverLimits;
	/** Reads a plugin's files. For tests. */
	readPlugin?: PluginReader;
}

const NOT_HERE = "function turns don't run in this deployment";
const NOTHING_TO_RUN = "there was nothing to run";

/** As much of one of the Dev's files as a prompt takes. */
const AGENT_FILE_MAX_BYTES = 64 * 1024;

async function isTriggerTurn(turnId: string) {
	const [turn] = await db
		.select({ triggerId: chatsTurns.triggerId })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turnId));
	return Boolean(turn?.triggerId);
}

const turnChecks = (turnId: string, claims: BoxClaims, now: () => Date) =>
	stepChecks(async () => {
		const [turn] = await db
			.select({
				superseded: chatsTurns.superseded,
				spent: spentTodaySql(claims, now()),
			})
			.from(chatsTurns)
			.where(eq(chatsTurns.id, turnId));
		return {
			superseded: turn?.superseded ?? true,
			spent: Number(turn?.spent ?? 0),
		};
	});

/**
 * One step of a function turn, as a Workflow step: checks for a newer
 * message, then runs runTurnStep on the chat's open session. The Dev's files
 * are read from its folder through the box, so each step starts the box.
 */
export async function runFunctionStep(
	deps: TurnDeps,
	turnId: string,
	step: number,
	attempt: number,
	resumeInput?: string,
): Promise<StepResult> {
	const state = (value: StepState): StepResult => ({ state: value });
	const fn = deps.functionTurns;
	if (!fn) {
		await settleFunctionTurn(deps, turnId, { error: NOT_HERE });
		return state("failed");
	}
	const started = await functionTurnInput(deps, turnId, {
		text: step === 0,
	});
	if (started === "superseded") return state("superseded");
	if (!started) {
		if (await isTriggerTurn(turnId)) {
			await settleFunctionTurn(deps, turnId, {});
			return state("done");
		}
		await settleFunctionTurn(deps, turnId, { error: NOTHING_TO_RUN });
		return state("failed");
	}
	const { turn } = started;
	if (turn.settledAt) return state(turn.error ? "failed" : "done");
	const now = () => deps.now?.() ?? new Date();
	const untilMs = (turn.startedAt ?? now()).getTime() + TURN_MAX_MS;
	if (now().getTime() >= untilMs) return { state: "continue", timedOut: true };
	const background = turn.triggerId !== null;
	const begun = step === 0 ? beginFunctionTurn(turn, started.userId) : null;
	const claims: BoxClaims = {
		agentId: turn.agentId,
		groupId: turn.groupId,
		userId: started.userId,
		turnId,
	};
	const checks = turnChecks(turnId, claims, now);
	checks.readAhead();
	const opened = openSession(turn.agentId, turn.groupId, turn.triggerId);
	let namedBox = turn.boxId;
	let naming: Promise<void> = Promise.resolve();
	let replaceExpiringFor = step === 0 ? turnId : undefined;
	const ensureNamedBox = async (key: string) => {
		const access = await ensureBox(deps, key, { replaceExpiringFor });
		replaceExpiringFor = undefined;
		if (namedBox !== access.boxId) {
			namedBox = access.boxId;
			naming = boxForFunctionTurn(turn, access.boxId);
			naming.catch(() => {});
		}
		return access;
	};
	const ensureTurnBox = async (key: string) => {
		const access = await ensureNamedBox(key);
		await naming;
		return access;
	};
	// Reading the Dev's files needs no API call from the box, so it does not wait for the box's name.
	const readHost = createBoxHost({
		boxKey: turn.agentId,
		ensureBox: ensureNamedBox,
		fetch: deps.execFetch,
		now: () => now().getTime(),
	});
	const [session, logged, { definition, store, files }] = await Promise.all([
		opened,
		opened.then((row) => fn.sessionLog(row.id).read()),
		resolveTurnDev(
			{ devId: turn.agentId, turnId, turn },
			{
				readFiles: async () => {
					const { id: sessionId } = await opened;
					const host = boxHostClient(readHost, sessionId);
					if (background) await restoreAgentsMd(host, sessionId, turnId);
					return readAgentFiles(host, {
						chatId: turn.groupId,
						maxBytes: AGENT_FILE_MAX_BYTES,
					});
				},
				readPlugin: fn.readPlugin,
			},
		),
	]);
	const sessionLog = fn.sessionLog(session.id);
	const fresh = logged.length === 0;
	const resumed = logged.some((row) => row.stepKey.startsWith(`${turnId}:`));
	const input =
		started.text !== null || resumed
			? started
			: await functionTurnInput(deps, turnId);
	if (input === "superseded") return state("superseded");
	if (!input) {
		if (background) {
			await settleFunctionTurn(deps, turnId, {});
			return state("done");
		}
		await settleFunctionTurn(deps, turnId, { error: NOTHING_TO_RUN });
		return state("failed");
	}

	const boxHost = createBoxHost({
		boxKey: turn.agentId,
		ensureBox: ensureTurnBox,
		env: {
			...definition.boxEnv,
			DEV_GROUP_ID: turn.groupId,
			DEV_TURN_ID: turnId,
		},
		fetch: deps.execFetch,
		now: () => now().getTime(),
		prepare: async (client) => {
			await syncBoxSkills({
				client,
				skills: definition.skills,
				store,
				sessionId: session.id,
			});
		},
	});
	const apps =
		definition.apps.length > 0
			? turnAppServers({
					apps: definition.apps,
					transport: StepAppTransport,
					apiUrl: fn.apiUrl,
					chatId: turn.groupId,
					turnToken: async () =>
						signTurnToken(await deps.boxKeys(), {
							turnId,
							agentId: turn.agentId,
							groupId: turn.groupId,
							now: now().getTime(),
						}),
				})
			: undefined;

	const record = async (models: ModelUsage[]) => {
		await Promise.all(
			models.map(({ model, ...usage }) => recordUsage(claims, model, usage)),
		);
	};
	const prompt = stepPrompt(definition, agentFileReader(files));
	const rollOver = async (reason: RolloverReason) => {
		const handover =
			reason === "overflow"
				? { note: null, models: [] }
				: await writeHandoverNote({
						sessionId: session.id,
						entries: (await sessionLog.read()).map((row) => row.entry),
						model: await fn.model(definition),
						prompt,
					});
		await record(handover.models);
		await rollOverSession(
			{
				...session,
				agentId: turn.agentId,
				groupId: turn.groupId,
				triggerId: turn.triggerId,
			},
			handover.note,
			now(),
			deps,
		);
	};
	await Promise.all([
		begun,
		naming,
		background && step === 0 ? markBatchHanded(turnId) : null,
	]);
	// A trigger's turn and another Dev's question have no chat turn to read a notice; a trigger's turn starts no helpers.
	const canBackground = !background && !turn.parentTurnId;
	const scope = {
		agentId: turn.agentId,
		groupId: turn.groupId,
		turnId,
		sessionId: session.id,
	};
	const result = await runTurnStep({
		turn: {
			id: turnId,
			step,
			attempt,
			input:
				input.text !== null
					? turnInput(input.text, input.chat, {
							fresh,
							handover: fresh ? session.handover : null,
						})
					: RESUME_TEXT,
			...(resumeInput ? { resumeInput } : {}),
			startedAtMs: (turn.startedAt ?? now()).getTime(),
			...(background
				? { kind: "background" as const }
				: turn.parentTurnId
					? { kind: "ask" as const }
					: isNoticeTurn(turn)
						? { kind: "notice" as const }
						: {}),
		},
		session: { id: session.id },
		definition,
		prompt,
		sessionLog,
		boxHost,
		chatActions: background
			? {
					...stepChatActions(claims),
					reportEvents: (events) => reportTriggerEvents(claims, events),
				}
			: stepChatActions(claims),
		background: backgroundHost(deps, scope),
		subagents: {
			...subagentActions(deps, {
				...scope,
				userId: started.userId,
				canBackground,
				trigger: background,
			}),
			...(canBackground
				? sessionActions(deps, { ...scope, userId: started.userId })
				: {}),
		},
		...(turn.triggerId
			? { steering: sessionSteering(turn.triggerId, now) }
			: {}),
		canBackground,
		jobsDir: BOX_JOBS_DIR,
		model: await fn.model(definition),
		budgetMs: fn.budgetMs,
		runLimits: { modelCalls: Number.POSITIVE_INFINITY, untilMs },
		...(apps ? { apps } : {}),
		skills: store,
		isSuperseded: checks.isSuperseded,
		spentToday: checks.spentToday,
		onUsage: record,
		...(fn.rollover ? { rollover: fn.rollover } : {}),
		now: () => now().getTime(),
	});

	await Promise.all([
		db
			.update(chatsTurns)
			.set({ steps: step + 1 })
			.where(eq(chatsTurns.id, turnId)),
		result.state === "failed"
			? settleFunctionTurn(deps, turnId, {
					error: result.error ?? "the step failed",
				})
			: null,
		result.state === "done" || result.state === "asked"
			? settleFunctionTurn(deps, turnId, {
					...(result.answer ? { answer: result.answer } : {}),
					...(result.error ? { error: result.error } : {}),
				})
			: null,
	]);
	// After the step's result is stored: a retry then finds the turn settled, not a fresh session.
	if (result.rollover) {
		await rollOver(result.rollover).catch((error: unknown) =>
			console.error(
				`[chats] turn ${turnId}: the session was not rolled over:`,
				error,
			),
		);
	}
	const leftMs = untilMs - now().getTime();
	return result.state === "waiting"
		? { state: "waiting", waiting: result.waiting ?? [], leftMs }
		: {
				state: result.state,
				leftMs,
				...(result.replied ? { replied: true } : {}),
			};
}

/** A background step stopped before its end can leave AGENTS.md as a command changed it: put back before it is read. */
async function restoreAgentsMd(
	host: Parameters<typeof restoreKeptFile>[0],
	sessionId: string,
	turnId: string,
) {
	try {
		if (
			await restoreKeptFile(host, {
				sessionId,
				path: `${AGENT_DIR}/AGENTS.md`,
				id: crypto.randomUUID(),
			})
		)
			console.warn(
				`[chats] turn ${turnId}: AGENTS.md was left changed by a stopped step and was put back`,
			);
	} catch (error) {
		console.error(`[chats] turn ${turnId}: AGENTS.md not put back:`, error);
	}
}
