import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { type Static, Type } from "typebox";
import {
	type SentToThread,
	type StoppedThread,
	sentText,
	stoppedText,
	THREAD_STATES,
	type ThreadList,
	type ThreadMessages,
	type ThreadsQuery,
	threadMessagesText,
	threadsText,
} from "../../threads/index.ts";

export const THREADS_TOOL = "threads";

const ACTIONS = ["list", "read", "send", "start", "stop"] as const;

/** The chat's threads, from its main conversation. A message is posted once per tool call. */
export interface ThreadActions {
	list(query: ThreadsQuery): Promise<ThreadList>;
	read(id: string, query: { limit?: number }): Promise<ThreadMessages>;
	send(id: string, text: string, toolCallId: string): Promise<SentToThread>;
	start(text: string, toolCallId: string): Promise<SentToThread>;
	stop(id: string): Promise<StoppedThread>;
	/** Finishes a send or a start that was cut off before its result; null when it posted no message. */
	resume(toolCallId: string): Promise<SentToThread | null>;
}

const ThreadsParams = Type.Object({
	action: Type.Union(ACTIONS.map((action) => Type.Literal(action))),
	id: Type.Optional(
		Type.String({
			description:
				"For read, send and stop: the thread. The first 8 characters are enough",
		}),
	),
	message: Type.Optional(
		Type.String({
			description:
				"For send and start: the message, with everything the work needs. The thread does not see this conversation",
		}),
	),
	status: Type.Optional(
		Type.Union(
			THREAD_STATES.map((state) => Type.Literal(state)),
			{
				description:
					"For list: only these. needs-you: a question waits for a person; waiting: its work is queued",
			},
		),
	),
	limit: Type.Optional(
		Type.Number({
			description: "For list and read: how many, at most 200",
		}),
	),
	offset: Type.Optional(
		Type.Number({ description: "For list: how many to skip" }),
	),
});

type Params = Omit<Static<typeof ThreadsParams>, "action" | "status"> & {
	action: (typeof ACTIONS)[number];
	status?: ThreadsQuery["status"];
};

/** The `threads` tool, only in a turn of a chat's main conversation: what goes on in the threads beside it. */
export function threadsExtension(actions: ThreadActions) {
	return (pi: ExtensionAPI) => {
		pi.registerTool({
			name: THREADS_TOOL,
			label: "Threads",
			description:
				"The threads of this chat, the conversations beside this one: a task's, a trigger's, or one somebody started. list shows them with their state, read shows a thread's latest messages and its open questions, send posts your message there and the thread's Dev acts on it, start opens a new thread where you work on your message, stop ends your work in a thread. You can send, start and stop only when a person's message started your turn, and stop only when a person asks for it.",
			promptSnippet: "See and control the threads of this chat",
			parameters: ThreadsParams,
			executionMode: "sequential",
			async execute(toolCallId, params) {
				return {
					content: [
						{
							type: "text" as const,
							text: await run(actions, params as Params, toolCallId),
						},
					],
					details: undefined,
				};
			},
		});
	};
}

const given = <T extends object>(fields: T): T =>
	Object.fromEntries(
		Object.entries(fields).filter(([, value]) => value !== undefined),
	) as T;

async function run(
	actions: ThreadActions,
	{ action, id, message, status, limit, offset }: Params,
	toolCallId: string,
): Promise<string> {
	if (action === "list")
		return threadsText(await actions.list(given({ status, limit, offset })));
	if (action === "start") {
		if (!message?.trim())
			throw new Error("Give a message: what to work on in the new thread");
		return sentText("Started", await actions.start(message, toolCallId));
	}
	if (!id) throw new Error("Say which thread with its id: list shows them");
	if (action === "read")
		return threadMessagesText(await actions.read(id, given({ limit })));
	if (action === "stop") return stoppedText(await actions.stop(id));
	if (!message?.trim()) throw new Error("Give a message to send");
	return sentText("Sent to", await actions.send(id, message, toolCallId));
}
