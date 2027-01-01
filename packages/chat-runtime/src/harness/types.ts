import type { ChatSelections } from "@superset/chat/core";
import type {
	AvailableCommand,
	Decision,
	Delta,
	DiscoverSessionsResult,
	GoalAction,
	Item,
	SessionConfigOption,
	SessionState,
	Turn,
	UserContent,
} from "@superset/chat/protocol";

export type AdapterEvent =
	| { kind: "item"; item: Item; turnId: string }
	| { kind: "delta"; delta: Delta }
	| { kind: "turn"; turn: Turn; revision?: true }
	| { kind: "session"; session: Partial<SessionState> };

export type AttachmentPart = Extract<UserContent, { type: "attachment" }>;

/** Images and inline audio use base64 data. Files without inline content go by path. */
export type ResolvedAttachment = {
	path: string;
	mimeType: string;
	data: string;
	text?: string;
};

/** Null when the bytes cannot be had: the adapter tells the agent so. */
export type ResolveAttachment = (
	part: AttachmentPart,
	inline?: { audio: boolean; text: boolean; usedBytes: number },
) => Promise<ResolvedAttachment | null>;

export type ForkCut = { upToMessageId: string };

export type HarnessStartOptions = ChatSelections & {
	cwd: string;
	/** `quiet` loads the agent's history without replaying it as items. */
	resume?: {
		harnessSessionId: string;
		quiet?: boolean;
		requireHistory?: boolean;
	};
	/**
	 * Opens a copy of `harnessSessionId` that this session's own agent process
	 * makes. Codex lets only the process that made a copy write to it.
	 */
	fork?: { harnessSessionId: string; cut?: ForkCut; quiet?: boolean };
	/** The only mode the session may run in: a turn fails rather than run in another. */
	lockedModeId?: string;
};

/** Asks a harness for its own history. Must not open a session. */
export type DiscoverNativeSessionsInput = {
	cwd: string;
	cursor?: string;
};

export type DiscoveredModels = {
	configOptions: SessionConfigOption[];
	availableModels?: { modelId: string; name: string }[];
};

export interface HarnessAdapter {
	discoverModels?(cwd: string): Promise<DiscoveredModels>;
	/** After `discoverModels`: the commands the agent reports for that session, or none when `waitMs` passes first. */
	discoverCommands?(waitMs: number): Promise<AvailableCommand[]>;
	start(options: HarnessStartOptions): AsyncIterable<AdapterEvent>;
	prompt(content: UserContent[]): void;
	cancelTurn(): void;
	hasConfirmedModel?(modelId: string): boolean;
	canSteer?(): boolean;
	/** Resolves false when the agent did not accept the prompt, so the caller queues it. */
	steer?(content: UserContent[]): Promise<boolean>;
	respondToApproval(approvalId: string, decision: Decision): void;
	/** Resolves false when the agent refused the mode. */
	setMode(modeId: string): Promise<boolean>;
	/** The start model, effort and mode the agent took. */
	startSelections?(): Promise<ChatSelections>;
	/** Resolves false when the agent refused the change. */
	setConfigOption?(configId: string, value: string): Promise<boolean>;
	/** Whether a new session of this agent can start as a `fork` of this one. */
	canFork?(cut?: ForkCut): boolean;
	stopBackgroundTask?(taskId: string): Promise<boolean>;
	controlGoal?(action: GoalAction): Promise<boolean>;
	steerSubagent?(taskId: string, content: UserContent[]): Promise<boolean>;
	backgroundSubagent?(taskId: string): Promise<boolean>;
	/**
	 * Lists the harness's own sessions. Absent when this harness has no native
	 * history. `supported: false` means the process answered but cannot list.
	 */
	discoverSessions?(
		input: DiscoverNativeSessionsInput,
	): Promise<DiscoverSessionsResult>;
	dispose(): Promise<void>;
}
