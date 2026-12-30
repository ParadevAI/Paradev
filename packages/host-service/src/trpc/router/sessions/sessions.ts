import {
	composerApprovals,
	isBlockingApproval,
	presetForAcpHarness,
} from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";
import { cursorSchema } from "@superset/chat/protocol";
import type { ChatRuntime } from "@superset/chat-runtime";
import { shellArg, visibleLine } from "@superset/shared/chat-session-text";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, queryProcedure, router } from "../../index";
import {
	chatLaunchTarget,
	reactivateWorkspace,
	storedChatConfig,
} from "../agents/agents";
import { seedDefaultsIfEmpty } from "../settings/agent-configs";
import {
	conversationChat,
	createChatSessionInWorkspace,
	createChatSessionSchema,
	requireChatRuntime,
	requireChatSession,
	requireSessionWorkspace,
	restartStoppedChat,
} from "./session-service";
import { CommandResults } from "./utils/commandResults";
import { currentModeId } from "./utils/currentModeId";
import { pendingApprovals, pendingRequests } from "./utils/pendingRequests";
import { requestAnswerSchema } from "./utils/requestDecision";
import { RequestError } from "./utils/requestError";
import {
	answerApproval,
	decisionText,
	isBeingAnswered,
	respondToRequest,
} from "./utils/respondToRequest";
import { sessionsClientId } from "./utils/sessionsClientId";

const commandResults = new WeakMap<ChatRuntime, CommandResults>();

function resultsOf(chat: ChatRuntime): CommandResults {
	const results = commandResults.get(chat) ?? new CommandResults();
	commandResults.set(chat, results);
	return results;
}

interface PromptInput {
	workspaceId: string;
	sessionId: string;
	prompt: string;
	mode?: "queue" | "steer";
	commandId: string;
}

export interface PromptResult {
	itemId: string;
	queued: boolean;
	steered: boolean;
	answered?: { requestId: string; title: string; answer: string };
	cancelledRequestIds?: string[];
}

function sendPrompt(chat: ChatRuntime, input: PromptInput): PromptResult {
	const turn =
		input.mode === "steer" ? chat.live.get(input.sessionId)?.turn : null;
	const steered = turn?.status === "running";
	const result = chat.commands.prompt({
		commandId: input.commandId,
		sessionId: input.sessionId,
		clientId: sessionsClientId(input.commandId),
		content: [{ type: "text", text: input.prompt }],
		...(steered ? { steer: { expectedTurnId: turn.id } } : {}),
	});
	return { ...result, steered };
}

async function sendPromptPastRequests(
	chat: ChatRuntime,
	input: PromptInput,
): Promise<PromptResult> {
	const { sessionId } = input;
	const content: UserContent[] = [{ type: "text", text: input.prompt }];
	const pending = pendingApprovals(chat, sessionId);
	const { answer, blocking } = composerApprovals(pending, content);
	const question = pending.find(({ id }) => id === answer?.id);
	if (answer && question) {
		try {
			await answerApproval(chat, sessionId, question, answer.decision);
		} catch (error) {
			if (!(error instanceof RequestError)) throw error;
			throw new TRPCError({ code: "CONFLICT", message: error.message });
		}
		return {
			itemId: question.id,
			queued: false,
			steered: false,
			answered: {
				requestId: question.id,
				title: question.title,
				answer: decisionText(question, answer.decision),
			},
		};
	}
	const turnRuns = chat.live.get(sessionId)?.turn?.status === "running";
	const holding =
		blocking.length || turnRuns ? pending.filter(isBlockingApproval) : [];
	const steerCancelsAll = blocking.length === holding.length;
	if (input.mode !== "steer" && holding.length > 0)
		throw new TRPCError({
			code: "CONFLICT",
			message: [
				"The prompt was not sent: the agent waits for an answer first.",
				...holding.map(
					({ id, title }) =>
						`${visibleLine(title)}\n  paradev sessions respond --workspace ${input.workspaceId} --session ${shellArg(sessionId)} --request ${shellArg(id)}`,
				),
				`Add the --local or --host you sent this with, and --allow, --decline, --option or --answer. Without that command, update the CLI or answer in the Paradev app. Mode steer sends the prompt now${steerCancelsAll ? " and cancels the request" : ", but a subagent's request stays open until it is answered"}.`,
			].join("\n"),
		});
	const cancelled = blocking.filter(
		({ id }) => !isBeingAnswered(chat, sessionId, id),
	);
	for (const { id } of cancelled)
		chat.commands.respondToApproval({
			commandId: crypto.randomUUID(),
			sessionId,
			approvalId: id,
			decision: { type: "cancel" },
		});
	return {
		...sendPrompt(chat, input),
		...(cancelled.length
			? { cancelledRequestIds: cancelled.map(({ id }) => id) }
			: {}),
	};
}

const sessionInput = z.object({
	workspaceId: z.string().uuid(),
	sessionId: z.string().min(1),
});

export const sessionsRouter = router({
	closedMidTurn: queryProcedure.query(
		({ ctx }) => ctx.runtime.closedMidTurn?.list() ?? [],
	),
	resumeClosedMidTurn: protectedProcedure.mutation(async ({ ctx }) => ({
		resumed: (await ctx.runtime.closedMidTurn?.resume()) ?? 0,
	})),
	keepClosedMidTurnPaused: protectedProcedure.mutation(({ ctx }) => {
		ctx.runtime.closedMidTurn?.keepPaused();
		return { ok: true };
	}),
	capabilities: protectedProcedure
		.input(z.object({ agent: z.string().min(1) }))
		.query(({ ctx, input }) => {
			seedDefaultsIfEmpty(ctx.db);
			const target = chatLaunchTarget(ctx.db, {
				workspaceId: "",
				agent: input.agent,
				prompt: "",
				surface: "chat",
			});
			return {
				supportsPinnedModel: true,
				supported:
					!!target && !!ctx.runtime.chat?.()?.live.supports(target.harness),
			};
		}),
	create: protectedProcedure
		.input(createChatSessionSchema)
		.mutation(async ({ ctx, input }) => {
			const created = await createChatSessionInWorkspace(ctx, input);
			reactivateWorkspace(ctx, requireSessionWorkspace(ctx, input.workspaceId));
			return created;
		}),
	list: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string().uuid(),
				limit: z.number().int().positive().max(200).default(50),
			}),
		)
		.query(({ ctx, input }) => {
			requireSessionWorkspace(ctx, input.workspaceId);
			const chat = requireChatRuntime(ctx);
			return chat.commands
				.listSessions({
					scopeId: input.workspaceId,
					limit: input.limit,
				})
				.filter((session) => presetForAcpHarness(session.harness))
				.map((session) => ({
					...session,
					modeId: currentModeId(chat, session.sessionId),
					pendingRequests: pendingRequests(chat, session.sessionId),
				}));
		}),
	get: protectedProcedure.input(sessionInput).query(({ ctx, input }) => {
		const { chat, ...result } = requireChatSession(
			ctx,
			input.workspaceId,
			input.sessionId,
		);
		return {
			...result,
			modeId: currentModeId(chat, input.sessionId),
			pendingRequests: pendingRequests(chat, input.sessionId),
		};
	}),
	read: protectedProcedure
		.input(
			sessionInput.extend({
				limit: z.number().int().positive().max(500).default(200),
				before: cursorSchema.optional(),
			}),
		)
		.query(({ ctx, input }) => {
			const { chat } = requireChatSession(
				ctx,
				input.workspaceId,
				input.sessionId,
			);
			const page = chat.commands.getItems({
				sessionId: input.sessionId,
				limit: input.limit,
				before: input.before,
			});
			if (!page.ok) return page;
			return {
				...page,
				pendingRequests: pendingRequests(chat, input.sessionId),
			};
		}),
	send: protectedProcedure
		.input(
			sessionInput.extend({
				prompt: z.string().min(1),
				commandId: z.string().uuid().optional(),
				mode: z.enum(["queue", "steer"]).optional(),
				/** Released callers do not send this and must keep the plain queue and steer. */
				handleRequests: z.boolean().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const { chat, live } = requireChatSession(
				ctx,
				input.workspaceId,
				input.sessionId,
			);
			if (!live || chat.live.get(input.sessionId)?.state.status === "dead")
				throw new TRPCError({
					code: "CONFLICT",
					message:
						"This chat session is stopped. Resume it before sending a prompt.",
				});
			const commandId = input.commandId ?? crypto.randomUUID();
			const prompt = { ...input, commandId };
			const result = input.handleRequests
				? await resultsOf(chat).run(
						`send:${input.sessionId}:${commandId}`,
						() => sendPromptPastRequests(chat, prompt),
					)
				: sendPrompt(chat, prompt);
			reactivateWorkspace(ctx, requireSessionWorkspace(ctx, input.workspaceId));
			return result;
		}),
	respond: protectedProcedure
		.input(
			sessionInput.extend({
				requestId: z.string().min(1).optional(),
				answer: requestAnswerSchema,
				message: z.string().optional(),
				commandId: z.string().uuid().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const { chat } = requireChatSession(
				ctx,
				input.workspaceId,
				input.sessionId,
			);
			const commandId = input.commandId ?? crypto.randomUUID();
			try {
				const result = await resultsOf(chat).run(
					`respond:${input.sessionId}:${input.requestId ?? ""}:${commandId}`,
					() => respondToRequest(chat, input),
				);
				return {
					ok: true as const,
					...result,
					pendingRequests: pendingRequests(chat, input.sessionId),
				};
			} catch (error) {
				if (!(error instanceof RequestError)) throw error;
				return {
					ok: false as const,
					code: error.code,
					message: error.message,
					requestId: error.requestId ?? null,
					pendingRequests: pendingRequests(chat, input.sessionId),
				};
			}
		}),
	setMode: protectedProcedure
		.input(sessionInput.extend({ mode: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			const { chat } = requireChatSession(
				ctx,
				input.workspaceId,
				input.sessionId,
			);
			const live = chat.live.get(input.sessionId);
			if (!live || live.state.status === "dead")
				throw new TRPCError({
					code: "CONFLICT",
					message:
						"This chat session is stopped. Resume it before changing its mode.",
				});
			const modes = live.state.availableModes ?? [];
			if (modes.length === 0)
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message:
						"This chat session has reported no modes. It may still be starting, or its agent has none.",
				});
			if (!modes.some((mode) => mode.id === input.mode))
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: visibleLine(
						`Unknown mode "${input.mode}" for this chat session. Choose one of: ${modes.map((mode) => mode.id).join(", ")}.`,
					),
				});
			// `commands.setMode` would also save the mode as the start mode of the user's next chats.
			if (!(await live.setMode(input.mode)))
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: `The agent did not take mode "${input.mode}".`,
				});
			return { sessionId: input.sessionId, modeId: input.mode };
		}),
	close: protectedProcedure.input(sessionInput).mutation(({ ctx, input }) => {
		const { chat } = requireChatSession(
			ctx,
			input.workspaceId,
			input.sessionId,
		);
		return chat.commands.closeSession({
			sessionId: input.sessionId,
			userClosed: true,
		});
	}),
	resume: protectedProcedure
		.input(sessionInput.extend({ commandId: z.string().uuid().optional() }))
		.use(async ({ ctx, input, next }) => {
			const result = await next();
			if (result.ok)
				reactivateWorkspace(
					ctx,
					requireSessionWorkspace(ctx, input.workspaceId),
				);
			return result;
		})
		.mutation(async ({ ctx, input }) => {
			const { chat, session: named } = requireChatSession(
				ctx,
				input.workspaceId,
				input.sessionId,
			);
			const presetId = presetForAcpHarness(named.harness);
			if (!presetId)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "This provider does not support ACP chat.",
				});
			const session = conversationChat(chat, named);
			const running = chat.live.get(session.sessionId);
			if (running && running.state.status !== "dead")
				return {
					kind: "chat" as const,
					sessionId: session.sessionId,
					terminalId: running.terminalId ?? session.sessionId,
					label: presetId,
				};
			if (!session.harnessSessionId)
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "This chat has no saved provider session to resume.",
				});
			// Reopen on the agent config it ran under, so it keeps that account.
			// A config deleted or moved to another CLI since then falls back to
			// the default account, and the reply says so.
			const { stored, keeps: keepsConfig } = storedChatConfig(ctx.db, session);
			const restarted =
				!session.agentConfigId || keepsConfig
					? await restartStoppedChat(ctx, session)
					: null;
			if (restarted)
				return { kind: "chat" as const, ...restarted, label: presetId };
			const created = await createChatSessionInWorkspace(
				ctx,
				{
					workspaceId: input.workspaceId,
					agent: keepsConfig && stored ? stored.id : presetId,
					resumeSessionId: session.harnessSessionId,
					commandId: input.commandId,
				},
				{ withoutAgentConfig: !keepsConfig },
			);
			if (!session.agentConfigId || keepsConfig) return created;
			return {
				...created,
				notice: stored
					? `Agent "${stored.label}" no longer runs this chat's CLI, so the chat resumed on the default ${presetId} account.`
					: `The agent this chat ran under was deleted, so the chat resumed on the default ${presetId} account.`,
			};
		}),
});
