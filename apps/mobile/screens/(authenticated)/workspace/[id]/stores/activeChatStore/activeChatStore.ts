import type { SessionConfigOption, UserMessage } from "@superset/chat/protocol";
import { create } from "zustand";
import type { HostServiceClient } from "@/lib/host-service/client";

interface ChatMode {
	id: string;
	label: string;
}

export interface ActiveChat {
	accountPicker?: {
		hitAtMs: number;
		providerLabel: string;
		accounts: NonNullable<
			Awaited<ReturnType<HostServiceClient["usage"]["chatAccounts"]["query"]>>
		>;
		disabled: boolean;
		onSwitch: (key: string) => void;
	};
	modes: ChatMode[];
	currentModeId: string | undefined;
	/** The model, effort and other settings the agent lists for this chat. */
	configOptions: SessionConfigOption[];
	/** A turn runs that Stop can end; one that only waits on background work cannot. */
	running: boolean;
	queued: UserMessage[];
	queuePaused: boolean;
	queuePausedByLimit: boolean;
	/** Paradev closed while it waited, not the user's interrupt. */
	queuePausedByShutdown: boolean;
	queuePausedByRecovery: boolean;
	queueControls: boolean;
	selectMode: (modeId: string) => void;
	selectConfigOption: (configId: string, value: string) => void;
	stop: () => void;
	steerQueued: (itemId: string) => void;
	removeQueued: (itemId: string) => void;
	/** Resolves to whether the host took the new text; the user was told why not. */
	updateQueued: (prompt: UserMessage, text: string) => Promise<boolean>;
	clearQueued: (prompts: readonly UserMessage[]) => void;
	resumeQueue: () => void;
}

const noop = () => {};

const EMPTY: ActiveChat = {
	modes: [],
	currentModeId: undefined,
	configOptions: [],
	running: false,
	queued: [],
	queuePaused: false,
	queuePausedByLimit: false,
	queuePausedByShutdown: false,
	queuePausedByRecovery: false,
	queueControls: false,
	selectMode: noop,
	selectConfigOption: noop,
	stop: noop,
	steerQueued: noop,
	removeQueued: noop,
	updateQueued: async () => false,
	clearQueued: noop,
	resumeQueue: noop,
};

interface ActiveChatStore {
	bySessionId: Record<string, ActiveChat>;
	publish: (sessionId: string, chat: ActiveChat) => void;
	clear: (sessionId: string) => void;
	stop: (sessionId: string) => void;
}

export const useActiveChatStore = create<ActiveChatStore>()((set, get) => ({
	bySessionId: {},
	publish: (sessionId, chat) =>
		set((state) => ({
			bySessionId: { ...state.bySessionId, [sessionId]: chat },
		})),
	clear: (sessionId) =>
		set((state) => {
			const { [sessionId]: _cleared, ...bySessionId } = state.bySessionId;
			return { bySessionId };
		}),
	stop: (sessionId) => get().bySessionId[sessionId]?.stop(),
}));

export function selectActiveChatRunning(sessionId: string | null | undefined) {
	return (state: ActiveChatStore): boolean =>
		sessionId ? (state.bySessionId[sessionId]?.running ?? false) : false;
}

export function useActiveChatRunning(
	sessionId: string | null | undefined,
): boolean {
	return useActiveChatStore(selectActiveChatRunning(sessionId));
}

export function useActiveChat(
	sessionId: string | null | undefined,
): ActiveChat {
	return useActiveChatStore((state) =>
		sessionId ? (state.bySessionId[sessionId] ?? EMPTY) : EMPTY,
	);
}
