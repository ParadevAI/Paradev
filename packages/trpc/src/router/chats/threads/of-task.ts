import type { ApiThread } from "@superset/chats-sync";
import { z } from "zod";
import { TaskError, threadOfTask } from "../tasks/chat-tasks";
import { chatsTurnRuntime } from "../turns/runtime";
import { chatsProcedure } from "../utils/chatsProcedure";
import { notFound } from "../utils/errors";
import { threadViews } from "./threads";

/** The thread of a task of the chat, for its members; made when there is none. */
export const ofTask = chatsProcedure
	.input(z.object({ taskId: z.string().uuid(), groupId: z.string().uuid() }))
	.mutation(async ({ ctx, input }): Promise<ApiThread> => {
		const userId = ctx.session.user.id;
		const thread = await threadOfTask(
			chatsTurnRuntime(),
			{ kind: "user", userId },
			input,
		).catch((error: unknown) => {
			if (error instanceof TaskError && error.status === 404)
				throw notFound(error.message);
			throw error;
		});
		const [view] = await threadViews([thread], userId);
		if (!view) throw notFound("Thread not found");
		return view;
	});
