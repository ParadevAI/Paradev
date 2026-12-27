import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { NodeWebSocket } from "@hono/node-ws";
import { trpcServer } from "@hono/trpc-server";
import type { DeltaChannel, DurableEnvelope } from "@superset/chat/protocol";
import { isDurableEnvelope, parseCursor } from "@superset/chat/protocol";
import type {
	ChatRuntime,
	ChatSessionChange,
	HarnessFactory,
	HarnessRegistry,
	LiveSessionObserver,
	ResolveAttachment,
	WsSinkSocket,
} from "@superset/chat-runtime";
import {
	CHAT_DB_FILENAME,
	CodexAdapter,
	createChatRouter,
	createChatRuntime,
	createClaudeAdapter,
	createWsSink,
	DEFAULT_MIGRATIONS_FOLDER,
} from "@superset/chat-runtime";
import { HOST_CHAT_RESUME_MARKER_FILE } from "@superset/shared/host-version";
import type { Hono, MiddlewareHandler } from "hono";
import { trackChatAgentLaunched } from "../agent-launch-analytics";
import type { HostDb } from "../db";
import { reportAttachmentResolveFailure } from "../sentry";
import { storedChatConfig } from "../trpc/router/agents/agents";
import { importCloudAttachments } from "../trpc/router/attachments/attachments";
import type { ApiClient } from "../types";
import { cliFloor } from "./acpCatalogue";
import { acpHarnessEntries } from "./acpHarnesses";
import { chatAgentCommand, resolveAgentCli } from "./agentCli";
import { buildChatAgentEnv } from "./agentEnv";
import type { ChatAgentBridge } from "./chatAgentBridge";
import { type ClosedMidTurnChat, createClosedMidTurn } from "./closedMidTurn";
import { createGitCheckpoints } from "./gitCheckpoints";
import { createAttachmentResolver } from "./resolveAttachment";
import { createResolveCwd } from "./resolveCwd";
import {
	type ClosedChat,
	closedChatsOf,
	recordUnfinishedChats,
	restoreClosedChats,
	resumeUnfinishedChats,
	writeClosedChats,
} from "./resumeAfterUpdate";

const RECORD_DEBOUNCE_MS = 300;

const CLOSED_CHATS_FILE = "chat-closed-mid-turn.json";

export const CHAT_V3_TRPC_PATH = "/chat-v3/trpc";
export const CHAT_V3_STREAM_PATH = "/chat-v3/sessions/:sessionId/stream";

/**
 * `src/db/drizzle/` is a runtime file dependency no bundle inlines: the desktop
 * points here at its copy, and the host-service build emits it next to
 * host-service.js.
 */
function migrationsFolder(): string {
	const fromEnv = process.env.SUPERSET_CHAT_V3_MIGRATIONS?.trim();
	if (fromEnv) return fromEnv;
	const sideBySide = join(
		dirname(fileURLToPath(import.meta.url)),
		"chat-migrations",
	);
	return existsSync(sideBySide) ? sideBySide : DEFAULT_MIGRATIONS_FOLDER;
}

function harnessRegistry(
	db: HostDb,
	agents: ChatAgentBridge | undefined,
	resolveAttachment: ResolveAttachment,
): HarnessRegistry {
	const entries: [string, HarnessFactory][] = [
		[
			"claude-code",
			(options) =>
				createClaudeAdapter({
					resolveAttachment,
					launch: async () => {
						const cli = await resolveAgentCli({
							binary: "claude",
							...cliFloor("claude-acp"),
							env: () =>
								buildChatAgentEnv({
									db,
									cwd: options.cwd,
									workspaceId: options.scopeId,
									terminalId: options.terminalId,
									agentConfigId: options.agentConfigId,
									presetId: "claude",
								}),
						});
						const command = chatAgentCommand(options.harness, cli.command);
						await agents?.launching(
							options.sessionId,
							"claude",
							cli.env,
							command,
							options.relaunchAccountKey,
						);
						return { pathToClaudeCodeExecutable: command, env: cli.env };
					},
				}),
		],
		[
			"codex",
			(options) =>
				new CodexAdapter({
					resolveAttachment,
					launch: async () => {
						const cli = await resolveAgentCli({
							binary: "codex",
							...cliFloor("codex-acp"),
							env: () =>
								buildChatAgentEnv({
									db,
									cwd: options.cwd,
									workspaceId: options.scopeId,
									terminalId: options.terminalId,
									agentConfigId: options.agentConfigId,
									presetId: "codex",
								}),
						});
						await agents?.launching(
							options.sessionId,
							"codex",
							cli.env,
							cli.command,
							options.relaunchAccountKey,
						);
						return { command: cli.command, env: cli.env };
					},
				}),
		],
		...acpHarnessEntries(db, resolveAttachment, agents),
	];
	return new Map(entries);
}

export type ChatV3Mount = {
	runtime(): ChatRuntime;
	/** The runtime, without creating chat.db on a host that has never had a chat. */
	existingRuntime(): ChatRuntime | null;
	closeScope(scopeId: string): Promise<void>;
	recordUnfinished(): void;
	resumeAfterUpdate(): void;
	closedMidTurn(): ClosedMidTurnChat[];
	resumeClosedMidTurn(): Promise<number>;
	keepClosedMidTurnPaused(): void;
	dispose(): Promise<void>;
};

export function recoverableFailedResume(
	sessions:
		| { get(sessionId: string): { closedAt: number | null } | null | undefined }
		| undefined,
	failedResume: ClosedChat,
	newSessionId: string,
): ClosedChat {
	// `resumeSession` retires the original session row on creation; point
	// recovery at the new unclosed row so `closedMidTurn` can restart it.
	const origClosed = Boolean(sessions?.get(failedResume.sessionId)?.closedAt);
	const replacementRow = sessions?.get(newSessionId);
	return origClosed && replacementRow && !replacementRow.closedAt
		? { ...failedResume, sessionId: newSessionId }
		: failedResume;
}

export function createChatV3Observer(options: {
	db: HostDb;
	api: ApiClient;
	agents?: ChatAgentBridge;
	pendingResumes: Map<string, ClosedChat>;
	currentResuming: () => ClosedChat | null;
	onPendingFailed: (chat: ClosedChat, newSessionId: string) => void;
	recordClosed: () => void;
	recordSoon: () => void;
}): LiveSessionObserver {
	const movePendingToClosed = (sessionId: string): boolean => {
		const failedResume = options.pendingResumes.get(sessionId);
		if (!failedResume) return false;
		options.pendingResumes.delete(sessionId);
		options.onPendingFailed(failedResume, sessionId);
		options.recordClosed();
		return true;
	};

	return {
		started: (session) => {
			const resuming = options.currentResuming();
			if (resuming) {
				options.pendingResumes.set(session.sessionId, resuming);
			}
			options.agents?.started(session);
			trackChatAgentLaunched(options.api, options.db, session);
		},
		published: (envelope, session) => {
			options.agents?.published(envelope, session);
			if (!isDurableEnvelope(envelope)) return;
			const { event } = envelope;
			if (event.type === "session" && event.session.status) {
				if (event.session.status === "dead") {
					if (movePendingToClosed(envelope.sessionId)) return;
				} else if (event.session.status !== "starting") {
					if (options.pendingResumes.delete(envelope.sessionId)) {
						options.recordClosed();
						return;
					}
				}
			}
			if (event.type !== "item" || event.item.kind === "user_message") {
				options.recordSoon();
			}
		},
		stopped: (sessionId) => {
			movePendingToClosed(sessionId);
			options.agents?.stopped(sessionId);
			options.recordSoon();
		},
	};
}

/**
 * Lazily built: opening chat.db and running its migrations is work no host
 * should pay for until something actually asks for a chat session.
 */
export function createChatV3Mount(options: {
	db: HostDb;
	api: ApiClient;
	dbPath: string;
	agents?: ChatAgentBridge;
	onSessionChanged?: (change: ChatSessionChange) => void;
	onAppend?: (envelope: DurableEnvelope) => void;
}): ChatV3Mount {
	let built: ChatRuntime | null = null;
	const markerPath = join(
		dirname(options.dbPath),
		HOST_CHAT_RESUME_MARKER_FILE,
	);
	const closedChatsPath = join(dirname(options.dbPath), CLOSED_CHATS_FILE);

	let recordTimer: ReturnType<typeof setTimeout> | null = null;
	/**
	 * Chats resumed after an update whose agent has not yet started. If the
	 * agent dies before starting (or the host stops first), the original chat
	 * moves to `closedChats` so the next launch offers it instead of losing it.
	 */
	const pendingResumes = new Map<string, ClosedChat>();
	let resumingChat: ClosedChat | null = null;
	/**
	 * The chats the next launch offers to resume: the ones still waiting from
	 * the last launch, and every live one with work left. Kept current as turns
	 * start and end, so a crash or a reboot leaves it behind too.
	 */
	const recordClosed = () => {
		if (recordTimer) clearTimeout(recordTimer);
		recordTimer = null;
		const chats = new Map<string, ClosedChat>();
		for (const chat of closedChats.pending()) chats.set(chat.sessionId, chat);
		for (const chat of pendingResumes.values()) chats.set(chat.sessionId, chat);
		for (const chat of built ? closedChatsOf(built) : [])
			chats.set(chat.sessionId, chat);
		try {
			writeClosedChats(closedChatsPath, [...chats.values()]);
		} catch (error) {
			console.warn("[chat-v3] could not record the chats to resume", error);
		}
		return chats.size;
	};
	const recordSoon = () => {
		if (recordTimer) return;
		recordTimer = setTimeout(recordClosed, RECORD_DEBOUNCE_MS);
		recordTimer.unref?.();
	};
	const observer = createChatV3Observer({
		db: options.db,
		api: options.api,
		agents: options.agents,
		pendingResumes,
		currentResuming: () => resumingChat,
		onPendingFailed: (failedResume, newSessionId) => {
			const recoverable = recoverableFailedResume(
				built?.sessions,
				failedResume,
				newSessionId,
			);
			closedChats.add(recoverable);
			options.agents?.closedMidTurn(recoverable);
		},
		recordClosed,
		recordSoon,
	});

	const runtime = (): ChatRuntime => {
		if (built) return built;
		built = createChatRuntime({
			dataDir: dirname(options.dbPath),
			migrationsFolder: migrationsFolder(),
			harnesses: harnessRegistry(
				options.db,
				options.agents,
				createAttachmentResolver({
					importCloud: (fileIds) => importCloudAttachments(options, fileIds),
					report: reportAttachmentResolveFailure,
				}),
			),
			observer,
			checkpoints: createGitCheckpoints(),
			onSessionChanged: options.onSessionChanged,
			onAppend: options.onAppend,
		});
		return built;
	};

	const closedChats = createClosedMidTurn({
		runtime,
		resolveCwd: createResolveCwd(options.db),
		onChange: recordSoon,
	});

	return {
		runtime,
		existingRuntime: () =>
			built ??
			(existsSync(join(dirname(options.dbPath), CHAT_DB_FILENAME))
				? runtime()
				: null),
		closeScope: async (scopeId) => {
			await built?.commands.closeScope(scopeId);
		},
		resumeAfterUpdate: () => {
			// Restore previously saved closed chats before resuming update markers so
			// synchronous startup failures cannot overwrite unread disk entries.
			const saved = restoreClosedChats(closedChatsPath);
			const seenOfferIds = new Set(
				closedChats.pending().map((chat) => chat.sessionId),
			);
			for (const chat of saved) {
				if (seenOfferIds.has(chat.sessionId)) continue;
				seenOfferIds.add(chat.sessionId);
				closedChats.add(chat);
				options.agents?.closedMidTurn(chat);
			}
			const update = resumeUnfinishedChats({
				markerPath,
				runtime,
				resolveCwd: createResolveCwd(options.db),
				keepsAccount: (sessionId) => {
					const row = runtime().sessions.get(sessionId);
					return !row?.agentConfigId || storedChatConfig(options.db, row).keeps;
				},
				aroundResume: (chat, resume) => {
					resumingChat = chat;
					try {
						return resume();
					} finally {
						resumingChat = null;
					}
				},
			});
			if (update.resumed > 0) {
				console.log(
					`[chat-v3] resumed ${update.resumed} chat(s) after the update`,
				);
			}
			for (const chat of closedChats.pending()) {
				seenOfferIds.add(chat.sessionId);
			}
			for (const chat of update.offer) {
				if (seenOfferIds.has(chat.sessionId)) continue;
				seenOfferIds.add(chat.sessionId);
				closedChats.add(chat);
				options.agents?.closedMidTurn(chat);
			}
			const waitingCount = saved.length + update.offer.length;
			if (waitingCount > 0) {
				console.log(
					`[chat-v3] ${waitingCount} chat(s) the last shutdown cut off wait for the launch prompt`,
				);
			}
			recordClosed();
		},
		closedMidTurn: () => closedChats.list(),
		resumeClosedMidTurn: () => closedChats.resume(),
		keepClosedMidTurnPaused: () => closedChats.keepPaused(),
		recordUnfinished: () => {
			if (!built || !recordUnfinishedChats(built, markerPath)) {
				const recorded = recordClosed();
				console.log(
					`[chat-v3] shutdown: ${recorded} chat(s) to offer on the next launch`,
				);
				return;
			}
			if (recordTimer) clearTimeout(recordTimer);
			recordTimer = null;
			writeClosedChats(closedChatsPath, [
				...closedChats.pending(),
				...pendingResumes.values(),
			]);
			console.log(
				`[chat-v3] update restart: ${built.live.unfinished().length} chat(s) to resume`,
			);
			built.live.disposeAll().catch((error: unknown) => {
				console.warn("[chat-v3] could not stop chats for the update", error);
			});
		},
		dispose: async () => {
			if (recordTimer) clearTimeout(recordTimer);
			recordTimer = null;
			const current = built;
			built = null;
			await current?.dispose();
		},
	};
}

export function registerChatV3Routes(options: {
	app: Hono;
	db: HostDb;
	mount: ChatV3Mount;
	upgradeWebSocket: NodeWebSocket["upgradeWebSocket"];
	trpcPath?: string;
	streamPath?: string;
}): void {
	const resolveCwd = createResolveCwd(options.db);

	const endpoint = options.trpcPath ?? CHAT_V3_TRPC_PATH;
	// Built on first request, not at registration: touching `runtime()` here
	// would open chat.db on every gated host at startup.
	let handler: MiddlewareHandler | null = null;
	options.app.use(`${endpoint}/*`, (c, next) => {
		handler ??= trpcServer({
			endpoint,
			router: createChatRouter(options.mount.runtime(), { resolveCwd }),
		});
		return handler(c, next);
	});

	options.app.get(
		options.streamPath ?? CHAT_V3_STREAM_PATH,
		options.upgradeWebSocket((c) => {
			const sessionId = c.req.param("sessionId") ?? "";
			const sinceRaw = c.req.query("since");
			const deltasRaw = c.req.query("deltas");
			const nestedSubagents = c.req.query("nestedSubagents") === "1";
			let unsubscribe: (() => void) | null = null;

			return {
				onOpen: (_event, ws) => {
					const socket = ws as unknown as WsSinkSocket;
					let since: ReturnType<typeof parseCursor> | undefined;
					if (sinceRaw !== undefined) {
						try {
							since = parseCursor(sinceRaw);
						} catch {
							socket.close();
							return;
						}
					}

					const deltas = (deltasRaw ?? "")
						.split(",")
						.map((channel) => channel.trim())
						.filter(
							(channel): channel is DeltaChannel =>
								channel === "text" ||
								channel === "tool_input" ||
								channel === "terminal" ||
								channel === "background",
						);

					const subscription = options.mount
						.runtime()
						.subscribe(
							sessionId,
							{ since, deltas, nestedSubagents },
							createWsSink(socket),
						);
					unsubscribe = () => subscription.unsubscribe();
				},

				onMessage: () => {
					// Server-to-client stream; commands ride the tRPC router.
				},

				onClose: () => {
					unsubscribe?.();
					unsubscribe = null;
				},

				onError: () => {
					unsubscribe?.();
					unsubscribe = null;
				},
			};
		}),
	);
}
