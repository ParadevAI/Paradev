import type {
	ApiMessagePage,
	ApiThread,
	ApiThreadPage,
	ApiThreadRead,
	StartedThread,
} from "@superset/chats-sync";
import { db } from "@superset/db/client";
import { chatsMessages } from "@superset/db/schema";
import type { TRPCRouterRecord } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { chatsProcedure } from "../utils/chatsProcedure";
import { notFound } from "../utils/errors";
import { assertMember, memberThread } from "../utils/membership";
import { cardTasks, olderMessages } from "../utils/messageLists";
import { startThread } from "./memberThreads";
import { ofTask } from "./of-task";
import { inPlace } from "./place";
import { readThread, threadsOfChat, threadViews } from "./threads";

const TEXT_MAX = 10_000;

const threadInput = z.object({ threadId: z.string().uuid() });

/** The threads of a chat, for its members. What is said in one goes through `sendMessage` with its `threadId`. */
export const chatsThreadsRouter = {
	/** The one used last first. `before` is the last thread of the page before. */
	list: chatsProcedure
		.input(
			z.object({
				groupId: z.string().uuid(),
				taskId: z.string().uuid().optional(),
				automationId: z.string().uuid().optional(),
				before: z
					.object({ at: z.coerce.date(), id: z.string().uuid() })
					.optional(),
				limit: z.number().int().min(1).max(100).default(30),
			}),
		)
		.query(async ({ ctx, input }): Promise<ApiThreadPage> => {
			const userId = ctx.session.user.id;
			await assertMember(userId, input.groupId);
			const page = await threadsOfChat(input.groupId, input);
			return {
				threads: await threadViews(page.threads, userId),
				hasMore: page.hasMore,
			};
		}),

	get: chatsProcedure
		.input(threadInput)
		.query(async ({ ctx, input }): Promise<ApiThread> => {
			const userId = ctx.session.user.id;
			const [thread] = await threadViews(
				[await memberThread(userId, input.threadId)],
				userId,
			);
			if (!thread) throw notFound("Thread not found");
			return thread;
		}),

	ofTask,

	/** Up to `limit` messages of the thread from before `beforeId`, or its newest, oldest first. */
	messages: chatsProcedure
		.input(
			threadInput.extend({
				beforeId: z.string().uuid().optional(),
				limit: z.number().int().min(1).max(200).default(50),
			}),
		)
		.query(
			async ({
				ctx,
				input,
			}): Promise<ApiMessagePage & { hasOlder: boolean }> => {
				const thread = await memberThread(ctx.session.user.id, input.threadId);
				const { messages, hasOlder } = await olderMessages(
					{ groupId: thread.groupId, threadId: thread.id },
					input,
				);
				return {
					messages,
					apps: [],
					tasks: await cardTasks(messages),
					hasOlder,
				};
			},
		),

	start: chatsProcedure
		.input(
			z.object({
				groupId: z.string().uuid(),
				text: z.string().trim().min(1).max(TEXT_MAX),
				clientId: z.string().min(1).max(100),
			}),
		)
		.mutation(async ({ ctx, input }): Promise<StartedThread> => {
			const userId = ctx.session.user.id;
			await assertMember(userId, input.groupId);
			return startThread(userId, input);
		}),

	/** The person has read the thread up to this message; null when they already had. From then on its new messages count as unread for them. */
	markRead: chatsProcedure
		.input(threadInput.extend({ messageId: z.string().uuid() }))
		.mutation(
			async ({ ctx, input }): Promise<{ read: ApiThreadRead | null }> => {
				const userId = ctx.session.user.id;
				const thread = await memberThread(userId, input.threadId);
				const [message] = await db
					.select()
					.from(chatsMessages)
					.where(
						and(
							eq(chatsMessages.id, input.messageId),
							inPlace(chatsMessages, {
								groupId: thread.groupId,
								threadId: thread.id,
							}),
						),
					);
				if (!message) throw notFound("No such message in this thread");
				return { read: await readThread(userId, message) };
			},
		),
} satisfies TRPCRouterRecord;
