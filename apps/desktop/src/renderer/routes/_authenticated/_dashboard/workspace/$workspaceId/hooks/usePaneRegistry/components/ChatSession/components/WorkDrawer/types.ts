import type { UserContent, UserMessage } from "@superset/chat/protocol";

export type DrawerQueue = {
	prompts: UserMessage[];
	/** Prompts on their way to the queue: shown, but not yet the host's to act on. */
	sending?: UserMessage[];
	paused: boolean;
	pausedByLimit?: boolean;
	pausedByShutdown?: boolean;
	pausedByRecovery?: boolean;
	actionable: boolean;
	/** A tool approval waits, and a steer could close it. */
	steerBlocked?: boolean;
	remove: (itemId: string) => Promise<void>;
	resume: () => Promise<void>;
	steer: (itemId: string) => Promise<void>;
	update: (itemId: string, content: UserContent[]) => Promise<void>;
};

export type DrawerExit = "composer" | "history";

export type WorkDrawerHandle = {
	focusLast: (options?: { actionableOnly?: boolean }) => boolean;
	steerFirst: () => void;
};
