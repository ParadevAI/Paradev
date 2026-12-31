import { useBackgroundChatsStore } from "../../../stores/backgroundChatsStore";
import {
	type SavedPrompts,
	usePendingPromptsStore,
} from "../../../stores/pendingPromptsStore";

const STORAGE_KEY = "pending-prompts-v1";

interface PromptStorage {
	getItem: (key: string) => Promise<string | null>;
	setItem: (key: string, value: string) => Promise<void>;
}

function parseSaved(raw: string | null): SavedPrompts | undefined {
	if (!raw) return undefined;
	try {
		const saved: unknown = JSON.parse(raw);
		return typeof saved === "object" && saved !== null ? saved : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Puts the prompts the last run of the app did not send for this user back in
 * the queue, to be sent with no screen, then saves the unsent prompts at each
 * change. Returns the function that stops the saving.
 */
export function keepSavedPrompts(
	storage: PromptStorage,
	ownerId: string,
): () => void {
	let stopped = false;
	let stopSaving = () => {};
	const save = () => {
		const { bySession, withScreen } = usePendingPromptsStore.getState();
		const { gaveUp } = useBackgroundChatsStore.getState();
		const saved: SavedPrompts = {
			ownerId,
			bySession,
			withScreen,
			blocked: Object.keys(bySession).filter((id) => gaveUp[id] === "blocked"),
		};
		void storage.setItem(STORAGE_KEY, JSON.stringify(saved)).catch(() => {});
	};
	void storage
		.getItem(STORAGE_KEY)
		.then(parseSaved, () => undefined)
		.then((saved) => {
			if (stopped) return;
			const own = saved?.ownerId === ownerId ? saved : undefined;
			usePendingPromptsStore.getState().restore(own, ownerId);
			useBackgroundChatsStore
				.getState()
				.restored(
					Object.keys(usePendingPromptsStore.getState().bySession),
					own?.blocked ?? [],
				);
			save();
			const stopPrompts = usePendingPromptsStore.subscribe(
				(state, previous) => {
					if (
						state.bySession !== previous.bySession ||
						state.withScreen !== previous.withScreen
					)
						save();
				},
			);
			const stopChats = useBackgroundChatsStore.subscribe((state, previous) => {
				if (state.gaveUp !== previous.gaveUp) save();
			});
			stopSaving = () => {
				stopPrompts();
				stopChats();
			};
		});
	return () => {
		stopped = true;
		stopSaving();
	};
}
