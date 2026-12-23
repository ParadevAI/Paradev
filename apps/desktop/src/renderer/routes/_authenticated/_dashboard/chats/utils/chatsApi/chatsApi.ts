import { fileTypeFor } from "@superset/chats-core";
import {
	ApiError,
	type ApiThread,
	type ApiThreadMessages,
	type ApiThreadPage,
	type ApiTurnDetails,
	cachedFileLinks,
	type StartedThread,
	type SyncApi,
	type TaskForm,
	type ThreadsApi,
} from "@superset/chats-sync";
import type { AppRouter } from "@superset/trpc";
import { type createTRPCProxyClient, TRPCClientError } from "@trpc/client";
import type { SessionLogTicket } from "../sessionLogFollower";

type ApiClient = ReturnType<typeof createTRPCProxyClient<AppRouter>>;

/** The part of the sync layer's API the chat store calls today. */
export type ChatsApi = Pick<
	SyncApi,
	| "bootstrap"
	| "realtimeToken"
	| "sendMessage"
	| "olderMessages"
	| "deleteMessage"
	| "editMessage"
	| "markRead"
	| "reportTyping"
	| "createGroup"
	| "createPersonalDev"
	| "createAgent"
	| "updateDev"
	| "deleteDev"
	| "renameGroup"
	| "deleteGroup"
	| "addGroupDev"
	| "removeGroupDev"
	| "beginFileUpload"
	| "putFilePart"
	| "finishFileUpload"
	| "fileLink"
	| "answerQuestion"
	| "registry"
	| "registryListing"
	| "installListing"
	| "messageDetails"
	| "createTask"
	| "importTask"
	| "updateTask"
	| "deleteTask"
	| "startTask"
	| "commentOnTask"
	| "taskActivity"
> &
	ThreadsApi & {
		/** The Dev owner's debug view: each call is refused unless the organization has it on and the person owns the Dev. */
		debug: {
			enabled: () => Promise<boolean>;
			/** Where the Dev's box streams a box turn's work in the chat. */
			watchToken: SyncApi["watchToken"];
			/** A debug ticket for the Dev's session log in the chat, where its function turns write; null when it has none. */
			sessionLog: (
				devId: string,
				groupId: string,
				threadId?: string,
			) => Promise<SessionLogTicket | null>;
			turnTrace: (turnId: string) => Promise<ApiTurnDetails["trace"]>;
		};
	};

type Call<Input, Output> = (input: Input) => Promise<Output>;

interface ThreadsClient {
	list: {
		query: Call<
			{
				groupId: string;
				before?: { at: string; id: string };
				limit: number;
			},
			ApiThreadPage
		>;
	};
	get: { query: Call<{ threadId: string }, ApiThread> };
	messages: {
		query: Call<
			{ threadId: string; beforeId?: string; limit: number },
			ApiThreadMessages
		>;
	};
	start: {
		mutate: Call<
			{ groupId: string; text: string; clientId: string },
			StartedThread
		>;
	};
	markRead: { mutate: Call<{ threadId: string; messageId: string }, unknown> };
}

/**
 * The sync layer retries a failed request only when it never reached the API,
 * and tells the two apart by `ApiError`. A tRPC error with a status came from
 * the API; one without is the network.
 */
export function toApiError(error: unknown): unknown {
	if (!(error instanceof TRPCClientError)) return error;
	const data = error.data as { httpStatus?: number; code?: string } | null;
	if (typeof data?.httpStatus !== "number") return error.cause ?? error;
	return new ApiError(
		data.httpStatus,
		(data.code ?? "error").toLowerCase(),
		error.message,
	);
}

/** A new task as the API takes it. A repeat is refused there until series exist, so one is sent on to be refused. */
const taskInput = (
	task: Pick<
		TaskForm,
		"title" | "assignee" | "due" | "scheduledAt" | "remind" | "repeat"
	> & { description?: string },
) => ({
	title: task.title,
	description: task.description,
	assignee: task.assignee,
	due: task.due,
	scheduledAt: task.scheduledAt,
	remind: task.remind,
	repeat: task.repeat as null,
});

const call = <T>(request: Promise<T>): Promise<T> =>
	request.catch((error: unknown) => {
		throw toApiError(error);
	});

export function createChatsApi(
	client: ApiClient,
	organizationId: string,
): ChatsApi {
	const { chats } = client;
	const { threads } = chats as unknown as { threads: ThreadsClient };
	/** Where each open upload's bytes go: storage takes them straight from this device, in one part. */
	const uploads = new Map<
		string,
		{ url: string; headers: Record<string, string> }
	>();
	const conversation = (place: {
		threadId?: string;
	}): ReturnType<ThreadsApi["inThread"]> => ({
		sendMessage: (groupId, body) =>
			call(
				chats.sendMessage.mutate({
					groupId,
					...place,
					text: body.text,
					clientId: body.clientId,
					replyToId: body.replyToId,
					task: body.task && taskInput(body.task),
				}),
			),
		finishFileUpload: async (groupId, body) => {
			const sent = await call(
				chats.sendFile.mutate({
					groupId,
					...place,
					fileId: body.uploadId,
					text: body.message,
					clientId: body.clientId,
				}),
			);
			uploads.delete(body.uploadId);
			return sent;
		},
		reportTyping: async (groupId, typing) => {
			await call(chats.reportTyping.mutate({ groupId, typing, ...place }));
		},
	});
	return {
		...conversation({}),
		inThread: (threadId) => conversation({ threadId }),
		threads: (groupId, page) => call(threads.list.query({ groupId, ...page })),
		thread: (threadId) => call(threads.get.query({ threadId })),
		threadMessages: (threadId, page) =>
			call(threads.messages.query({ threadId, ...page })),
		startThread: (groupId, body) =>
			call(threads.start.mutate({ groupId, ...body })),
		markThreadRead: (threadId, messageId) =>
			call(threads.markRead.mutate({ threadId, messageId })),
		beginFileUpload: async (_groupId, body) => {
			const { fileId, upload } = await call(
				client.attachment.createUpload.mutate({
					name: body.name,
					contentType:
						fileTypeFor(body.name)?.mime ?? "application/octet-stream",
					sizeBytes: body.size,
				}),
			);
			uploads.set(fileId, upload);
			return { uploadId: fileId, partBytes: body.size, parts: 1 };
		},
		putFilePart: async (_groupId, uploadId, _index, bytes) => {
			const upload = uploads.get(uploadId);
			if (!upload) throw new Error("Upload not found");
			const response = await fetch(upload.url, {
				method: "PUT",
				headers: upload.headers,
				body: new Blob([bytes as BlobPart]),
			});
			if (!response.ok) throw new Error(`Upload failed (${response.status})`);
		},
		fileLink: cachedFileLinks((fileId) =>
			call(chats.fileLink.mutate({ fileId })),
		),
		answerQuestion: (questionId, body) =>
			call(chats.answerQuestion.mutate({ questionId, ...body })) as ReturnType<
				ChatsApi["answerQuestion"]
			>,
		registry: () => call(chats.registry.query()),
		registryListing: (slug) => call(chats.registryListing.query({ slug })),
		installListing: (slug, target, _timezone, name, paradevAccess, plugins) =>
			call(
				chats.installListing.mutate({
					organizationId,
					slug,
					target,
					name,
					paradevAccess,
					plugins,
				}),
			) as ReturnType<ChatsApi["installListing"]>,
		debug: {
			enabled: () => call(chats.debug.enabled.query()),
			watchToken: (devId, groupId) =>
				call(chats.debug.watchToken.mutate({ devId, groupId })),
			sessionLog: (devId, groupId, threadId) =>
				call(chats.debug.sessionLog.mutate({ devId, groupId, threadId })),
			turnTrace: (turnId) =>
				call(chats.debug.turnTrace.query({ turnId })) as Promise<
					ApiTurnDetails["trace"]
				>,
		},
		messageDetails: (messageId) =>
			call(chats.messageDetails.query({ messageId })) as ReturnType<
				ChatsApi["messageDetails"]
			>,
		bootstrap: () => call(chats.bootstrap.query({ organizationId })),
		realtimeToken: () => call(chats.realtimeTicket.query({ organizationId })),
		createTask: (groupId, { clientId, ...form }) =>
			call(
				chats.createTask.mutate({
					groupId,
					clientId,
					task: taskInput(form),
				}),
			),
		importTask: (groupId, body) =>
			call(chats.importTask.mutate({ groupId, ...body })),
		updateTask: (taskId, patch) =>
			call(
				chats.updateTask.mutate({
					taskId,
					patch: {
						title: patch.title,
						description: patch.description,
						status: patch.status,
						assignee: patch.assignee,
						due: patch.due,
						scheduledAt: patch.scheduledAt,
						remind: patch.remind,
						repeat: patch.repeat === null ? null : undefined,
					},
				}),
			),
		deleteTask: async (taskId) => {
			await call(chats.deleteTask.mutate({ taskId }));
		},
		startTask: (taskId) => call(chats.startTask.mutate({ taskId })),
		commentOnTask: (taskId, text) =>
			call(chats.commentOnTask.mutate({ taskId, text })),
		taskActivity: (taskId) => call(chats.taskActivity.query({ taskId })),
		olderMessages: (groupId, beforeId, limit) =>
			call(chats.olderMessages.query({ groupId, beforeId, limit })),
		deleteMessage: async (messageId) => {
			await call(chats.deleteMessage.mutate({ messageId }));
		},
		editMessage: (messageId, text) =>
			call(chats.editMessage.mutate({ messageId, text })),
		markRead: (groupId, messageId) =>
			call(chats.markRead.mutate({ groupId, messageId })),
		createGroup: (body) =>
			call(
				chats.createGroup.mutate({
					organizationId,
					title: body.title,
					devName: body.devName || undefined,
					devColor: body.devColor || undefined,
				}),
			),
		createPersonalDev: (body) =>
			call(
				chats.createPersonalDev.mutate({
					organizationId,
					name: body.name,
					color: body.color,
				}),
			),
		createAgent: (body) =>
			call(
				chats.createDev.mutate({
					organizationId,
					name: body.name,
					color: body.color,
					description: body.description,
				}),
			),
		updateDev: (devId, patch) =>
			call(
				chats.updateDev.mutate({
					devId,
					name: patch.name,
					color: patch.color,
					description: patch.description,
					paradevAccess: patch.paradevAccess,
					plugins: patch.plugins,
				}),
			),
		deleteDev: async (devId) => {
			await call(chats.deleteDev.mutate({ devId }));
		},
		renameGroup: (groupId, title) =>
			call(chats.renameGroup.mutate({ groupId, title })),
		deleteGroup: async (groupId) => {
			await call(chats.deleteGroup.mutate({ groupId }));
		},
		addGroupDev: (groupId, devId) =>
			call(chats.addDevToGroup.mutate({ groupId, devId })),
		removeGroupDev: async (groupId, devId) => {
			await call(chats.removeDevFromGroup.mutate({ groupId, devId }));
		},
	};
}
