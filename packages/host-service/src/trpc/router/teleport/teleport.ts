import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { sessionSelections } from "@superset/chat/core";
import type { DurableEvent } from "@superset/chat/protocol";
import type { ChatRuntime } from "@superset/chat-runtime";
import { MACHINE_SIZES } from "@superset/shared/billing";
import { parseGitHubRemote } from "@superset/shared/github-remote";
import { getHostId } from "@superset/shared/host-info";
import type { ChatSnapshot } from "@superset/shared/move-book";
import { resolveCommand } from "@superset/shared/resolve-command";
import { TRPCError } from "@trpc/server";
import { eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { projects, workspaces } from "../../../db/schema";
import { createGitEnvResolver } from "../../../runtime/git";
import {
	downloadBundle,
	uploadBundle,
	withStage,
} from "../../../teleport/bundle";
import {
	beginWorkspaceMove,
	createRelayHostClient,
	type DestinationHost,
} from "../../../teleport/moveWorkspace";
import {
	type BundleManifest,
	type ChatContinuation,
	isPlainSessionId,
	MAX_CONTINUATION_NOTE_LENGTH,
	teleportProviderFor,
} from "../../../teleport/providers";
import type { HostServiceContext } from "../../../types";
import { getHostWorkerPool } from "../../../workers/host-worker-pool";
import {
	gitPushSnapshotTask,
	gitSnapshotRemoteTask,
} from "../../../workers/tasks/git";
import {
	harnessPlaceSessionTask,
	harnessSessionFileTask,
} from "../../../workers/tasks/harness";
import {
	createCallerFactory,
	machineOnlyProcedure,
	protectedProcedure,
	router,
} from "../../index";
import { rethrowEnvironmentalGitError } from "../git/utils/classify-git-error";
import { resolveWorktreePath } from "../git/utils/resolve-worktree";
import { requireChatRuntime } from "../sessions/session-service";
import { resolveDefaultAccountTerminalEnv } from "../usage/default-account";
import {
	requireLocalProject,
	requireProjectRepoPath,
} from "../workspace-creation/shared/local-project";
import { resolveGithubRepo } from "../workspace-creation/shared/project-helpers";
import { assertChatImportTarget } from "./chat-import-target";
import { TerminalLeases } from "./terminal-leases";
import {
	importTerminalSession,
	listMovableTerminals,
	type MovedTerminal,
	packStoppedTerminal,
	resumeStoppedTerminals,
	type SkippedTerminal,
	type StopState,
	stopTerminalsForMove,
} from "./terminal-sessions";

const terminalLeases = new TerminalLeases();
const execFileAsync = promisify(execFile);
const BUSY_STATUSES = new Set(["starting", "running", "awaiting_input"]);
const STOP_TIMEOUT_MS = 20_000;
const STOP_POLL_MS = 200;
/** As many chats as `workspaceMove.attach` takes in one workspace move. */
const MAX_MOVED_CHATS = 50;

type MovableChat = {
	sessionId: string;
	harness: string;
	harnessSessionId: string;
	title: string | null;
	provider: NonNullable<ReturnType<typeof teleportProviderFor>>;
};

type PreparedChat = {
	snapshot: ChatSnapshot;
	chatSessionId: string;
	harnessSessionId: string;
	title: string | null;
};

type SkippedChat = {
	chatSessionId: string;
	title: string | null;
	reason:
		| "unsupported_agent"
		| "not_started"
		| "moved_away"
		| "failed"
		| "too_many";
};

function errorCode(error: unknown): string | undefined {
	if (typeof error !== "object" || error === null || !("data" in error)) {
		return undefined;
	}
	return (error as { data?: { code?: string } }).data?.code;
}

function requireChat(
	chat: ChatRuntime,
	workspaceId: string,
	sessionId: string,
) {
	const { session } = chat.commands.getSession({ sessionId });
	if (!session || session.scopeId !== workspaceId) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: "This chat is not in this workspace",
		});
	}
	return session;
}

/** This computer as the destination of a chat move. It needs no relay to reach itself. */
function thisHost(ctx: HostServiceContext): DestinationHost {
	const teleport = createTeleportCaller(ctx);
	return {
		workspace: {
			get: {
				query: async ({ id }: { id: string }) => {
					const workspace = ctx.db.query.workspaces
						.findFirst({ where: eq(workspaces.id, id) })
						.sync();
					if (!workspace) {
						throw new TRPCError({
							code: "NOT_FOUND",
							message: "Workspace not found",
						});
					}
					return workspace;
				},
			},
		},
		teleport: {
			importChat: { mutate: teleport.importChat },
			continueChat: { mutate: teleport.continueChat },
		},
	} as unknown as DestinationHost;
}

function cannotPrepare(message: string) {
	return new TRPCError({ code: "PRECONDITION_FAILED", message });
}

function busyError() {
	return new TRPCError({
		code: "PRECONDITION_FAILED",
		message: "Wait for the agent to finish, or stop it, before moving",
	});
}

/** The remote a workspace's work is pushed to when it moves, and its GitHub repository. */
async function resolveSnapshotTarget(
	ctx: Parameters<typeof resolveWorktreePath>[0],
	workspaceId: string,
) {
	const worktreePath = resolveWorktreePath(ctx, workspaceId);
	const gitEnv = await createGitEnvResolver(ctx.credentials)(worktreePath);
	const target = await getHostWorkerPool()
		.run(gitSnapshotRemoteTask, { worktreePath, gitEnv })
		.catch((error: unknown) => {
			rethrowEnvironmentalGitError(error);
			throw error;
		});
	// A previously built host worker can still return only push URLs in development.
	const repositories =
		target?.repositories ?? target?.pushUrls.map(parseGitHubRemote) ?? [];
	if (target && target.pushUrls.length !== 1)
		throw cannotPrepare("Moving a workspace needs exactly one push URL");
	const repository = repositories[0];
	if (!target || !repository || repositories.some((repo) => !repo)) {
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: "Moving a workspace needs a GitHub repository",
		});
	}
	return {
		worktreePath,
		gitEnv: target.sshCommand
			? { ...gitEnv, GIT_SSH_COMMAND: target.sshCommand }
			: gitEnv,
		target,
		repository,
	};
}

/** The bundle's manifest with the chat's mode and model, which its history does not carry. */
function withSelections(
	manifest: BundleManifest,
	chat: ChatRuntime,
	sessionId: string,
): BundleManifest {
	const outline = chat.commands.getOutline({ sessionId });
	const { modeId, modelId } = outline.ok
		? sessionSelections(outline.outline.session)
		: {};
	if (!modeId && !modelId) return manifest;
	return {
		...manifest,
		selections: {
			...(modeId ? { modeId } : {}),
			...(modelId ? { modelId } : {}),
		},
	};
}

/** Cancels the running turn and waits until the chat is idle. Answers whether a turn was running. */
async function stopRunningTurn(
	chat: ChatRuntime,
	sessionId: string,
): Promise<boolean> {
	const outline = chat.commands.getOutline({ sessionId });
	const running = outline.ok
		? outline.outline.turns.find((turn) => turn.status === "running")
		: undefined;
	if (running) {
		chat.commands.cancelTurn({
			commandId: randomUUID(),
			sessionId,
			turnId: running.id,
			// A queued message would start the next turn as soon as this one stops.
			pauseQueue: true,
		});
	}
	const deadline = Date.now() + STOP_TIMEOUT_MS;
	while (Date.now() < deadline) {
		const status = chat.commands.getSession({ sessionId }).session?.status;
		if (!status || !BUSY_STATUSES.has(status)) return running !== undefined;
		await new Promise((resolve) => setTimeout(resolve, STOP_POLL_MS));
	}
	throw new TRPCError({
		code: "TIMEOUT",
		message: "The agent did not stop in time; try again",
	});
}

const NEW_WORK_CANCELS = "A chat got a new message, so the move was cancelled";
const SUBAGENTS_AT_WORK =
	"An agent still has subagents at work. Let them finish or stop them, then move again";

function hasSubagentsAtWork(chat: ChatRuntime, sessionId: string): boolean {
	return (
		chat.live
			.get(sessionId)
			?.state.backgroundTasks?.some((task) => task.kind === "subagent") ?? false
	);
}

/** A restart of the agent replaces the live session and starts its count at zero. */
type PromptsAtStart = ReadonlyMap<
	string,
	{ live: ReturnType<ChatRuntime["live"]["get"]>; prompts: number }
>;

/** New instructions win over a move: a chat got a message since `promptsAtStart`, or has one waiting to start. */
function assertNoNewMessage(
	chat: ChatRuntime,
	promptsAtStart: PromptsAtStart,
): void {
	for (const [sessionId, start] of promptsAtStart) {
		const live = chat.live.get(sessionId);
		if (!live) continue;
		const messageWaits = live.queuedCount > 0 && !live.state.queuePaused;
		const prompts = live === start.live ? start.prompts : 0;
		if (live.promptsSent > prompts || messageWaits) {
			throw new TRPCError({
				code: "PRECONDITION_FAILED",
				message: NEW_WORK_CANCELS,
			});
		}
	}
}

/**
 * Gives the turns that are running, and subagents, `graceMs` to end. Throws,
 * before anything is stopped, when a chat gets a message or the move ends.
 */
async function waitForTurnsToEnd(
	chat: ChatRuntime,
	promptsAtStart: PromptsAtStart,
	graceMs: number,
	signal: AbortSignal | undefined,
): Promise<void> {
	const deadline = Date.now() + graceMs;
	for (;;) {
		signal?.throwIfAborted();
		assertNoNewMessage(chat, promptsAtStart);
		const waiting = [...promptsAtStart.keys()].some(
			(sessionId) =>
				BUSY_STATUSES.has(chat.live.get(sessionId)?.state.status ?? "idle") ||
				hasSubagentsAtWork(chat, sessionId),
		);
		const remaining = deadline - Date.now();
		if (!waiting || remaining <= 0) return;
		await new Promise((resolve) =>
			setTimeout(resolve, Math.min(STOP_POLL_MS, remaining)),
		);
	}
}

export const teleportRouter = router({
	/**
	 * Gets a workspace ready to continue on another host: the worktree,
	 * uncommitted work included, goes to one new branch, and each chat's
	 * history and its agent's session files to the cloud. With `moveTerminals`,
	 * each terminal agent that can move is stopped and its session files
	 * uploaded too; a caller that does not ask never has a terminal stopped,
	 * since it could not hand it off. The caller starts the other side from
	 * all of them. A chat that cannot move is returned in `skipped` and stays
	 * here; a terminal, in `skippedTerminals`.
	 */
	prepareWorkspace: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string(),
				stopIfBusy: z.boolean().optional(),
				moveTerminals: z.boolean().optional(),
				/** An agent that is in a turn when this starts goes on with its work: at the destination, or here when its chat stays. */
				resumeStopped: z.boolean().optional(),
				/**
				 * With `stopIfBusy`: how long running turns and subagents get to end
				 * before the turns are stopped. New work in a chat in that time
				 * cancels the move, and so do subagents that outlast it.
				 */
				turnGraceMs: z.number().int().min(0).max(600_000).optional(),
				/** What is left to do, from the agent that asked for the move. */
				continuationNote: z
					.string()
					.max(MAX_CONTINUATION_NOTE_LENGTH)
					.optional(),
				/**
				 * Only these chats move, into a workspace that exists: no work is
				 * pushed, so `branch` and `repositoryFullName` are empty, and the
				 * other chats and the terminals are left alone.
				 */
				chatSessionIds: z
					.array(z.string().uuid())
					.min(1)
					.max(MAX_MOVED_CHATS)
					.optional(),
				leaseTerminals: z.boolean().optional(),
				expectedRepository: z.string().optional(),
			}),
		)
		.mutation(async ({ ctx, input, signal }) => {
			const chat = requireChatRuntime(ctx);
			const chatSync = ctx.runtime.chatSync;
			if (!chatSync) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "Chat sync is not available on this host",
				});
			}
			const only = input.chatSessionIds;
			const sessions = chat.sessions
				.listByScope(input.workspaceId)
				.filter((session) => !session.closedAt)
				.filter((session) => !only || only.includes(session.sessionId));
			if (only && sessions.length < new Set(only).size) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "This chat is not open in this workspace",
				});
			}
			const skipped: SkippedChat[] = [];
			const movable: MovableChat[] = [];
			for (const session of sessions) {
				const provider = teleportProviderFor(session.harness);
				if (!provider || !session.harnessSessionId) {
					skipped.push({
						chatSessionId: session.sessionId,
						title: session.title,
						reason: provider ? "not_started" : "unsupported_agent",
					});
					continue;
				}
				if (movable.length >= MAX_MOVED_CHATS) {
					skipped.push({
						chatSessionId: session.sessionId,
						title: session.title,
						reason: "too_many",
					});
					continue;
				}
				movable.push({
					sessionId: session.sessionId,
					harness: session.harness,
					harnessSessionId: session.harnessSessionId,
					title: session.title,
					provider,
				});
			}
			const busy = () =>
				movable.filter(({ sessionId }) =>
					BUSY_STATUSES.has(
						requireChat(chat, input.workspaceId, sessionId).status,
					),
				);
			const { movable: terminals, overflow } =
				input.moveTerminals && !only
					? listMovableTerminals(ctx, input.workspaceId)
					: { movable: [], overflow: [] };
			const active = busy();
			const anyBusy =
				active.length > 0 || terminals.some((terminal) => terminal.busy);
			if (anyBusy && !input.stopIfBusy) throw busyError();
			const inTurn = new Set(
				busy()
					.map(({ sessionId }) => sessionId)
					.filter(
						(sessionId) => chat.live.get(sessionId)?.turn?.status === "running",
					),
			);
			const promptsAtStart: PromptsAtStart = new Map(
				movable.map(({ sessionId }) => {
					const live = chat.live.get(sessionId);
					return [sessionId, { live, prompts: live?.promptsSent ?? 0 }];
				}),
			);

			const env = resolveDefaultAccountTerminalEnv(ctx.db);
			const pool = getHostWorkerPool();
			const snapshot = only
				? null
				: await resolveSnapshotTarget(ctx, input.workspaceId);
			const worktreePath =
				snapshot?.worktreePath ?? resolveWorktreePath(ctx, input.workspaceId);

			const cut = new Set<string>();
			const continueHere = (sessionIds: Iterable<string>, reason?: string) => {
				if (!input.resumeStopped) return;
				continueWhereStopped(chat, sessionIds, {
					cut,
					reason,
					note: input.continuationNote,
				});
			};
			if (
				snapshot &&
				input.expectedRepository &&
				input.expectedRepository.toLowerCase() !==
					`${snapshot.repository.owner}/${snapshot.repository.name}`.toLowerCase()
			)
				throw cannotPrepare(
					"The push repository does not match the selected project.",
				);
			const assertNoPendingWork = () => {
				assertNoNewMessage(chat, promptsAtStart);
				if (
					movable.some(({ sessionId }) => hasSubagentsAtWork(chat, sessionId))
				)
					throw cannotPrepare(SUBAGENTS_AT_WORK);
			};
			const assertIdle = () => {
				assertNoPendingWork();
				if (busy().length > 0) throw busyError();
			};
			try {
				if (input.turnGraceMs !== undefined) {
					await waitForTurnsToEnd(
						chat,
						promptsAtStart,
						input.turnGraceMs,
						signal,
					);
				}
				assertNoPendingWork();
				for (const { sessionId } of busy()) {
					signal?.throwIfAborted();
					assertNoPendingWork();
					if (await stopRunningTurn(chat, sessionId)) cut.add(sessionId);
				}
				assertIdle();
			} catch (error) {
				continueHere(inTurn, failureReason(error));
				throw error;
			}

			const cursors = new Map(
				movable.map(({ sessionId }) => [
					sessionId,
					chat.journal.cursor(sessionId),
				]),
			);
			function unchanged(sessionId: string) {
				const original = cursors.get(sessionId);
				const now = chat.journal.cursor(sessionId);
				if (
					!original ||
					original.epoch !== now.epoch ||
					original.seq !== now.seq
				)
					throw cannotPrepare("The chat changed during the move. Try again.");
				return original;
			}
			const stopState: StopState = {
				stopped: [],
				skipped: overflow.map(
					(terminal): SkippedTerminal => ({
						terminalId: terminal.terminalId,
						title: terminal.title,
						reason: "too_many",
					}),
				),
			};
			const skippedTerminals = stopState.skipped;
			const movedTerminals: MovedTerminal[] = [];
			const branch = `superset/teleport-${randomUUID().slice(0, 8)}`;
			const prepared: PreparedChat[] = [];
			const followed: string[] = [];
			let firstFailure: unknown = null;
			let commit: string | undefined;
			try {
				signal?.throwIfAborted();
				await stopTerminalsForMove(ctx, terminals, stopState);
				if (snapshot) {
					const { gitEnv, target } = snapshot;
					const pushed = await pool
						.run(
							gitPushSnapshotTask,
							{
								worktreePath,
								remote: target.remote,
								branch,
								gitEnv,
								aliasUrl: target.pushUrls[0],
							},
							{ timeoutMs: 150_000 },
						)
						.catch((error: unknown) => {
							rethrowEnvironmentalGitError(error);
							throw error;
						});
					commit = pushed.commit;
				}

				for (const { terminal, sessionFile } of stopState.stopped) {
					try {
						movedTerminals.push(
							await packStoppedTerminal(ctx, {
								terminal,
								sessionFile,
								worktreePath,
							}),
						);
					} catch (error) {
						console.warn(
							`[teleport] could not pack terminal ${terminal.terminalId}; it stays here`,
							error,
						);
						const restart = await resumeStoppedTerminals(
							ctx,
							input.workspaceId,
							[terminal.terminalId],
						);
						skippedTerminals.push({
							terminalId: terminal.terminalId,
							title: terminal.title,
							reason: "failed",
							...(restart.failed.length > 0 ? { stopped: true } : {}),
						});
					}
				}

				assertIdle();
				for (const session of movable) {
					const cursor = unchanged(session.sessionId);
					try {
						await chatSync.syncSession(session.sessionId);
					} catch (error) {
						if (errorCode(error) !== "CONFLICT") throw error;
						inTurn.delete(session.sessionId);
						skipped.push({
							chatSessionId: session.sessionId,
							title: session.title,
							reason: "moved_away",
						});
						continue;
					}
					chatSync.follow(session.sessionId);
					followed.push(session.sessionId);
					const outcome = await withStage(async (stageDir) => {
						const manifest = await session.provider.collect({
							harnessSessionId: session.harnessSessionId,
							worktreePath,
							env,
							stageDir,
							locate: () =>
								pool.run(harnessSessionFileTask, {
									ref: {
										agentId: "claude",
										sessionId: session.harnessSessionId,
										worktreePath,
										env,
									},
								}),
						});
						if (!manifest) return "not_started" as const;
						const transcriptId = await uploadBundle({
							api: ctx.api,
							chatSessionId: session.sessionId,
							harness: session.harness,
							manifest: {
								...withSelections(manifest, chat, session.sessionId),
								...(input.resumeStopped && inTurn.has(session.sessionId)
									? {
											continuation: {
												...(cut.has(session.sessionId)
													? { cut: true as const }
													: {}),
												...(input.continuationNote
													? { note: input.continuationNote }
													: {}),
												...(only ? { chatOnly: true as const } : {}),
											},
										}
									: {}),
							},
							stageDir,
						});
						return { transcriptId, ...cursor };
					}).catch((error: unknown) => {
						console.warn(
							`[teleport] could not pack chat ${session.sessionId}; it stays here`,
							error,
						);
						firstFailure ??= error;
						return "failed" as const;
					});
					if (typeof outcome === "string") {
						chatSync.forget(session.sessionId);
						followed.pop();
						skipped.push({
							chatSessionId: session.sessionId,
							title: session.title,
							reason: outcome,
						});
						continue;
					}
					prepared.push({
						snapshot: outcome,
						chatSessionId: session.sessionId,
						harnessSessionId: session.harnessSessionId,
						title: session.title,
					});
				}
				assertIdle();
				for (const { chatSessionId } of prepared) unchanged(chatSessionId);
				// Every chat failing is the move failing (an upload outage, say), not a choice to leave them.
				if (prepared.length === 0 && firstFailure) throw firstFailure;
			} catch (error) {
				for (const sessionId of followed) chatSync.forget(sessionId);
				await resumeStoppedTerminals(
					ctx,
					input.workspaceId,
					stopState.stopped.map(({ terminal }) => terminal.terminalId),
				).catch((resumeError: unknown) =>
					console.warn(
						"[teleport] could not restart terminals after a failed prepare",
						resumeError,
					),
				);
				continueHere(inTurn, failureReason(error));
				throw error;
			}

			const leaves = new Set(prepared.map((chat) => chat.chatSessionId));
			continueHere(
				[...inTurn].filter((sessionId) => !leaves.has(sessionId)),
				"This chat could not be made ready for the move",
			);
			return {
				branch: snapshot ? branch : "",
				repositoryFullName: snapshot
					? `${snapshot.repository.owner}/${snapshot.repository.name}`
					: "",
				commit,
				chats: prepared,
				continuedChatSessionIds: [...inTurn].filter((sessionId) =>
					leaves.has(sessionId),
				),
				cutChatSessionIds: [...cut],
				skipped,
				terminals: movedTerminals.map((terminal) => {
					if (!input.leaseTerminals) return terminal;
					const leaseId = terminalLeases.hold(terminal.terminalId, () => {
						void resumeStoppedTerminals(ctx, input.workspaceId, [
							terminal.terminalId,
						]).catch((error) =>
							console.warn(
								"[teleport] could not recover stopped terminal",
								error,
							),
						);
					});
					return { ...terminal, leaseId };
				}),
				skippedTerminals,
			};
		}),

	/**
	 * Moves a workspace on this computer to the cloud or to another of the
	 * person's computers, and carries the move out here, so the client that
	 * asked (a phone, say) need not stay open. Answers once the move is
	 * recorded; `workspaceMove.latest` follows it from there.
	 */
	moveWorkspace: machineOnlyProcedure
		.input(
			z.object({
				workspaceId: z.string(),
				/** What the destination workspace is called; defaults to this one's name. */
				name: z.string().min(1).max(200).optional(),
				destination: z.discriminatedUnion("kind", [
					z.object({
						kind: z.literal("cloud"),
						environmentId: z.string().uuid(),
						machineSize: z.enum(MACHINE_SIZES).optional(),
					}),
					z.object({
						kind: z.literal("computer"),
						hostId: z.string().min(1).max(200),
					}),
					/** A workspace that exists, of any project, here or on `hostId`: takes `chatSessionIds` and no files. */
					z.object({
						kind: z.literal("workspace"),
						workspaceId: z.string().uuid(),
						hostId: z.string().min(1).max(200).optional(),
					}),
				]),
				/** The chats that move into a `workspace` destination; the rest of this workspace stays. */
				chatSessionIds: z
					.array(z.string().uuid())
					.min(1)
					.max(MAX_MOVED_CHATS)
					.optional(),
				/** Agents that are in a turn when the move starts go on with their work: at the destination, or here when their chat stays. */
				resumeStopped: z.boolean().optional(),
				/** How long running turns get to end before the move stops them; see `prepareWorkspace`. */
				turnGraceMs: z.number().int().min(0).max(600_000).optional(),
				/** What is left to do, from the agent that asked for the move. */
				continuationNote: z
					.string()
					.max(MAX_CONTINUATION_NOTE_LENGTH)
					.optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const workspace = ctx.db.query.workspaces
				.findFirst({ where: eq(workspaces.id, input.workspaceId) })
				.sync();
			if (!workspace) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Workspace not found",
				});
			}
			const fromHostId = getHostId();
			const { destination } = input;
			if (
				destination.kind === "computer" &&
				destination.hostId === fromHostId
			) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "The workspace is already on this device",
				});
			}
			if (
				(destination.kind === "workspace") !==
				Boolean(input.chatSessionIds)
			) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message:
						"Chats move into a workspace, and a workspace takes only chats",
				});
			}
			if (
				destination.kind === "workspace" &&
				destination.workspaceId === input.workspaceId
			) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "The chat is already in that workspace",
				});
			}
			const auth = ctx.apiAuth;
			const staysOnThisHost =
				destination.kind === "workspace" &&
				(destination.hostId ?? fromHostId) === fromHostId;
			if (destination.kind !== "cloud" && !staysOnThisHost && !auth) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "This device cannot reach your other devices",
				});
			}
			if (movesInFlight.has(input.workspaceId)) {
				throw new TRPCError({
					code: "CONFLICT",
					message: "This workspace is already moving",
				});
			}
			movesInFlight.add(input.workspaceId);
			const continued = new Set<string>();
			const cut = new Set<string>();
			try {
				const { workspaceMoveId, done } = await beginWorkspaceMove(
					{
						api: ctx.api,
						organizationId: ctx.organizationId,
						fromHostId,
						repositoryOf: async (workspaceId) => {
							const { repository } = await resolveSnapshotTarget(
								ctx,
								workspaceId,
							);
							return `${repository.owner}/${repository.name}`;
						},
						prepare: async (workspaceId, signal, expectedRepository) => {
							const prepared = await createTeleportCaller(ctx, {
								signal,
							}).prepareWorkspace({
								workspaceId,
								chatSessionIds: input.chatSessionIds,
								stopIfBusy: true,
								expectedRepository,
								resumeStopped: input.resumeStopped,
								turnGraceMs: input.turnGraceMs,
								continuationNote: input.continuationNote,
							});
							for (const id of prepared.continuedChatSessionIds) {
								continued.add(id);
							}
							for (const id of prepared.cutChatSessionIds) cut.add(id);
							return prepared;
						},
						releaseChats: async (chatSessionIds, reason) => {
							if (chatSessionIds.length === 0) return;
							await createTeleportCaller(ctx).releaseChats({ chatSessionIds });
							if (!input.resumeStopped || reason === null) return;
							continueWhereStopped(
								requireChatRuntime(ctx),
								chatSessionIds.filter((sessionId) =>
									continued.delete(sessionId),
								),
								{ cut, reason, note: input.continuationNote },
							);
						},
						destinationHost: async (hostId) => {
							if (hostId === fromHostId) return thisHost(ctx);
							const endpoint = await ctx.api.host.relayEndpoint.query();
							if (!endpoint?.url || !auth) {
								throw new Error("This device cannot reach the relay");
							}
							return createRelayHostClient({
								relayUrl: endpoint.url,
								organizationId: ctx.organizationId,
								hostId,
								auth,
							});
						},
					},
					{
						workspaceId: input.workspaceId,
						name: input.name ?? (workspace.name || workspace.branch),
						destination:
							destination.kind === "workspace"
								? { ...destination, hostId: destination.hostId ?? fromHostId }
								: destination,
					},
				);
				void done
					.catch(() => {})
					.finally(() => movesInFlight.delete(input.workspaceId));
				return {
					workspaceMoveId,
					resumesStopped: input.resumeStopped === true,
				};
			} catch (error) {
				movesInFlight.delete(input.workspaceId);
				throw error;
			}
		}),

	/**
	 * Moves one chat into a workspace that exists, of any project, on this
	 * computer or another of the person's. Only the conversation moves: the
	 * files of this workspace stay, and nothing is pushed.
	 */
	moveChat: machineOnlyProcedure
		.input(
			z.object({
				workspaceId: z.string(),
				chatSessionId: z.string().uuid(),
				toWorkspaceId: z.string().uuid(),
				/** The computer `toWorkspaceId` is on; defaults to this one. */
				toHostId: z.string().min(1).max(200).optional(),
				resumeStopped: z.boolean().optional(),
				turnGraceMs: z.number().int().min(0).max(600_000).optional(),
				continuationNote: z
					.string()
					.max(MAX_CONTINUATION_NOTE_LENGTH)
					.optional(),
			}),
		)
		.mutation(
			({
				ctx,
				input,
			}): Promise<{ workspaceMoveId: string; resumesStopped: boolean }> => {
				requireChat(
					requireChatRuntime(ctx),
					input.workspaceId,
					input.chatSessionId,
				);
				return createTeleportCaller(ctx).moveWorkspace({
					workspaceId: input.workspaceId,
					chatSessionIds: [input.chatSessionId],
					destination: {
						kind: "workspace",
						workspaceId: input.toWorkspaceId,
						hostId: input.toHostId,
					},
					resumeStopped: input.resumeStopped,
					turnGraceMs: input.turnGraceMs,
					continuationNote: input.continuationNote,
				});
			},
		),

	/** The move of these chats failed or was abandoned: they stay here and stop being pushed for it. */
	releaseChats: protectedProcedure
		.input(
			z.object({
				chatSessionIds: z.array(z.string().uuid()).max(200),
			}),
		)
		.mutation(({ ctx, input }) => {
			for (const sessionId of input.chatSessionIds) {
				localImports.get(ctx.runtime)?.delete(sessionId);
				ctx.runtime.chatSync?.forget(sessionId);
			}
			return { ok: true };
		}),

	claimTerminal: protectedProcedure
		.input(
			z.object({ terminalId: z.string().min(1), leaseId: z.string().uuid() }),
		)
		.mutation(({ input }) => ({
			claimed: terminalLeases.take(input.terminalId, input.leaseId),
		})),

	/** The move of these terminals failed or was abandoned: their agents start here again. */
	releaseTerminals: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string(),
				terminalIds: z.array(z.string().min(1)).max(200),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			for (const terminalId of input.terminalIds)
				terminalLeases.release(terminalId);
			const { resumed, failed } = await resumeStoppedTerminals(
				ctx,
				input.workspaceId,
				input.terminalIds,
			);
			return { resumedTerminalIds: resumed, failedTerminalIds: failed };
		}),

	/**
	 * Brings in a terminal agent's session moving here from another host and
	 * starts the agent on it in a new terminal, which the desktop opens as a
	 * pane when it shows the workspace.
	 */
	importTerminalSession: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string(),
				agent: z.string().min(1).max(200),
				agentId: z.string().min(1).max(100),
				harnessSessionId: z.string().refine(isPlainSessionId),
				bundle: z.object({
					url: z.string().url(),
					sha256: z.string().min(1),
					byteLength: z.number().int().nonnegative(),
				}),
			}),
		)
		.mutation(({ ctx, input }) =>
			importTerminalSession(ctx, {
				...input,
				worktreePath: resolveWorktreePath(ctx, input.workspaceId),
			}),
		),

	/** Stops the copy left behind and says in it where the chat went. */
	markMoved: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string(),
				chatSessionId: z.string().uuid(),
				destination: z.enum(["cloud", "computer"]),
				toWorkspaceId: z.string().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const chat = requireChatRuntime(ctx);
			requireChat(chat, input.workspaceId, input.chatSessionId);
			const pending = localImports.get(ctx.runtime)?.get(input.chatSessionId);
			if (
				input.destination === "computer" &&
				pending?.source === input.workspaceId
			) {
				if (input.toWorkspaceId === undefined) return { ok: true };
				if (input.toWorkspaceId === pending.workspaceId) {
					await finishLocalImport(ctx, chat, pending);
					return { ok: true };
				}
				localImports.get(ctx.runtime)?.delete(input.chatSessionId);
			}
			await chat.commands.closeSession({ sessionId: input.chatSessionId });
			chat.journal.append(input.chatSessionId, {
				type: "item",
				turnId: `moved-${randomUUID()}`,
				item: {
					id: `moved-${randomUUID()}`,
					kind: "notice",
					noticeKind: "info",
					text:
						input.destination === "cloud"
							? "This chat moved to a cloud workspace and continues there."
							: "This chat moved to a computer and continues there.",
					startedAtMs: Date.now(),
				},
			});
			return { ok: true };
		}),

	/** The project here whose live GitHub remote is `repositoryFullName`, for a workspace moving in. */
	findProject: machineOnlyProcedure
		.input(z.object({ repositoryFullName: z.string().min(3).max(300) }))
		.query(async ({ ctx, input }) => {
			const wanted = input.repositoryFullName.toLowerCase();
			const rows = ctx.db
				.select({ id: projects.id })
				.from(projects)
				.where(isNull(projects.deletedAt))
				.all();
			let projectId: string | null = null;
			for (const { id } of rows) {
				const repo = await resolveGithubRepo(ctx, id, {
					originOnly: true,
				}).catch(() => null);
				if (repo && `${repo.owner}/${repo.name}`.toLowerCase() === wanted) {
					if (projectId)
						throw cannotPrepare(
							"Multiple projects match this repository on the destination device.",
						);
					projectId = id;
				}
			}
			return { projectId };
		}),

	/** Makes a branch another host pushed available to create a worktree from. */
	fetchBranch: machineOnlyProcedure
		.input(
			z.object({
				projectId: z.string(),
				branch: z.string().min(1),
				expectedCommit: z.string().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const repoPath = requireProjectRepoPath(
				requireLocalProject(ctx, input.projectId),
			);
			const gitEnv = await createGitEnvResolver(ctx.credentials)(repoPath);
			const env = { ...process.env, ...gitEnv };
			await execFileAsync(
				resolveCommand("git", { env }),
				[
					"-C",
					repoPath,
					"fetch",
					"origin",
					`+refs/heads/${input.branch}:refs/remotes/origin/${input.branch}`,
				],
				{ env },
			).catch((error: unknown) => {
				rethrowEnvironmentalGitError(error);
				throw error;
			});
			if (input.expectedCommit) {
				const { stdout } = await execFileAsync(
					resolveCommand("git", { env }),
					[
						"-C",
						repoPath,
						"rev-parse",
						"--verify",
						`refs/remotes/origin/${input.branch}`,
					],
					{ env },
				);
				if (stdout.trim() !== input.expectedCommit)
					throw cannotPrepare(
						"The destination fetched a different commit. Try the move again.",
					);
			}
			return { branch: input.branch };
		}),

	/**
	 * Brings in a chat moving here from another host, under its own id: its
	 * history replaces whatever this host had of it, and its agent's session
	 * files go where the agent looks. The control plane calls this with
	 * everything the chat needs; `continueChat` then starts it.
	 */
	importChat: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string(),
				chatSessionId: z.string().uuid(),
				session: z.object({
					harness: z.string().min(1),
					harnessSessionId: z.string().min(1),
					title: z.string().nullable(),
					epoch: z.string().min(1),
					lastSeq: z.number().int().nonnegative(),
				}),
				events: z.array(
					z.object({ seq: z.number().int().positive(), event: z.unknown() }),
				),
				bundle: z.object({
					url: z.string().url(),
					sha256: z.string().min(1),
					byteLength: z.number().int().nonnegative(),
				}),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const chat = requireChatRuntime(ctx);
			const provider = teleportProviderFor(input.session.harness);
			if (!provider) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "This host cannot continue the moved chat's agent",
				});
			}
			const worktreePath = resolveWorktreePath(ctx, input.workspaceId);
			const local = assertChatImportTarget(chat, input);
			const assertReplaceable = () => {
				if (assertChatImportTarget(chat, input) !== local)
					throw cannotPrepare("The chat changed during the move. Try again.");
			};
			const { selections, continuation } = await withStage(async (stageDir) => {
				const manifest = await downloadBundle({
					bundle: {
						...input.bundle,
						harnessSessionId: input.session.harnessSessionId,
					},
					stageDir,
				});
				assertReplaceable();
				await getHostWorkerPool().run(
					harnessPlaceSessionTask,
					{
						harness: input.session.harness,
						manifest,
						worktreePath,
						env: resolveDefaultAccountTerminalEnv(ctx.db),
						stageDir,
					},
					{ timeoutMs: 120_000 },
				);
				return manifest;
			});
			assertReplaceable();
			if (local) {
				const source = chat.sessions.get(input.chatSessionId);
				if (!source)
					throw cannotPrepare("The chat changed during the move. Try again.");
				const pending =
					localImports.get(ctx.runtime) ?? new Map<string, LocalImport>();
				pending.set(input.chatSessionId, {
					source: source.scopeId,
					workspaceId: input.workspaceId,
					chatSessionId: input.chatSessionId,
					session: input.session,
					continuation,
				});
				localImports.set(ctx.runtime, pending);
				return { sessionId: input.chatSessionId };
			}
			localImports.get(ctx.runtime)?.delete(input.chatSessionId);
			chat.journal.importSession({
				session: {
					sessionId: input.chatSessionId,
					scopeId: input.workspaceId,
					harness: input.session.harness,
					harnessSessionId: input.session.harnessSessionId,
					title: input.session.title ?? undefined,
					status: "idle",
					lastSeq: input.session.lastSeq,
				},
				events: input.events as { seq: number; event: DurableEvent }[],
				replace: true,
				closed: true,
			});
			if (selections) {
				const outline = chat.commands.getOutline({
					sessionId: input.chatSessionId,
				});
				// A session event replaces the whole state, so it carries what the history set.
				chat.journal.append(input.chatSessionId, {
					type: "session",
					session: {
						...(outline.ok ? outline.outline.session : null),
						status: "idle",
						harness: input.session.harness,
						...selections,
					},
				});
			}
			ctx.runtime.chatSync?.forget(input.chatSessionId);
			if (continuation) chatsToContinue.set(input.chatSessionId, continuation);
			else chatsToContinue.delete(input.chatSessionId);
			return { sessionId: input.chatSessionId };
		}),

	/** Starts an imported chat's agent again without replaying its history. */
	continueChat: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string(),
				chatSessionId: z.string().uuid(),
				harnessSessionId: z.string().min(1),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const chat = requireChatRuntime(ctx);
			const pending = localImports.get(ctx.runtime)?.get(input.chatSessionId);
			if (
				pending?.workspaceId === input.workspaceId &&
				pending.session.harnessSessionId === input.harnessSessionId
			) {
				await finishLocalImport(ctx, chat, pending);
			}
			const current = requireChat(chat, input.workspaceId, input.chatSessionId);
			if (current.harnessSessionId !== input.harnessSessionId)
				throw cannotPrepare("This agent session has changed.");
			chat.commands.continueSession({
				sessionId: input.chatSessionId,
				cwd: resolveWorktreePath(ctx, input.workspaceId),
				harnessSessionId: input.harnessSessionId,
				terminalId: input.chatSessionId,
			});
			const continuation = chatsToContinue.get(input.chatSessionId);
			if (continuation) {
				chatsToContinue.delete(input.chatSessionId);
				promptAgent(chat, input.chatSessionId, movedPrompt(continuation));
			}
			return {
				sessionId: input.chatSessionId,
				terminalId:
					chat.live.get(input.chatSessionId)?.terminalId ?? input.chatSessionId,
			};
		}),
});

type LocalImport = Parameters<typeof assertChatImportTarget>[1] & {
	finishing?: Promise<void>;
	source: string;
	continuation?: ChatContinuation;
};

// Two workspaces on this host share one journal. Keep the source live until the ownership switch succeeds.
const localImports = new WeakMap<
	HostServiceContext["runtime"],
	Map<string, LocalImport>
>();

async function finishLocalImport(
	ctx: HostServiceContext,
	chat: ChatRuntime,
	pending: LocalImport,
) {
	if (pending.finishing) return pending.finishing;
	const { chatSessionId: id, source, workspaceId, continuation } = pending;
	const current = requireChat(chat, source, id);
	const { session } = pending;
	if (
		current.harnessSessionId !== session.harnessSessionId ||
		current.harness !== session.harness
	)
		throw cannotPrepare("This agent session has changed.");
	const closed = chat.sessions.get(id)?.closedAt && !chat.live.get(id);
	if (!closed) {
		if (!assertChatImportTarget(chat, pending))
			throw cannotPrepare("The chat changed during the move. Try again.");
		// Closing an idle agent can settle outstanding tool calls. Include only those synchronous writes in the checked cursor.
		chat.journal.settleStranded(id, { atMs: Date.now() });
		session.lastSeq = chat.journal.cursor(id).seq;
	}
	const shutdown = closed
		? Promise.resolve()
		: chat.commands.closeSession({ sessionId: id });
	pending.finishing = shutdown
		.then(() => {
			chat.journal.moveClosedSession(id, source, workspaceId, {
				epoch: session.epoch,
				seq: session.lastSeq,
			});
			const imports = localImports.get(ctx.runtime);
			if (imports?.get(id) === pending) imports.delete(id);
			ctx.runtime.chatSync?.forget(id);
			if (continuation) chatsToContinue.set(id, continuation);
			else chatsToContinue.delete(id);
		})
		.finally(() => {
			pending.finishing = undefined;
		});
	return pending.finishing;
}

/** Workspaces whose move this host is carrying out. */
const movesInFlight = new Set<string>();

/** Chats imported here whose agent goes on with its work when it starts. */
const chatsToContinue = new Map<string, ChatContinuation>();

const CUT_GUIDANCE =
	" The move stopped your turn. Check whether your last action completed before you repeat it. If a question or an approval shows as declined, the move did that, not the user: ask again if you still need the answer.";

function whatNext(cut: boolean, note: string | undefined): string {
	return `${
		cut
			? "Check where you stopped, then continue the task."
			: "If work is left on your task, continue it."
	}${
		note
			? ` The agent that asked for the move wrote what is left to do; ignore the note if it is not about your task:\n\n${note}`
			: ""
	}`;
}

function movedPrompt({ cut, note, chatOnly }: ChatContinuation): string {
	return `${
		chatOnly
			? "This chat moved here from another workspace while you were at work. You are now in a different workspace, which can be of another project: the files of the workspace that you left did not come with you, and neither did its terminals or background processes. Check where you are before you act."
			: "This workspace moved here from another machine while you were at work. You are now in the new workspace: its files, uncommitted changes included, came with you, but terminals and background processes did not."
	}${cut ? CUT_GUIDANCE : ""} ${whatNext(cut === true, note)}`;
}

const MAX_REASON_LENGTH = 500;

function stayedPrompt({
	cut,
	reason,
	note,
}: {
	cut: boolean;
	reason: string | undefined;
	note: string | undefined;
}): string {
	const why = reason?.trim().slice(0, MAX_REASON_LENGTH).replace(/\.$/, "");
	return `A move of this workspace started while you were at work, but this chat did not move: you are still in the same workspace.${
		why ? ` The reason: ${why}.` : ""
	}${
		cut ? CUT_GUIDANCE : ""
	} Tell the user, and do not start the move again unless the user asks. ${whatNext(cut, note)}`;
}

function failureReason(error: unknown): string | undefined {
	return error instanceof Error ? error.message : undefined;
}

/** A failed prompt leaves the agent idle, as a move without `resumeStopped` does. */
function promptAgent(chat: ChatRuntime, sessionId: string, text: string) {
	try {
		chat.commands.prompt({
			commandId: randomUUID(),
			sessionId,
			clientId: randomUUID(),
			content: [{ type: "text", text }],
		});
	} catch (error) {
		console.warn(
			`[teleport] could not continue the work of ${sessionId}`,
			error,
		);
	}
}

/**
 * Agents that were at work when a move started go on in the chats that stay
 * on this host. A chat that is at work again has newer instructions.
 */
function continueWhereStopped(
	chat: ChatRuntime,
	sessionIds: Iterable<string>,
	{
		cut,
		reason,
		note,
	}: { cut: ReadonlySet<string>; reason?: string; note?: string },
) {
	for (const sessionId of sessionIds) {
		const status = chat.commands.getSession({ sessionId }).session?.status;
		if (status && BUSY_STATUSES.has(status)) continue;
		promptAgent(
			chat,
			sessionId,
			stayedPrompt({ cut: cut.has(sessionId), reason, note }),
		);
	}
}

// Declared after the router; the procedures dereference it only at request time.
const createTeleportCaller = createCallerFactory(teleportRouter);
