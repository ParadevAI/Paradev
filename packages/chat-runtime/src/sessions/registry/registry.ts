import { randomUUID } from "node:crypto";
import type { ChatSelections, SelectionCategory } from "@superset/chat/core";
import type {
	DiscoverSessionsResult,
	Envelope,
	TurnError,
} from "@superset/chat/protocol";
import { sessionNotRunningMessage } from "@superset/chat/protocol";
import type { ChatCheckpoints, SessionCheckpoints } from "../../checkpoints";
import type {
	DiscoverNativeSessionsInput,
	HarnessAdapter,
} from "../../harness";
import type { ChatJournal } from "../../journal";
import { HOST_STOPPED } from "../../journal";
import type { UnfinishedSession } from "../liveSession";
import { LiveSession } from "../liveSession";

export type HarnessFactoryOptions = ChatSelections & {
	sessionId: string;
	scopeId: string;
	harness: string;
	/** The host agent config the harness launches with. */
	agentConfigId?: string;
	cwd: string;
	resume?: { harnessSessionId: string; quiet?: boolean };
	terminalId?: string;
};

export type HarnessFactory = (options: HarnessFactoryOptions) => HarnessAdapter;

export type HarnessRegistry = Map<string, HarnessFactory>;

export type LiveSessionObserver = {
	started(options: HarnessFactoryOptions): void;
	published(envelope: Envelope, session: LiveSession): void;
	stopped(sessionId: string): void;
	selectionChanged?(
		session: LiveSession,
		category: SelectionCategory,
		value: string,
	): void;
};

export type LiveSessionRegistryOptions = {
	journal: ChatJournal;
	publish: (envelope: Envelope) => void;
	harnesses: HarnessRegistry;
	observer?: LiveSessionObserver;
	checkpoints?: ChatCheckpoints;
	mintId?: () => string;
	now?: () => number;
	usageLimitGraceMs?: number;
};

function warnOnFailure(work: Promise<unknown>): void {
	work.catch((error: unknown) =>
		console.warn("[chat-runtime] checkpoint failed", error),
	);
}

function sessionCheckpoints(
	checkpoints: ChatCheckpoints,
	cwd: string,
	sessionId: string,
): SessionCheckpoints {
	return {
		capture: () => checkpoints.capture({ cwd, sessionId }),
		turnStarted: (turnId, before) =>
			warnOnFailure(
				checkpoints.turnStarted({ cwd, sessionId, turnId, before }),
			),
		turnSettled: (turnId, anchor) =>
			warnOnFailure(
				checkpoints.turnSettled({
					cwd,
					sessionId,
					turnId,
					...(anchor ? { anchor } : {}),
				}),
			),
	};
}

export class LiveSessionRegistry {
	private readonly live = new Map<string, LiveSession>();

	constructor(private readonly options: LiveSessionRegistryOptions) {}

	supports(harness: string): boolean {
		return this.options.harnesses.has(harness);
	}

	/**
	 * Lists native harness history. Reuses a live adapter for the same harness
	 * and workspace when one is up; otherwise builds a temporary adapter from
	 * the registry factory and disposes it. Does not open a journal session.
	 */
	async discoverSessions(input: {
		harness: string;
		scopeId: string;
		cwd: string;
		agentConfigId?: string;
		cursor?: string;
	}): Promise<DiscoverSessionsResult> {
		const query: DiscoverNativeSessionsInput = {
			cwd: input.cwd,
			...(input.cursor ? { cursor: input.cursor } : {}),
		};
		const reusable = [...this.live.values()].find(
			(session) =>
				session.harness === input.harness &&
				session.scopeId === input.scopeId &&
				session.agentConfigId === input.agentConfigId &&
				session.state.status !== "dead" &&
				session.supportsNativeDiscovery(),
		);
		if (reusable) return reusable.discoverSessions(query);

		const factory = this.options.harnesses.get(input.harness);
		if (!factory) throw new Error(`unknown harness ${input.harness}`);
		const adapter = factory({
			sessionId: `discover-${randomUUID()}`,
			scopeId: input.scopeId,
			harness: input.harness,
			...(input.agentConfigId ? { agentConfigId: input.agentConfigId } : {}),
			cwd: input.cwd,
		});
		let failure: unknown;
		try {
			if (!adapter.discoverSessions) {
				return { supported: false, sessions: [] };
			}
			return await adapter.discoverSessions(query);
		} catch (error) {
			failure = error;
			throw error;
		} finally {
			await adapter.dispose().catch((disposeError: unknown) => {
				if (!failure) throw disposeError;
			});
		}
	}

	create(options: HarnessFactoryOptions): LiveSession {
		const factory = this.options.harnesses.get(options.harness);
		if (!factory) throw new Error(`unknown harness ${options.harness}`);
		if (this.live.has(options.sessionId)) {
			throw new Error(`chat session ${options.sessionId} is already running`);
		}

		const observer = this.options.observer;
		const session = new LiveSession({
			sessionId: options.sessionId,
			scopeId: options.scopeId,
			cwd: options.cwd,
			harness: options.harness,
			...(options.agentConfigId
				? { agentConfigId: options.agentConfigId }
				: {}),
			terminalId: options.terminalId,
			journal: this.options.journal,
			publish: (envelope) => {
				this.options.publish(envelope);
				this.observe(() => observer?.published(envelope, session));
			},
			adapter: factory(options),
			...(this.options.checkpoints
				? {
						checkpoints: sessionCheckpoints(
							this.options.checkpoints,
							options.cwd,
							options.sessionId,
						),
					}
				: {}),
			mintId: this.options.mintId,
			now: this.options.now,
			usageLimitGraceMs: this.options.usageLimitGraceMs,
		});
		this.live.set(options.sessionId, session);
		this.observe(() => observer?.started(options));
		try {
			session.start({
				cwd: options.cwd,
				modeId: options.modeId,
				modelId: options.modelId,
				effortId: options.effortId,
				...(options.fast ? { fast: options.fast } : {}),
				resume: options.resume,
			});
		} catch (error) {
			this.live.delete(options.sessionId);
			this.observe(() => observer?.stopped(options.sessionId));
			void session.dispose().catch(() => undefined);
			throw error;
		}
		return session;
	}

	selectionChanged(
		session: LiveSession,
		category: SelectionCategory,
		value: string,
	): void {
		this.observe(() =>
			this.options.observer?.selectionChanged?.(session, category, value),
		);
	}

	private observe(notify: () => void): void {
		try {
			notify();
		} catch (error) {
			console.warn("[chat-runtime] session observer failed", error);
		}
	}

	/** Whether any chat working in `cwd` has a turn running or about to. */
	busyIn(cwd: string): boolean {
		for (const session of this.live.values()) {
			if (session.cwd === cwd && session.busy) return true;
		}
		return false;
	}

	/** The newest live session bound to a terminal: where a reopened pane's chat lives now. */
	forTerminal(terminalId: string): LiveSession | null {
		let found: LiveSession | null = null;
		for (const session of this.live.values()) {
			if (session.terminalId === terminalId) found = session;
		}
		return found;
	}

	get(sessionId: string): LiveSession | null {
		return this.live.get(sessionId) ?? null;
	}

	require(sessionId: string): LiveSession {
		const session = this.live.get(sessionId);
		if (!session) throw new Error(sessionNotRunningMessage(sessionId));
		return session;
	}

	unfinished(): UnfinishedSession[] {
		return [...this.live.values()].flatMap((session) => {
			const unfinished = session.unfinished();
			return unfinished ? [unfinished] : [];
		});
	}

	async dispose(sessionId: string): Promise<void> {
		const session = this.live.get(sessionId);
		if (!session) return;
		this.live.delete(sessionId);
		this.observe(() => this.options.observer?.stopped(sessionId));
		await session.dispose();
	}

	/** The host is going away, so every running turn ends without the user asking. */
	async disposeAll(): Promise<void> {
		await this.disposeWhere(() => true, HOST_STOPPED);
	}

	async disposeScope(scopeId: string): Promise<string[]> {
		return this.disposeWhere((session) => session.scopeId === scopeId);
	}

	private async disposeWhere(
		matches: (session: LiveSession) => boolean,
		error?: TurnError,
	): Promise<string[]> {
		const sessions = [...this.live.values()].filter(matches);
		for (const session of sessions) this.live.delete(session.sessionId);
		for (const session of sessions) {
			this.observe(() => this.options.observer?.stopped(session.sessionId));
		}
		const results = await Promise.allSettled(
			sessions.map((session) => session.dispose(error)),
		);
		const failure = results.find((result) => result.status === "rejected");
		if (failure?.status === "rejected") throw failure.reason;
		return sessions.map((session) => session.sessionId);
	}
}
