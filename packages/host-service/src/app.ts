import { join } from "node:path";
import { createNodeWebSocket } from "@hono/node-ws";
import { trpcServer } from "@hono/trpc-server";
import { Octokit } from "@octokit/rest";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import { TELEMETRY_HEADER } from "@superset/shared/constants";
import {
	SUPERSET_LAUNCH_SOURCE_HEADER,
	SUPERSET_RELAYED_HEADER,
	SUPERSET_USER_ID_HEADER,
} from "@superset/shared/host-routing";
import { SANDBOX_PORTS } from "@superset/shared/sandbox/contract";

/** One frame of a 1920x1200 display is ~9 MB; this is a stalled reader, not a burst. */
const MAX_DISPLAY_BUFFER_BYTES = 32 * 1024 * 1024;
const MAX_DISPLAY_PENDING = 64;

import { TRPCError } from "@trpc/server";
import type { MiddlewareHandler } from "hono";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { parseLaunchSource, withLaunchSource } from "./agent-launch-analytics";
import { createApiClient } from "./api";
import { createChatSync, syncWhenEnabled } from "./chat-sync";
import {
	createChatAgentBridge,
	createChatV3Mount,
	registerChatV3Routes,
} from "./chat-v3";
import { readChatActivity } from "./chat-v3/chatAgentActivity";
import { registerCodexImageHook } from "./codex-images";
import { createDb, type HostDb } from "./db";
import { EventBus, GitWatcher, registerEventBusRoute } from "./events";
import { agentIsBusy, PageWatchManager } from "./page-watch/index.ts";
import { registerForwardMuxRoute } from "./ports/forward-mux-route";
import { portManager } from "./ports/port-manager";
import {
	PROJECT_PURGE_INTERVAL_MS,
	purgeExpiredProjects,
} from "./projects/project-deletion";
import type { ApiAuthProvider } from "./providers/auth";
import type { HostAuthProvider } from "./providers/host-auth";
import { AgentJobRunner } from "./runtime/agent-jobs";
import {
	ARCHIVED_WORKSPACE_CLEANUP_TICK_MS,
	getArchivedWorkspaceRetentionHours,
	isArchivedWorkspaceCleanupDue,
	runArchivedWorkspaceCleanup,
} from "./runtime/archived-workspace-cleanup";
import { runArchivedWorkspaceReconcile } from "./runtime/archived-workspace-reconcile";
import {
	resolveArchiveTeardown,
	startArchivedWorkspaceStop,
} from "./runtime/archived-workspace-stop";
import { registerBrowserCdpRoute } from "./runtime/browser-bridge/browser-cdp-route";
import { WorkspaceFilesystemManager } from "./runtime/filesystem";
import type { GitCredentialProvider } from "./runtime/git";
import { createGitEnvResolver, createGitFactory } from "./runtime/git";
import { applyLegacyHomeMove } from "./runtime/legacy-home-paths";
import { runProjectBackfill } from "./runtime/project-backfill";
import { PullRequestRuntimeManager } from "./runtime/pull-requests";
import { trackGitHubConnectivity } from "./runtime/pull-requests/track-github-connectivity";
import { repairWorktreePathCase } from "./runtime/repair-worktree-path-case";
import { waitForSandboxManagedEnv } from "./runtime/sandbox-managed-env";
import {
	launchSandboxAgentOnce,
	readSandboxIdentity,
	resumeSandboxStartHookRun,
	runSandboxSelfSeed,
} from "./runtime/sandbox-self-seed";
import {
	isAgentTerminalAlive,
	registerWorkspaceTerminalRoute,
} from "./terminal/terminal";
import {
	SqliteTerminalAgentBindingPersistence,
	TerminalAgentStore,
} from "./terminal-agents";
import { sendToAgent } from "./terminal-agents/send-to-agent";
import { appRouter } from "./trpc/router";
import {
	ATTACHMENT_SWEEP_INTERVAL_MS,
	sweepAttachmentStore,
} from "./trpc/router/attachments/sweep";
import { gitStatusStore } from "./trpc/router/git/utils/git-status-store";
import {
	disposeLocalMobileDevices,
	startLocalMobileDeviceCleanup,
} from "./trpc/router/mobile";
import { getHostWorktreeBaseDir } from "./trpc/router/settings/worktree-location";
import {
	resumeCrashedAgentSessions,
	resumeSessionDepsFor,
} from "./trpc/router/terminal-agents/terminal-agents";
import { provisionSelectedAccounts } from "./trpc/router/usage/account-provisioning";
import { startSetupTerminalIfPresent } from "./trpc/router/workspace-creation/shared/setup-terminal";
import {
	execGh as defaultExecGh,
	type ExecGh,
} from "./trpc/router/workspace-creation/utils/exec-gh";
import type {
	ApiClient,
	BrowserBridgeConfig,
	HostServiceContext,
} from "./types";
import { getHostWorkerPool } from "./workers/host-worker-pool";
import { gitWorkspaceRefsTask } from "./workers/tasks/git";
import { disposeUsageWorkerPool } from "./workers/usage-worker-pool";
import { disposeWorkspaceTitleJobs } from "./workspaces/workspace-title-jobs";

export interface CreateAppOptions {
	config: {
		organizationId: string;
		dbPath: string;
		cloudApiUrl: string;
		migrationsFolder: string;
		/**
		 * Origins the renderer may call from. A sandbox answers `*`: its URL
		 * is reached directly from the desktop, whose origin differs per
		 * install, and the bearer token — never a cookie — is what gates it,
		 * so a wildcard grants no ambient authority.
		 */
		allowedOrigins: string | string[];
		/** Loopback surface for driving desktop browser panes; desktop-only. */
		browserBridge?: BrowserBridgeConfig;
		/** Set where sharp cannot run in this process: Codex gets images at full size. */
		keepOriginalImages?: boolean;
	};
	providers: {
		auth: ApiAuthProvider;
		hostAuth: HostAuthProvider;
		credentials: GitCredentialProvider;
	};
	/** The CLI or an automation called; the desktop sends no launch source. */
	onClientRequest?: () => void;
	/**
	 * Test-harness override hooks. Production never sets these — `createApp`
	 * builds each subsystem itself when omitted. `db` is overridden so tests
	 * can swap in `bun:sqlite` (better-sqlite3 isn't loadable under Bun;
	 * prod uses it on bundled Node). `api` and `github` are overridden to
	 * keep tests off the network.
	 */
	db?: HostDb;
	api?: ApiClient;
	github?: () => Promise<Octokit>;
	execGh?: ExecGh;
}

export interface CreateAppResult {
	app: Hono;
	injectWebSocket: ReturnType<typeof createNodeWebSocket>["injectWebSocket"];
	api: ApiClient;
	db: HostDb;
	eventBus: EventBus;
	/**
	 * In a sandbox, runs the agent the workspace was created with. Call once
	 * the server is listening; a no-op everywhere else and on every boot after
	 * the first.
	 */
	launchSandboxAgent: () => Promise<void>;
	resumeCrashedAgents: () => Promise<void>;
	recordUnfinishedChats: () => void;
	readLinkedPullRequests: () => Promise<
		{ repository: string; number: number; linkedAt: number }[]
	>;
	onPullRequestLinked: (listener: () => void) => () => void;
	terminalAgentStore: TerminalAgentStore;
	agentJobs: AgentJobRunner;
	dispose: () => Promise<void>;
}

export function createApp(options: CreateAppOptions): CreateAppResult {
	const { config, providers } = options;

	const api =
		options.api ??
		createApiClient(config.cloudApiUrl, providers.auth, config.organizationId);
	const db = options.db ?? createDb(config.dbPath, config.migrationsFolder);
	// Initialize host settings with the v1 path before an older host can run cleanup.
	getHostWorktreeBaseDir({ db });
	void applyLegacyHomeMove(db);
	// A sandbox is provisioned for exactly one workspace, and the env says
	// which. Seeding it here rather than from the API keeps the schema in one
	// place and leaves provisioning with nothing to orchestrate.
	const sandboxIdentity = readSandboxIdentity();
	if (sandboxIdentity) runSandboxSelfSeed(db, sandboxIdentity);
	const git = createGitFactory(providers.credentials);
	const github =
		options.github ??
		(async () => {
			const token = await providers.credentials.getToken("github.com");
			if (!token) {
				// Expected precondition failure (user has no GitHub auth), not an
				// internal error — every procedure calling ctx.github() inherits
				// this classification.
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: providers.credentials.credentialRemedy(
						"github.com",
						"missing",
					),
					cause: { kind: "NO_GITHUB_TOKEN" },
				});
			}
			return new Octokit({ auth: token });
		});
	const execGh: ExecGh = options.execGh ?? defaultExecGh;

	const filesystem = new WorkspaceFilesystemManager({ db });
	// GitWatcher is the single source of truth for `.git/` and worktree fs
	// activity per workspace. Both EventBus (broadcasts to clients) and the
	// pull-requests runtime (event-driven branch sync) subscribe to it.
	const gitWatcher = new GitWatcher(db, filesystem, (workspaceId, watched) => {
		if (watched) gitStatusStore.attach(workspaceId);
		else gitStatusStore.drop(workspaceId);
	});
	gitWatcher.onChanged((event) => {
		gitStatusStore.recordChange(event.workspaceId, event.paths);
	});
	gitWatcher.start();
	// Per-workspace branch/HEAD/upstream reads run in the worker pool: the
	// PR-sync loop fires them for every workspace on each watcher event and
	// 5-min sweep, which would otherwise spawn+drain git on the event loop.
	const resolveGitEnv = createGitEnvResolver(providers.credentials);
	const pullRequestRuntime = new PullRequestRuntimeManager({
		onGitHubConnectivity: (event) => trackGitHubConnectivity(api, event),
		db,
		execGh,
		git,
		github,
		gitWatcher,
		readWorkspaceRefs: async (worktreePath) => {
			const gitEnv = await resolveGitEnv(worktreePath);
			return getHostWorkerPool().run(
				gitWorkspaceRefsTask,
				{ worktreePath, gitEnv },
				{
					timeoutMs: 15_000,
					strategy: "coalesce",
					dedupeKey: `${worktreePath}:workspace-refs`,
				},
			);
		},
	});
	pullRequestRuntime.start();

	const app = new Hono();
	const { injectWebSocket, upgradeWebSocket } = createNodeWebSocket({ app });

	app.use(
		"*",
		cors({
			origin: config.allowedOrigins,
			allowHeaders: [
				"Content-Type",
				"Authorization",
				"trpc-accept",
				"x-superset-client-machine-id",
				SUPERSET_USER_ID_HEADER,
				TELEMETRY_HEADER,
			],
		}),
	);
	app.use("*", (c, next) => {
		const source = parseLaunchSource(
			c.req.header(SUPERSET_LAUNCH_SOURCE_HEADER),
		);
		if (source) options.onClientRequest?.();
		return withLaunchSource(source, next);
	});

	const recovery = Promise.withResolvers<void>();
	const eventBus = new EventBus({
		db,
		filesystem,
		gitWatcher,
		workspaceRecovery: recovery.promise,
	});
	eventBus.start();
	// Post-construction wiring (pullRequestRuntime is built before the
	// EventBus): newly created workspaces get their first branch/upstream sync
	// + PR link immediately instead of waiting for the 5-min safety net.
	pullRequestRuntime.subscribeToWorkspaceEvents(eventBus);

	const terminalAgentPersistence = new SqliteTerminalAgentBindingPersistence(
		db,
	);
	// Hygiene only — reads hide defunct bindings via the session-liveness
	// join regardless, so a failure here must not block startup.
	try {
		terminalAgentPersistence.sweepDefunct();
	} catch (error) {
		console.warn(
			"[terminal-agents] failed to sweep defunct binding rows",
			error,
		);
	}
	const terminalAgentStore = new TerminalAgentStore(
		terminalAgentPersistence,
		(sessionId) => readChatActivity(chatV3.existingRuntime()?.db, sessionId),
	);

	const pageWatch = new PageWatchManager({
		api: {
			listThreads: (pageId) => api.pageComment.list.query({ pageId }),
			claimWatch: (input) => api.page.claimWatch.mutate(input),
			renewWatch: (input) => api.page.renewWatch.mutate(input),
			releaseWatch: (input) => api.page.releaseWatch.mutate(input),
			reserveWatchDelivery: (input) =>
				api.page.reserveWatchDelivery.mutate(input),
			finishWatchDelivery: (input) =>
				api.page.finishWatchDelivery.mutate(input),
		},
		sendToTerminal: async ({
			workspaceId,
			terminalId,
			expectedAgent,
			acquireDelivery,
			text,
			signal,
		}) => {
			const result = await sendToAgent({
				terminalId,
				workspaceId,
				text,
				submit: true,
				expectedAgent,
				acquireDelivery,
				signal,
				terminalAgentStore,
				chatRuntime: () => chatV3.runtime(),
				db,
				eventBus,
			});
			if ("error" in result) {
				if (result.inputStaged) return { inputStaged: true } as const;
				throw new Error(result.error);
			}
		},
		isTerminalAlive: (terminalId, workspaceId) => {
			const chat = terminalAgentStore.getChat(terminalId);
			if (chat?.chatSessionId) {
				const live = chatV3.runtime().live.get(chat.chatSessionId);
				return live !== null && live.state.status !== "dead";
			}
			return isAgentTerminalAlive({ terminalId, workspaceId, db, eventBus });
		},
		isAgentBusy: (terminalId) =>
			agentIsBusy(
				terminalAgentStore.getChatOrTerminalAgent(terminalId)?.lastEventType,
			),
		getAgent: (terminalId) => {
			const binding = terminalAgentStore.getChatOrTerminalAgent(terminalId);
			return binding?.endedAt === undefined ? binding : undefined;
		},
	});
	pageWatch.subscribeToTerminalEvents(eventBus);

	const agentJobs = new AgentJobRunner({
		rootDir: join(resolveAppHomeDir(), "agent-jobs"),
	});

	const chatSync = createChatSync({
		runtime: () => chatV3.existingRuntime(),
		api,
	});
	const runtime = {
		agentJobs,
		filesystem,
		pullRequests: pullRequestRuntime,
		pageWatch,
		chat: () => chatV3.runtime(),
		chatSync,
		closeChats: (scopeId: string) => chatV3.closeScope(scopeId),
		closedMidTurn: {
			list: () => chatV3.closedMidTurn(),
			resume: () => chatV3.resumeClosedMidTurn(),
			keepPaused: () => chatV3.keepClosedMidTurnPaused(),
		},
	};

	if (!config.keepOriginalImages) {
		registerCodexImageHook(app, {
			isCodexTerminal: (terminalId) =>
				terminalAgentStore.getChatOrTerminalAgent(terminalId)?.agentId ===
				"codex",
		});
	}

	// Chat v3 runtime. Registered unconditionally:
	// the routes sit behind the same auth as every other host route, and the
	// runtime is built on first request, so chat.db is never created on a host
	// nobody chats with. Exposure is a client concern — the renderer gates the
	// pane on the `chat-v3` PostHog flag.
	const chatAgentContext: HostServiceContext = {
		git,
		credentials: providers.credentials,
		github,
		execGh,
		api,
		db,
		runtime,
		eventBus,
		terminalAgentStore,
		organizationId: config.organizationId,
		isAuthenticated: true,
		browserBridge: config.browserBridge,
	};
	const chatV3 = createChatV3Mount({
		db,
		api,
		dbPath: config.dbPath,
		keepOriginalImages: config.keepOriginalImages,
		agents: createChatAgentBridge(chatAgentContext),
		onSessionChanged: ({ scopeId, occurredAt }) =>
			eventBus.broadcastChatSessionsChanged({
				workspaceId: scopeId,
				occurredAt,
			}),
		onAppend: (envelope) => chatSync.noteAppend(envelope),
	});
	// A box whose owner has it keeps its chats in the cloud as they happen; a
	// machine someone owns pushes a chat only when it moves.
	const stopChatSync =
		process.env.SUPERSET_HOST_RUN_MODE === "sandbox"
			? syncWhenEnabled({ chatSync, api })
			: null;
	try {
		chatV3.resumeAfterUpdate();
	} catch (error) {
		console.warn("[host-service] chat resume after update failed:", error);
	}

	// Startup sweeps run in the background so they don't block server
	// startup.
	//
	// None of them run in a sandbox. Every one repairs state a long-lived
	// machine accumulates — rows that predate a column, a delete a previous
	// process crashed out of — and a sandbox is provisioned fresh with exactly
	// one project and one workspace, seeded by us, that no earlier build ever
	// touched. There is nothing to recover, so the sweeps can only invent.
	const purgeContext = {
		credentials: providers.credentials,
		api,
		db,
		eventBus,
		organizationId: config.organizationId,
	};
	const runProjectPurge = () =>
		purgeExpiredProjects(purgeContext).catch((err) => {
			console.warn("[host-service] project purge failed:", err);
			return 0;
		});
	const projectPurgeTimer =
		process.env.SUPERSET_HOST_RUN_MODE === "sandbox"
			? null
			: setInterval(() => void runProjectPurge(), PROJECT_PURGE_INTERVAL_MS);
	projectPurgeTimer?.unref?.();
	const runAttachmentSweep = () =>
		sweepAttachmentStore().catch((err) => {
			console.warn("[host-service] attachment sweep failed:", err);
		});
	const attachmentSweepTimer =
		process.env.SUPERSET_HOST_RUN_MODE === "sandbox"
			? null
			: setInterval(
					() => void runAttachmentSweep(),
					ATTACHMENT_SWEEP_INTERVAL_MS,
				);
	attachmentSweepTimer?.unref?.();
	if (process.env.SUPERSET_HOST_RUN_MODE !== "sandbox") {
		startLocalMobileDeviceCleanup(db);
	}

	const cleanupContext = {
		git,
		credentials: providers.credentials,
		github,
		execGh,
		api,
		db,
		runtime,
		eventBus,
		terminalAgentStore,
		organizationId: config.organizationId,
		isAuthenticated: true,
	};
	let lastArchiveCleanupAt = Date.now();
	const runArchiveCleanup = async (scheduled = false) => {
		try {
			const now = Date.now();
			if (
				scheduled &&
				!isArchivedWorkspaceCleanupDue({
					now,
					lastRunAt: lastArchiveCleanupAt,
					retentionHours: getArchivedWorkspaceRetentionHours(db),
				})
			)
				return;
			lastArchiveCleanupAt = now;
			await runArchivedWorkspaceCleanup(cleanupContext, { now });
		} catch (err) {
			console.warn("[host-service] archived-workspace cleanup failed:", err);
		}
	};
	const archiveCleanupTimer =
		process.env.SUPERSET_HOST_RUN_MODE === "sandbox"
			? null
			: setInterval(
					() => void runArchiveCleanup(true),
					ARCHIVED_WORKSPACE_CLEANUP_TICK_MS,
				);
	archiveCleanupTimer?.unref?.();
	let stopArchivedWorkspaceStop: (() => void) | null = null;
	let disposed = false;

	void (async () => {
		if (process.env.SUPERSET_HOST_RUN_MODE === "sandbox") {
			recovery.resolve();
			return;
		}
		await runProjectBackfill({
			db,
			eventBus,
		}).catch((err) => {
			console.warn("[host-service] project backfill failed:", err);
		});
		// Finish any delete the previous process crashed out of (archived row
		// whose worktree still exists).
		await runArchivedWorkspaceReconcile(cleanupContext).catch((err) => {
			console.warn("[host-service] archived-workspace reconcile failed:", err);
		});
		recovery.resolve();
		await repairWorktreePathCase({ db, eventBus }).catch((err) => {
			console.warn("[host-service] worktree path repair failed:", err);
		});
		await runProjectPurge();
		await runAttachmentSweep();
		// Re-share the default account's Claude/Codex config into the selected
		// provider profiles. After the sweeps: it touches no host state they
		// repair, and a slow filesystem must not delay them.
		await provisionSelectedAccounts(db).catch((err) => {
			console.warn("[host-service] account provisioning failed:", err);
		});
		await runArchiveCleanup();
		if (disposed) return;
		stopArchivedWorkspaceStop = startArchivedWorkspaceStop({
			db,
			eventBus,
			closeChats: runtime.closeChats,
			resolveTeardown: (workspaceId) =>
				resolveArchiveTeardown(cleanupContext, workspaceId),
			runSetup: async (workspaceId) => {
				const { warning } = await startSetupTerminalIfPresent({
					ctx: cleanupContext,
					workspaceId,
				});
				if (warning) {
					console.warn("[host-service] setup after unarchive:", warning);
				}
			},
			onStopped: () => void runArchiveCleanup(),
		});
	})();

	const wsAuth: MiddlewareHandler = async (c, next) => {
		const token = c.req.query("token");
		const authorized =
			(await providers.hostAuth.validate(c.req.raw)) ||
			(token && (await providers.hostAuth.validateToken(token)));
		if (!authorized) return c.json({ error: "Unauthorized" }, 401);
		return next();
	};
	app.use("/terminal/*", wsAuth);
	app.use("/events", wsAuth);
	app.use("/chat-v3/*", wsAuth);
	app.use("/browser/*", wsAuth);
	app.use("/desktop/*", wsAuth);
	app.use("/fwd", wsAuth);

	// websockify listens on loopback with no credential of its own, so the
	// check that admits a pane is this route's. Sandboxes only: on a laptop
	// this would forward a caller's bytes to whatever holds port 6080.
	app.get(
		"/desktop/websockify",
		async (c, next) => {
			if (process.env.SUPERSET_HOST_RUN_MODE !== "sandbox") {
				return c.json({ error: "Not found" }, 404);
			}
			return next();
		},
		upgradeWebSocket(() => {
			let upstream: WebSocket | null = null;
			const pending: (string | ArrayBuffer)[] = [];
			return {
				onOpen: (_event, ws) => {
					upstream = new WebSocket(
						`ws://127.0.0.1:${SANDBOX_PORTS.desktop}/websockify`,
						["binary"],
					);
					upstream.binaryType = "arraybuffer";
					upstream.onopen = () => {
						for (const message of pending.splice(0)) upstream?.send(message);
					};
					upstream.onmessage = (event) => {
						// A pane that stopped reading (a laptop asleep, a stalled
						// renderer) would otherwise grow this buffer without limit.
						const raw = ws.raw as { bufferedAmount?: number } | undefined;
						if ((raw?.bufferedAmount ?? 0) > MAX_DISPLAY_BUFFER_BYTES) {
							ws.close(1013, "display backlog");
							return;
						}
						ws.send(event.data as string | ArrayBuffer);
					};
					upstream.onclose = () => ws.close();
					upstream.onerror = () => ws.close(1011, "display unreachable");
				},
				onMessage: (event) => {
					const data = event.data as string | ArrayBuffer;
					if (upstream?.readyState === WebSocket.OPEN) upstream.send(data);
					else if (pending.length < MAX_DISPLAY_PENDING) pending.push(data);
				},
				onClose: () => upstream?.close(),
				onError: () => upstream?.close(),
			};
		}),
	);

	registerEventBusRoute({ app, eventBus, upgradeWebSocket });
	registerBrowserCdpRoute({
		app,
		upgradeWebSocket,
		getBridge: () => config.browserBridge,
	});
	registerForwardMuxRoute({
		app,
		upgradeWebSocket,
		getPortsByWorkspace: (workspaceId) =>
			portManager.getPortsByWorkspace(workspaceId),
	});
	registerWorkspaceTerminalRoute({
		app,
		db,
		eventBus,
		upgradeWebSocket,
	});
	registerChatV3Routes({ app, db, mount: chatV3, upgradeWebSocket });

	// tRPC answers a streamed batch before it has read the request body, and
	// a sandbox's ingress treats that early response as the end of the
	// exchange and drops the upload still in flight. Hand tRPC a body it
	// already has, so no response starts before the request is complete.
	app.use("/trpc/*", async (c, next) => {
		if (c.req.raw.body !== null && !c.req.raw.bodyUsed) {
			c.req.raw = new Request(c.req.raw, {
				body: await c.req.raw.arrayBuffer(),
			});
		}
		await next();
	});

	app.use(
		"/trpc/*",
		trpcServer({
			router: appRouter,
			// Renderer clients send every request (including queries) as POST —
			// see createHostServiceLinks in @superset/workspace-client —
			// so a query with a large input (e.g. git.getDiffBulk's file-path
			// list, or a same-tick batch across many workspaces) doesn't produce
			// a GET URL long enough to blow past the header-size limit. Without
			// this flag trpc's default HTTP-method map rejects those POSTs with
			// METHOD_NOT_SUPPORTED before the query ever runs.
			allowMethodOverride: true,
			createContext: async (_opts, c) => {
				const isAuthenticated = await providers.hostAuth.validate(c.req.raw);
				return {
					git,
					credentials: providers.credentials,
					github,
					execGh,
					api,
					db,
					runtime,
					eventBus,
					terminalAgentStore,
					organizationId: config.organizationId,
					isAuthenticated,
					clientMachineId:
						c.req.header("x-superset-client-machine-id") ?? undefined,
					userId: c.req.header(SUPERSET_USER_ID_HEADER)?.trim() || undefined,
					telemetryOff: c.req.header(TELEMETRY_HEADER) === "off",
					browserBridge: config.browserBridge,
					apiAuth: providers.auth,
					isLocalCaller: c.req.header(SUPERSET_RELAYED_HEADER) === undefined,
				} as Record<string, unknown>;
			},
		}),
	);

	const ownsDb = options.db === undefined;
	const dispose = async (): Promise<void> => {
		stopChatSync?.();
		agentJobs.stopAll();
		if (projectPurgeTimer) clearInterval(projectPurgeTimer);
		if (attachmentSweepTimer) clearInterval(attachmentSweepTimer);
		if (archiveCleanupTimer) clearInterval(archiveCleanupTimer);
		disposed = true;
		stopArchivedWorkspaceStop?.();
		await disposeWorkspaceTitleJobs(db);
		// Each step is best-effort and isolated: a throw in one cleanup must
		// not skip the others, otherwise a flaky `.stop()` could leak the
		// open SQLite handle for the rest of the process lifetime.
		try {
			pullRequestRuntime.stop();
		} catch (err) {
			console.warn("[host-service] pullRequestRuntime.stop failed:", err);
		}
		try {
			pageWatch.stop();
		} catch (err) {
			console.warn("[host-service] pageWatch.stop failed:", err);
		}
		try {
			await disposeLocalMobileDevices();
		} catch (err) {
			console.warn("[host-service] disposeLocalMobileDevices failed:", err);
		}
		try {
			await chatV3.dispose();
		} catch (err) {
			console.warn("[host-service] chatV3.dispose failed:", err);
		}
		// Retire the host-worker threads (and reap their in-flight git
		// children) here rather than leaving them to process.exit(): exit joins
		// every Worker, and a worker wedged in native code hangs that join
		// forever. The desktop entry point bounds this dispose with a deadline
		// and hard-exits past it.
		try {
			await getHostWorkerPool().dispose();
		} catch (err) {
			console.warn("[host-service] hostWorkerPool.dispose failed:", err);
		}
		try {
			await disposeUsageWorkerPool();
		} catch (err) {
			console.warn("[host-service] usageWorkerPool.dispose failed:", err);
		}
		try {
			eventBus.close();
		} catch (err) {
			console.warn("[host-service] eventBus.close failed:", err);
		}
		try {
			gitWatcher.close();
		} catch (err) {
			console.warn("[host-service] gitWatcher.close failed:", err);
		}
		if (ownsDb) {
			try {
				(db as unknown as { $client?: { close: () => void } }).$client?.close();
			} catch {
				// best-effort close; tests should not fail on teardown
			}
		}
	};

	const launchSandboxAgent = async () => {
		if (!sandboxIdentity?.launch) return;
		await launchSandboxAgentOnce(
			{
				git,
				credentials: providers.credentials,
				github,
				execGh,
				api,
				db,
				runtime,
				eventBus,
				terminalAgentStore,
				organizationId: config.organizationId,
				isAuthenticated: true,
				browserBridge: config.browserBridge,
			} as HostServiceContext,
			sandboxIdentity,
		);
	};

	/** Same context the launcher above builds: a resume runs an agent. */
	const resumeCrashedAgents = async () => {
		await waitForSandboxManagedEnv();
		const ctx = {
			git,
			credentials: providers.credentials,
			github,
			execGh,
			api,
			db,
			runtime,
			eventBus,
			terminalAgentStore,
			organizationId: config.organizationId,
			isAuthenticated: true,
			browserBridge: config.browserBridge,
		} as HostServiceContext;
		try {
			await resumeCrashedAgentSessions(resumeSessionDepsFor(ctx));
		} finally {
			if (sandboxIdentity)
				await resumeSandboxStartHookRun(ctx, sandboxIdentity);
		}
	};

	return {
		app,
		injectWebSocket,
		api,
		db,
		eventBus,
		launchSandboxAgent,
		resumeCrashedAgents,
		recordUnfinishedChats: () => {
			try {
				chatV3.recordUnfinished();
			} catch (error) {
				console.warn(
					"[host-service] could not record unfinished chats:",
					error,
				);
			}
		},
		readLinkedPullRequests: () => pullRequestRuntime.listLinkedPullRequests(),
		onPullRequestLinked: (listener) =>
			pullRequestRuntime.onPullRequestLinked(listener),
		terminalAgentStore,
		agentJobs,
		dispose,
	};
}
