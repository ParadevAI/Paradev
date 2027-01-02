import { useBackgroundChatsStore } from "../../../stores/backgroundChatsStore";
import {
	type PendingPrompt,
	type SavedPrompts,
	usePendingPromptsStore,
} from "../../../stores/pendingPromptsStore";

const STORAGE_KEY = "pending-prompts-v1";

export interface PromptStorage {
	getItem: (key: string) => Promise<string | null>;
	setItem: (key: string, value: string) => Promise<void>;
	removeItem: (key: string) => Promise<void>;
}

function isPromptLists(
	value: unknown,
): value is Record<string, PendingPrompt[]> {
	return (
		typeof value === "object" &&
		value !== null &&
		Object.values(value).every(
			(prompts) =>
				Array.isArray(prompts) &&
				prompts.every(
					(prompt) =>
						typeof prompt?.commandId === "string" &&
						typeof prompt.workspaceId === "string" &&
						Array.isArray(prompt.content),
				),
		)
	);
}

function parseSaved(raw: string | null): SavedPrompts | undefined {
	if (!raw) return undefined;
	let saved: unknown;
	try {
		saved = JSON.parse(raw);
	} catch {
		return undefined;
	}
	if (typeof saved !== "object" || saved === null) return undefined;
	const { ownerId, blocked } = saved as SavedPrompts;
	const { bySession = {}, withScreen = {} } = saved as SavedPrompts;
	if (typeof ownerId !== "string") return undefined;
	if (!isPromptLists(bySession) || !isPromptLists(withScreen)) return undefined;
	return {
		ownerId,
		bySession,
		withScreen,
		blocked: Array.isArray(blocked)
			? blocked.filter((id) => typeof id === "string")
			: [],
	};
}

function warn(action: string) {
	return (error: unknown) =>
		console.warn(`[saved-prompts] could not ${action}`, error);
}

/** The account signed out: its unsent prompts leave the device also when no saver runs. */
export function clearSavedPrompts(storage: PromptStorage): Promise<void> {
	return storage.removeItem(STORAGE_KEY).catch(warn("clear"));
}

/**
 * Puts the prompts the last run of the app did not send for this user back in
 * the queue, to be sent with no screen, then saves the unsent prompts at each
 * change. Saves nothing over a record it could not read: it reads again at the
 * next change. Returns the function that stops the saving.
 */
export function keepSavedPrompts(
	storage: PromptStorage,
	ownerId: string,
): () => void {
	let stopped = false;
	let stopSaving = () => {};
	usePendingPromptsStore.getState().begin(ownerId);
	const save = () => {
		const { bySession, withScreen } = usePendingPromptsStore.getState();
		const { gaveUp } = useBackgroundChatsStore.getState();
		const saved: SavedPrompts = {
			ownerId,
			bySession,
			withScreen,
			blocked: Object.keys(bySession).filter((id) => gaveUp[id] === "blocked"),
		};
		void storage
			.setItem(STORAGE_KEY, JSON.stringify(saved))
			.catch(warn("save"));
	};
	const keep = (saved: SavedPrompts | undefined) => {
		const own = saved?.ownerId === ownerId ? saved : undefined;
		usePendingPromptsStore.getState().restore(own, ownerId);
		useBackgroundChatsStore
			.getState()
			.restored(
				Object.keys(usePendingPromptsStore.getState().bySession),
				own?.blocked ?? [],
			);
		save();
		const stopPrompts = usePendingPromptsStore.subscribe((state, previous) => {
			if (
				state.bySession !== previous.bySession ||
				state.withScreen !== previous.withScreen
			)
				save();
		});
		const stopChats = useBackgroundChatsStore.subscribe((state, previous) => {
			if (state.gaveUp !== previous.gaveUp) save();
		});
		stopSaving = () => {
			stopPrompts();
			stopChats();
		};
	};
	const read = () => {
		void storage.getItem(STORAGE_KEY).then(
			(raw) => {
				if (!stopped) keep(parseSaved(raw));
			},
			(error) => {
				warn("read")(error);
				if (stopped) return;
				stopSaving = usePendingPromptsStore.subscribe(() => {
					stopSaving();
					read();
				});
			},
		);
	};
	read();
	return () => {
		stopped = true;
		stopSaving();
	};
}
