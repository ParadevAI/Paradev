import { db } from "@superset/db/client";
import { chatsTurns } from "@superset/db/schema";
import {
	agentFileReader,
	readAgentFiles,
} from "@superset/dev-runtime/agentFiles";
import { turnAppServers } from "@superset/dev-runtime/apps";
import { createBoxHost } from "@superset/dev-runtime/boxHost";
import type { DevDefinition } from "@superset/dev-runtime/definition";
import { stepPrompt, turnInput } from "@superset/dev-runtime/prompt/step";
import type {
	RolloverLimits,
	RolloverReason,
} from "@superset/dev-runtime/rollover";
import {
	boxHostClient,
	type ModelUsage,
	runTurnStep,
	StepAppTransport,
	type StepState,
	type TurnStepModel,
	writeHandoverNote,
} from "@superset/dev-runtime/runTurnStep";
import type { SessionLog } from "@superset/dev-runtime/sessionLog";
import type { PluginReader } from "@superset/dev-runtime/skills";
import { syncBoxSkills } from "@superset/dev-runtime/skills";
import { eq } from "drizzle-orm";
import { recordUsage, spentToday } from "./box-api";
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
import { insertJob, jobSink } from "./job-sink";
import { openSession, rollOverSession } from "./sessions";
import { reportTriggerEvents } from "./trigger-turns";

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

/** As much of one of the Dev's files as a prompt takes. */
const AGENT_FILE_MAX_BYTES = 64 * 1024;

async function isTriggerTurn(turnId: string) {
	const [turn] = await db
		.select({ triggerId: chatsTurns.triggerId })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turnId));
	return Boolean(turn?.triggerId);
}

async function isSuperseded(turnId: string) {
	const [turn] = await db
		.select({ superseded: chatsTurns.superseded })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turnId));
	return turn?.superseded ?? true;
}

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
): Promise<StepState> {
	const fn = deps.functionTurns;
	if (!fn) {
		await settleFunctionTurn(deps, turnId, { error: NOT_HERE });
		return "failed";
	}
	if (await isSuperseded(turnId)) return "superseded";
	const started = await functionTurnInput(deps, turnId);
	if (!started) {
		if (await isTriggerTurn(turnId)) {
			await settleFunctionTurn(deps, turnId, {});
			return "done";
		}
		await settleFunctionTurn(deps, turnId, {
			error: "there was nothing to run",
		});
		return "failed";
	}
	const { turn } = started;
	const background = turn.triggerId !== null;
	if (step === 0) await beginFunctionTurn(turn, started.userId);
	const claims: BoxClaims = {
		agentId: turn.agentId,
		groupId: turn.groupId,
		userId: started.userId,
		turnId,
	};
	const now = () => deps.now?.() ?? new Date();
	const session = await openSession(turn.agentId, turn.groupId, turn.triggerId);
	const sessionLog = fn.sessionLog(session.id);
	const fresh = (await sessionLog.read()).length === 0;
	let boxUp = false;
	const ensureTurnBox = async (key: string) => {
		const access = await ensureBox(deps, key);
		if (!boxUp) await boxForFunctionTurn(turnId, access.boxId);
		boxUp = true;
		return access;
	};
	const readHost = createBoxHost({
		boxKey: turn.agentId,
		ensureBox: ensureTurnBox,
		fetch: deps.execFetch,
		now: () => now().getTime(),
	});
	const { definition, store, files } = await resolveTurnDev(
		{ devId: turn.agentId, turnId },
		{
			readFiles: () =>
				readAgentFiles(boxHostClient(readHost, session.id), {
					maxBytes: AGENT_FILE_MAX_BYTES,
				}),
			readPlugin: fn.readPlugin,
		},
	);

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
		);
	};
	const result = await runTurnStep({
		turn: {
			id: turnId,
			step,
			attempt,
			input: turnInput(started.text, started.chat, {
				fresh,
				handover: fresh ? session.handover : null,
			}),
			startedAtMs: (turn.startedAt ?? now()).getTime(),
			...(background
				? { kind: "background" as const }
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
		model: await fn.model(definition),
		budgetMs: fn.budgetMs,
		...(apps ? { apps } : {}),
		skills: store,
		isSuperseded: () => isSuperseded(turnId),
		spentToday: () => spentToday(claims, now()),
		onJobStarted: jobSink(
			{ insert: insertJob, watch: deps.turnRuns.watchJob },
			{ agentId: turn.agentId, groupId: turn.groupId, turnId },
		),
		onUsage: record,
		...(fn.rollover ? { rollover: fn.rollover } : {}),
		now: () => now().getTime(),
	});

	if (result.rollover) {
		await rollOver(result.rollover).catch((error: unknown) =>
			console.error(
				`[chats] turn ${turnId}: the session was not rolled over:`,
				error,
			),
		);
	}

	await db
		.update(chatsTurns)
		.set({ steps: step + 1 })
		.where(eq(chatsTurns.id, turnId));
	if (result.state === "failed")
		await settleFunctionTurn(deps, turnId, {
			error: result.error ?? "the step failed",
		});
	if (result.state === "done" || result.state === "asked")
		await settleFunctionTurn(deps, turnId, {
			...(result.answer ? { answer: result.answer } : {}),
		});
	return result.state;
}
