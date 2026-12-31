import { presetForAcpHarness } from "@superset/chat/core";
import { cursorSchema } from "@superset/chat/protocol";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import type { HostServiceContext } from "../../../types";
import { isWorkspaceOwner } from "../../../workspaces/archive-state";
import { protectedProcedure, queryProcedure, router } from "../../index";
import {
	chatLaunchTarget,
	reactivateWorkspace,
	storedChatConfig,
} from "../agents/agents";
import { seedDefaultsIfEmpty } from "../settings/agent-configs";
import {
	checkSessionActivation,
	conversationChat,
	createChatSessionInWorkspace,
	createChatSessionSchema,
	requireChatRuntime,
	requireChatSession,
	requireSessionWorkspace,
	restartStoppedChat,
} from "./session-service";
import { sessionsClientId } from "./utils/sessionsClientId";

function reactivateAfterLaunch(ctx: HostServiceContext, workspaceId: string) {
	const current = requireSessionWorkspace(ctx, workspaceId);
	if (isWorkspaceOwner(current, ctx.userId)) reactivateWorkspace(ctx, current);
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
			checkSessionActivation(ctx, input.workspaceId);
			const created = await createChatSessionInWorkspace(ctx, input);
			reactivateAfterLaunch(ctx, input.workspaceId);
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
			return requireChatRuntime(ctx)
				.commands.listSessions({
					scopeId: input.workspaceId,
					limit: input.limit,
				})
				.filter((session) => presetForAcpHarness(session.harness));
		}),
	get: protectedProcedure.input(sessionInput).query(({ ctx, input }) => {
		const { chat: _chat, ...result } = requireChatSession(
			ctx,
			input.workspaceId,
			input.sessionId,
		);
		return result;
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
			return chat.commands.getItems({
				sessionId: input.sessionId,
				limit: input.limit,
				before: input.before,
			});
		}),
	questions: protectedProcedure
		.input(
			z
				.object({
					workspaceId: z.string().uuid(),
					terminalId: z.string().min(1),
					withdraw: z.string().min(1).optional(),
				})
				.strict(),
		)
		.mutation(({ ctx, input }) => {
			const binding = ctx.terminalAgentStore.getChat(input.terminalId);
			if (!binding?.chatSessionId || binding.workspaceId !== input.workspaceId)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "No chat in this terminal.",
				});
			const { chat } = requireChatSession(
				ctx,
				input.workspaceId,
				binding.chatSessionId,
			);
			const session = chat.live.get(binding.chatSessionId);
			if (
				!session ||
				session.terminalId !== input.terminalId ||
				session.state.status === "dead"
			)
				throw new TRPCError({
					code: "CONFLICT",
					message: "This chat is no longer live.",
				});
			if (input.withdraw && !session.withdrawQuestion(input.withdraw))
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "No open optional question with this ID.",
				});
			return { questions: session.optionalQuestions() };
		}),
	send: protectedProcedure
		.input(
			sessionInput.extend({
				prompt: z.string().min(1),
				commandId: z.string().uuid().optional(),
				mode: z.enum(["queue", "steer"]).optional(),
			}),
		)
		.mutation(({ ctx, input }) => {
			checkSessionActivation(ctx, input.workspaceId);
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
			const turn =
				input.mode === "steer" ? chat.live.get(input.sessionId)?.turn : null;
			const steered = turn?.status === "running";
			const result = chat.commands.prompt({
				commandId,
				sessionId: input.sessionId,
				clientId: sessionsClientId(commandId),
				content: [{ type: "text", text: input.prompt }],
				...(steered ? { steer: { expectedTurnId: turn.id } } : {}),
			});
			reactivateAfterLaunch(ctx, input.workspaceId);
			return { ...result, steered };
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
			checkSessionActivation(ctx, input.workspaceId);
			const result = await next();
			if (result.ok) reactivateAfterLaunch(ctx, input.workspaceId);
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
