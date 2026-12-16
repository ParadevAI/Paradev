import { db } from "@superset/db/client";
import { chatsTurns } from "@superset/db/schema";
import { copyReader } from "@superset/dev-runtime/agentFiles";
import { appsPrompt, turnAppServers } from "@superset/dev-runtime/apps";
import { createBoxHost } from "@superset/dev-runtime/boxHost";
import type { DevDefinition } from "@superset/dev-runtime/definition";
import {
	identityLine,
	memoryPrompt,
	orientationPrompt,
	ownerNotesPrompt,
	turnInput,
} from "@superset/dev-runtime/prompt";
import {
	runTurnStep,
	type StartedJob,
	type StepState,
	type TurnStepModel,
} from "@superset/dev-runtime/runTurnStep";
import type { SessionLog } from "@superset/dev-runtime/sessionLog";
import type { PluginReader } from "@superset/dev-runtime/skills";
import { syncBoxSkills } from "@superset/dev-runtime/skills";
import { eq } from "drizzle-orm";
import { syncAgentFiles } from "./agent-files";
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
	settleFunctionTurn,
	type TurnDeps,
} from "./engine";
import { openSession } from "./sessions";

/** What a turn whose runtime is "function" runs on. */
export interface FunctionTurnDeps {
	/** The log of a chats.sessions row, the session's store. */
	sessionLog(sessionId: string): SessionLog;
	/** The model of a step, for the Dev's definition. */
	model(definition: DevDefinition): Promise<TurnStepModel>;
	/** Where the API's app routes are, for the Dev's apps. */
	apiUrl: string;
	/** The step budget; the Dev's definition says it when absent. */
	budgetMs?: number;
	/** Reads a plugin's files. For tests. */
	readPlugin?: PluginReader;
	/** Records a background job a step started. */
	onJobStarted?: (
		job: StartedJob,
		turn: { agentId: string; groupId: string; turnId: string },
	) => Promise<void>;
}

const NOT_HERE = "function turns don't run in this deployment";

async function isSuperseded(turnId: string) {
	const [turn] = await db
		.select({ superseded: chatsTurns.superseded })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turnId));
	return turn?.superseded ?? true;
}

function stepPrompt(
	definition: DevDefinition,
	read: ReturnType<typeof copyReader>,
) {
	const { identity, agentDir, chatId, ownerOneToOne, devAsk } =
		definition.instructions;
	return {
		preamble: () =>
			[
				identityLine(identity),
				...(identity ? [orientationPrompt(identity, agentDir)] : []),
				...ownerNotesPrompt({ agentDir, identity, ownerOneToOne, read }),
			].join("\n\n"),
		sections: () => [
			...memoryPrompt({
				agentDir,
				groupId: chatId,
				ownerOneToOne,
				devAsk,
				read,
			}),
			...appsPrompt(definition.apps),
		],
	};
}

/**
 * One step of a function turn, as a Workflow step: checks for a newer
 * message, then runs runTurnStep on the chat's open session. The box starts
 * only when a tool needs it; after a step that had it up, the copy of the
 * Dev's files follows the box.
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
		await settleFunctionTurn(deps, turnId, {
			error: "there was nothing to run",
		});
		return "failed";
	}
	const { turn } = started;
	if (step === 0) await beginFunctionTurn(turn, started.userId);
	const claims: BoxClaims = {
		agentId: turn.agentId,
		groupId: turn.groupId,
		userId: started.userId,
		turnId,
	};
	const now = () => deps.now?.() ?? new Date();
	const session = await openSession(turn.agentId, turn.groupId);
	const sessionLog = fn.sessionLog(session.id);
	const fresh = (await sessionLog.read()).length === 0;
	const { definition, store, copy } = await resolveTurnDev(
		{ devId: turn.agentId, turnId },
		{ readPlugin: fn.readPlugin },
	);

	let boxUp = false;
	const boxHost = createBoxHost({
		boxKey: turn.agentId,
		ensureBox: async (key) => {
			const access = await ensureBox(deps, key);
			if (!boxUp) await boxForFunctionTurn(turnId, access.boxId);
			boxUp = true;
			return access;
		},
		env: definition.boxEnv,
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

	const result = await runTurnStep({
		turn: {
			id: turnId,
			step,
			attempt,
			input: turnInput(started.text, started.chat, { fresh }),
			startedAtMs: (turn.startedAt ?? now()).getTime(),
		},
		session: { id: session.id },
		definition,
		prompt: stepPrompt(definition, copyReader(copy)),
		sessionLog,
		boxHost,
		chatActions: stepChatActions(claims),
		model: await fn.model(definition),
		budgetMs: fn.budgetMs,
		...(apps ? { apps } : {}),
		skills: store,
		isSuperseded: () => isSuperseded(turnId),
		spentToday: () => spentToday(claims, now()),
		...(fn.onJobStarted
			? {
					onJobStarted: (job: StartedJob) =>
						fn.onJobStarted?.(job, {
							agentId: turn.agentId,
							groupId: turn.groupId,
							turnId,
						}),
				}
			: {}),
		now: () => now().getTime(),
	});

	await Promise.all(
		result.models.map(({ model, ...usage }) =>
			recordUsage(claims, model, usage),
		),
	);
	if (boxUp) {
		await syncAgentFiles(turn.agentId, boxHost).catch((error: unknown) =>
			console.error(
				`[chats] turn ${turnId}: the Dev's files were not copied:`,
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
		await settleFunctionTurn(deps, turnId, {});
	return result.state;
}
