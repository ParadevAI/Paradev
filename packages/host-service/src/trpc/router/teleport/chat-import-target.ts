import type { ChatRuntime } from "@superset/chat-runtime";
import { TRPCError } from "@trpc/server";

export function assertChatImportTarget(
	chat: Pick<ChatRuntime, "sessions" | "live" | "journal">,
	input: {
		workspaceId: string;
		chatSessionId: string;
		session: {
			harness: string;
			harnessSessionId: string;
			epoch: string;
			lastSeq: number;
		};
	},
) {
	const id = input.chatSessionId;
	const current = chat.sessions.get(id);
	const live = chat.live.get(id);
	if (!live && !current) return false;
	if (!live && current?.closedAt) {
		if (chat.journal.cursor(id).epoch !== input.session.epoch) return false;
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: "The chat changed during the move. Try again.",
		});
	}

	if (
		current &&
		current.scopeId !== input.workspaceId &&
		current.harness === input.session.harness &&
		current.harnessSessionId === input.session.harnessSessionId &&
		current.status === "idle" &&
		!current.queuedCount &&
		!live?.queuedCount &&
		!live?.state.backgroundTasks?.some((task) => task.kind === "subagent")
	) {
		const cursor = chat.journal.cursor(id);
		if (
			cursor.epoch === input.session.epoch &&
			cursor.seq === input.session.lastSeq
		)
			return true;
	}
	throw new TRPCError({
		code: "PRECONDITION_FAILED",
		message: "This chat is already open on the destination device.",
	});
}
