import {
	backgroundSubagentInputSchema,
	cancelTurnInputSchema,
	closeSessionInputSchema,
	createSessionInputSchema,
	discoverSessionsInputSchema,
	forkSessionInputSchema,
	getItemBodiesInputSchema,
	getItemsInputSchema,
	getOutlineInputSchema,
	getSessionInputSchema,
	getTurnChangesInputSchema,
	listSessionsInputSchema,
	notRunningSessionId,
	promptInputSchema,
	queuedPromptInputSchema,
	respondToApprovalInputSchema,
	respondToUsageLimitInputSchema,
	resumeQueueInputSchema,
	rewindSessionInputSchema,
	setConfigOptionInputSchema,
	setModeInputSchema,
	steerSubagentInputSchema,
	stopBackgroundTaskInputSchema,
	undoTurnFilesInputSchema,
	updateQueuedPromptInputSchema,
} from "@superset/chat/protocol";
import { presetForAnyHarness } from "@superset/chat/core";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { initTRPC, TRPCError } from "@trpc/server";
import { z } from "zod";
import type { TurnUndoResult } from "../../checkpoints";
import type { ChatRuntime } from "../../index";

const t = initTRPC.create();

export const createChatCallerFactory = t.createCallerFactory;

const nextPromptInputSchema = z.object({
	sessionId: z.string().min(1).max(200),
	turnId: z.string().min(1).max(200),
	userMessage: z.string().trim().min(1).max(4_000).optional(),
	assistantReply: z.string().trim().min(1).max(4_000).optional(),
	modelId: z.string().min(1).max(200).optional(),
});

export type NextPromptFallbackInput = z.infer<typeof nextPromptInputSchema> & {
	agent: string;
	agentConfigId?: string;
	scopeId: string;
	cwd?: string;
	terminalId?: string;
};

export type ChatRouterOptions = {
	/** Asks the chat's own agent CLI, for agents with no native suggestion. */
	suggestNextPrompt?: (
		input: NextPromptFallbackInput,
		signal?: AbortSignal,
	) => Promise<string | null>;
	resolveCwd(workspaceId: string): string | Promise<string>;
};

const UNKNOWN_HARNESS = /^unknown harness /;
const NOT_QUEUED = /^prompt .+ is not queued$/;

function mapCommandError(runtime: ChatRuntime, error: unknown): unknown {
	if (error instanceof TRPCError) return error;
	if (!(error instanceof Error)) return error;
	if (UNKNOWN_HARNESS.test(error.message)) {
		return new TRPCError({
			code: "BAD_REQUEST",
			message: error.message,
			cause: error,
		});
	}
	if (NOT_QUEUED.test(error.message)) {
		return new TRPCError({
			code: "NOT_FOUND",
			message: error.message,
			cause: error,
		});
	}
	const sessionId = notRunningSessionId(error.message);
	if (sessionId) {
		return new TRPCError({
			code: runtime.sessions.get(sessionId) ? "CONFLICT" : "NOT_FOUND",
			message: error.message,
			cause: error,
		});
	}
	return error;
}

export function createChatRouter(
	runtime: ChatRuntime,
	options: ChatRouterOptions,
) {
	function guarded<T>(execute: () => T): T {
		try {
			const result = execute();
			if (result instanceof Promise) {
				return result.catch((error: unknown) => {
					throw mapCommandError(runtime, error);
				}) as T;
			}
			return result;
		} catch (error) {
			throw mapCommandError(runtime, error);
		}
	}

	/** The worktree of the session's own workspace; null when the caller names another. */
	async function sessionCwd(
		sessionId: string,
		workspaceId: string,
	): Promise<string | null> {
		const scopeId = runtime.sessions.get(sessionId)?.scopeId;
		return scopeId === workspaceId ? options.resolveCwd(scopeId) : null;
	}

	return t.router({
		suggestNextPrompt: t.procedure
			.input(nextPromptInputSchema)
			.mutation(async ({ input, signal }) => {
				const session = runtime.live.get(input.sessionId);
				if (
					!session ||
					session.busy ||
					session.turn?.status !== "completed" ||
					session.turn.id !== input.turnId
				) {
					return { suggestion: null };
				}
				const native = await session.suggestNextPrompt(input.turnId, signal);
				if (native !== undefined) return { suggestion: native };
				const agent = presetForAnyHarness(session.harness);
				const suggestion =
					agent && !signal?.aborted
						? await options.suggestNextPrompt?.(
								{
									...input,
									agent,
									agentConfigId: session.agentConfigId,
									scopeId: session.scopeId,
									cwd: session.cwd,
									terminalId: session.terminalId,
								},
								signal,
							)
						: null;
				return { suggestion: suggestion ?? null };
			}),

		createSession: t.procedure
			.input(createSessionInputSchema)
			.mutation(async ({ input }) => {
				const { workspaceId, ...rest } = input;
				const cwd = await options.resolveCwd(workspaceId);
				return guarded(() =>
					runtime.commands.createSession({
						...rest,
						scopeId: workspaceId,
						cwd,
						interactive: true,
					}),
				);
			}),

		prompt: t.procedure
			.input(promptInputSchema)
			.mutation(({ input }) => guarded(() => runtime.commands.prompt(input))),

		removeQueuedPrompt: t.procedure
			.input(queuedPromptInputSchema)
			.mutation(({ input }) =>
				guarded(() => runtime.commands.removeQueuedPrompt(input)),
			),

		steerQueuedPrompt: t.procedure
			.input(queuedPromptInputSchema)
			.mutation(({ input }) =>
				guarded(() => runtime.commands.steerQueuedPrompt(input)),
			),

		updateQueuedPrompt: t.procedure
			.input(updateQueuedPromptInputSchema)
			.mutation(({ input }) =>
				guarded(() => runtime.commands.updateQueuedPrompt(input)),
			),

		resumeQueue: t.procedure
			.input(resumeQueueInputSchema)
			.mutation(({ input }) =>
				guarded(() => runtime.commands.resumeQueue(input)),
			),

		respondToUsageLimit: t.procedure
			.input(respondToUsageLimitInputSchema)
			.mutation(({ input }) =>
				guarded(() => runtime.commands.respondToUsageLimit(input)),
			),

		cancelTurn: t.procedure
			.input(cancelTurnInputSchema)
			.mutation(({ input }) =>
				guarded(() => runtime.commands.cancelTurn(input)),
			),

		stopBackgroundTask: t.procedure
			.input(stopBackgroundTaskInputSchema)
			.mutation(({ input }) =>
				guarded(() => runtime.commands.stopBackgroundTask(input)),
			),

		steerSubagent: t.procedure
			.input(steerSubagentInputSchema)
			.mutation(async ({ input }) => ({
				result: (await guarded(() => runtime.commands.steerSubagent(input)))
					? ("steered" as const)
					: ("finished" as const),
			})),

		backgroundSubagent: t.procedure
			.input(backgroundSubagentInputSchema)
			.mutation(async ({ input }) => ({
				result: (await guarded(() =>
					runtime.commands.backgroundSubagent(input),
				))
					? ("moved" as const)
					: ("refused" as const),
			})),

		respondToApproval: t.procedure
			.input(respondToApprovalInputSchema)
			.mutation(({ input }) =>
				guarded(() => runtime.commands.respondToApproval(input)),
			),

		setMode: t.procedure
			.input(setModeInputSchema)
			.mutation(({ input }) => guarded(() => runtime.commands.setMode(input))),

		setConfigOption: t.procedure
			.input(setConfigOptionInputSchema)
			.mutation(({ input }) =>
				guarded(() => runtime.commands.setConfigOption(input)),
			),

		forkSession: t.procedure
			.input(forkSessionInputSchema.extend({ workspaceId: z.string().min(1) }))
			.mutation(async ({ input }) => {
				const { workspaceId, ...rest } = input;
				const cwd = await options.resolveCwd(workspaceId);
				return guarded(() => runtime.commands.forkSession({ ...rest, cwd }));
			}),

		rewindSession: t.procedure
			.input(
				rewindSessionInputSchema.extend({ workspaceId: z.string().min(1) }),
			)
			.mutation(async ({ input }) => {
				const { workspaceId, ...rest } = input;
				const cwd = await options.resolveCwd(workspaceId);
				return guarded(() => runtime.commands.rewindSession({ ...rest, cwd }));
			}),

		closeSession: t.procedure
			.input(closeSessionInputSchema)
			.mutation(({ input }) => runtime.commands.closeSession(input)),

		getSession: t.procedure
			.input(getSessionInputSchema)
			.query(({ input }) => runtime.commands.getSession(input)),

		undoTurnFiles: t.procedure
			.input(
				undoTurnFilesInputSchema.extend({ workspaceId: z.string().min(1) }),
			)
			.mutation(async ({ input }): Promise<TurnUndoResult> => {
				const { workspaceId, ...rest } = input;
				const cwd = await sessionCwd(rest.sessionId, workspaceId);
				if (!cwd) return { status: "refused", reason: "missing" };
				return runtime.commands.undoTurnFiles({ ...rest, cwd });
			}),

		getTurnChanges: t.procedure
			.input(
				getTurnChangesInputSchema.extend({ workspaceId: z.string().min(1) }),
			)
			.query(async ({ input }) => {
				const { workspaceId, ...rest } = input;
				const cwd = await sessionCwd(rest.sessionId, workspaceId);
				if (!cwd) return null;
				return runtime.commands.getTurnChanges({ ...rest, cwd });
			}),

		getQueue: t.procedure
			.input(getSessionInputSchema)
			.query(({ input }) => runtime.commands.getQueue(input)),

		listSessions: t.procedure
			.input(listSessionsInputSchema)
			.query(({ input }) =>
				runtime.commands.listSessions({
					limit: input.limit,
					...(input.query === undefined ? {} : { query: input.query }),
					...(input.workspaceId === undefined
						? {}
						: { scopeId: input.workspaceId }),
				}),
			),

		discoverSessions: t.procedure
			.input(discoverSessionsInputSchema)
			.query(async ({ input }) => {
				const cwd = await options.resolveCwd(input.workspaceId);
				try {
					return await runtime.commands.discoverSessions({
						harness: input.harness,
						scopeId: input.workspaceId,
						cwd,
						...(input.agentConfigId
							? { agentConfigId: input.agentConfigId }
							: {}),
						...(input.cursor ? { cursor: input.cursor } : {}),
					});
				} catch (error) {
					throw mapCommandError(runtime, error);
				}
			}),

		getItems: t.procedure
			.input(getItemsInputSchema)
			.query(({ input }) => runtime.commands.getItems(input)),

		getOutline: t.procedure
			.input(getOutlineInputSchema)
			.query(({ input }) => runtime.commands.getOutline(input)),

		getItemBodies: t.procedure
			.input(getItemBodiesInputSchema)
			.query(({ input }) => runtime.commands.getItemBodies(input)),
	});
}

export type ChatRouter = ReturnType<typeof createChatRouter>;

export type ChatRouterInputs = inferRouterInputs<ChatRouter>;
export type ChatRouterOutputs = inferRouterOutputs<ChatRouter>;
