import { db } from "@superset/db/client";
import { chatsTurns } from "@superset/db/schema";
import {
	type AgentFile,
	agentFileReader,
} from "@superset/dev-runtime/agentFiles";
import { StepAppTransport, turnAppServers } from "@superset/dev-runtime/apps";
import type { DevDefinition } from "@superset/dev-runtime/definition";
import { stepPrompt, turnInput } from "@superset/dev-runtime/prompt/step";
import type {
	RolloverLimits,
	RolloverReason,
} from "@superset/dev-runtime/rollover";
import {
	type ModelUsage,
	RESUME_TEXT,
	runTurnStep,
	type StepState,
	type TurnStepModel,
	writeHandoverNote,
} from "@superset/dev-runtime/runTurnStep";
import {
	handoverNoteOf,
	isFresh,
	type SessionLogClient,
	SessionLogGone,
} from "@superset/dev-runtime/sessionLog";
import type { PluginReader } from "@superset/dev-runtime/skills";
import { syncBoxSkills } from "@superset/dev-runtime/skills";
import { eq } from "drizzle-orm";
import {
	dropAgentFilesCopy,
	filesForNextStep,
	turnAgentFiles,
} from "./agent-files";
import { backgroundHost } from "./background-host";
import { recordUsage, spentTodaySql } from "./box-api";
import type { BoxClaims } from "./box-auth";
import { devBoxClient } from "./box-exec";
import { commandTokenMs, signTurnToken } from "./box-tokens";
import { stepChatActions } from "./chat-actions";
import { stepChatSearch } from "./chat-search";
import { resolveTurnDev } from "./dev-definition";
import {
	beginFunctionTurn,
	boxForFunctionTurn,
	ensureBox,
	functionTurnInput,
	settleFunctionTurn,
	type TurnDeps,
} from "./engine";
import { type StepResult, TURN_MAX_MS } from "./flow";
import { helperTasks, withHelpers } from "./helper-tasks";
import { subagentActions } from "./helpers";
import {
	importOwnerNotes,
	OWNER_NOTES_FILE,
	saveOwnerNotes,
	storedOwnerNotes,
} from "./owner-notes";
import { openSession, replaceGoneSession, rollOverSession } from "./sessions";
import { stepChecks } from "./step-checks";
import { stepTurnKind } from "./turn-kind";

/** What a turn whose runtime is "function" runs on. */
export interface FunctionTurnDeps {
	/** The log of a chats.sessions row, the session's store. */
	sessionLog(sessionId: string): SessionLogClient;
	/** Deletes a session's log, for a deleted Dev or chat. */
	deleteSessionLog(sessionId: string): Promise<void>;
	/** Marks an ended session's log to be deleted later, by the realtime service itself. */
	archiveSessionLog(sessionId: string): Promise<void>;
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
 * come from the turn's step before (`carried`), else from their copy, so the
 * box starts when a tool needs it, or when there is no copy.
 */
export async function runFunctionStep(
	deps: TurnDeps,
	turnId: string,
	step: number,
	attempt: number,
	resumeInput?: string,
	carried?: AgentFile[],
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
		await settleFunctionTurn(deps, turnId, { error: NOTHING_TO_RUN });
		return state("failed");
	}
	const { turn } = started;
	if (turn.settledAt) return state(turn.error ? "failed" : "done");
	const now = () => deps.now?.() ?? new Date();
	const untilMs = (turn.startedAt ?? now()).getTime() + TURN_MAX_MS;
	if (now().getTime() >= untilMs) return { state: "continue", timedOut: true };
	const begun = step === 0 ? beginFunctionTurn(turn, started.userId) : null;
	const claims: BoxClaims = {
		agentId: turn.agentId,
		groupId: turn.groupId,
		userId: started.userId,
		turnId,
	};
	const checks = turnChecks(turnId, claims, now);
	checks.readAhead();
	const chat = { agentId: turn.agentId, groupId: turn.groupId };
	// A session whose log was deleted is replaced: the turn starts a new one from the chat's recent messages.
	const opened = openSession(turn.agentId, turn.groupId).then(async (row) => {
		try {
			return { session: row, logged: await fn.sessionLog(row.id).read() };
		} catch (error) {
			if (!(error instanceof SessionLogGone)) throw error;
			const next = await replaceGoneSession(deps, { ...row, ...chat }, now());
			return { session: next, logged: await fn.sessionLog(next.id).read() };
		}
	});
	let namedBox = turn.boxId;
	let naming: Promise<void> = Promise.resolve();
	let replaceExpiringFor =
		step === 0 || turn.boxId === null ? turnId : undefined;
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
	const readHost = devBoxClient(deps, turn.agentId, () =>
		ensureNamedBox(turn.agentId),
	);
	const storedNotes = storedOwnerNotes(turn.agentId);
	const [{ session, logged }, { definition, store, files }] = await Promise.all(
		[
			opened,
			resolveTurnDev(
				{ devId: turn.agentId, turnId, turn },
				{
					readFiles: async () =>
						carried ??
						turnAgentFiles(
							readHost,
							chat,
							storedNotes.then((notes) => notes === null),
						),
					readPlugin: fn.readPlugin,
				},
			),
		],
	);
	const sessionLog = fn.sessionLog(session.id);
	const fresh = isFresh(logged);
	const resumed = logged.some((row) => row.stepKey.startsWith(`${turnId}:`));
	const input =
		started.text !== null || resumed
			? started
			: await functionTurnInput(deps, turnId);
	if (input === "superseded") return state("superseded");
	if (!input) {
		await settleFunctionTurn(deps, turnId, { error: NOTHING_TO_RUN });
		return state("failed");
	}

	const turnToken = async (ttlMs?: number) =>
		signTurnToken(await deps.boxKeys(), {
			turnId,
			agentId: turn.agentId,
			groupId: turn.groupId,
			now: now().getTime(),
			...(ttlMs === undefined ? {} : { ttlMs }),
		});
	const box = devBoxClient(
		deps,
		turn.agentId,
		async () => {
			const access = await ensureTurnBox(turn.agentId);
			await dropAgentFilesCopy(turn.agentId);
			return access;
		},
		{
			env: {
				...definition.boxEnv,
				...(deps.boxApiUrl ? { DEV_API_URL: deps.boxApiUrl } : {}),
				DEV_GROUP_ID: turn.groupId,
			},
			commandEnv: async ({ maxRuntimeMs }) => ({
				DEV_TURN_TOKEN: (
					await turnToken(
						commandTokenMs(maxRuntimeMs, untilMs - now().getTime()),
					)
				).token,
			}),
			prepare: async (client) => {
				await syncBoxSkills({
					client,
					skills: definition.skills,
					store,
					sessionId: session.id,
				});
			},
		},
	);
	const apps =
		definition.apps.length > 0
			? turnAppServers({
					apps: definition.apps,
					transport: StepAppTransport,
					apiUrl: fn.apiUrl,
					chatId: turn.groupId,
					turnToken,
				})
			: undefined;

	const record = async (models: ModelUsage[]) => {
		await Promise.all(
			models.map(({ model, ...usage }) => recordUsage(claims, model, usage)),
		);
	};
	const ownerNotes =
		(await storedNotes) ??
		(await importOwnerNotes(
			turn.agentId,
			files.find((file) => file.path === OWNER_NOTES_FILE)?.content ?? null,
		));
	const prompt = stepPrompt(definition, agentFileReader(files), ownerNotes);
	const rollOver = async (reason: RolloverReason, entries: unknown[]) => {
		const handover =
			reason === "overflow"
				? { note: null, models: [] }
				: await writeHandoverNote({
						sessionId: session.id,
						entries,
						model: await fn.model(definition),
						prompt,
					});
		await record(handover.models);
		await rollOverSession(deps, { ...session, ...chat }, handover.note, now());
	};
	await Promise.all([begun, naming]);
	// Another Dev's question has no chat turn to read a notice.
	const canBackground = !turn.parentTurnId;
	const scope = {
		agentId: turn.agentId,
		groupId: turn.groupId,
		turnId,
		sessionId: session.id,
	};
	// A log deleted while the step ran: the next attempt of the step starts the new session.
	const replaceIfGone = async (error: unknown): Promise<never> => {
		if (error instanceof SessionLogGone)
			await replaceGoneSession(deps, { ...session, ...chat }, now());
		throw error;
	};
	const kind = stepTurnKind(turn);
	const result = await runTurnStep({
		turn: {
			id: turnId,
			step,
			attempt,
			input:
				input.text !== null
					? turnInput(input.text, input.chat, {
							fresh,
							handover: fresh ? handoverNoteOf(logged) : null,
						})
					: RESUME_TEXT,
			...(resumeInput ? { resumeInput } : {}),
			startedAtMs: (turn.startedAt ?? now()).getTime(),
			...(kind ? { kind } : {}),
		},
		session: { id: session.id },
		definition,
		prompt,
		sessionLog,
		rows: logged,
		box,
		chatActions: stepChatActions(claims, {
			reportsEvent: turn.automationRunId !== null,
		}),
		chatSearch: stepChatSearch(claims),
		saveOwnerNotes: (text) => saveOwnerNotes(turn.agentId, text),
		background: withHelpers(
			backgroundHost(deps, scope),
			helperTasks(deps, scope),
		),
		subagents: subagentActions(deps, {
			...scope,
			userId: started.userId,
			canBackground,
		}),
		canBackground,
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
	}).catch(replaceIfGone);

	await Promise.all([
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
		await rollOver(result.rollover, result.entries ?? []).catch(
			(error: unknown) =>
				console.error(
					`[chats] turn ${turnId}: the session was not rolled over:`,
					error,
				),
		);
	}
	const leftMs = untilMs - now().getTime();
	return result.state === "waiting"
		? {
				state: "waiting",
				waiting: result.waiting ?? [],
				leftMs,
				...filesForNextStep(files),
			}
		: {
				state: result.state,
				leftMs,
				...(result.state === "continue" ? filesForNextStep(files) : {}),
				...(result.replied ? { replied: true } : {}),
			};
}
