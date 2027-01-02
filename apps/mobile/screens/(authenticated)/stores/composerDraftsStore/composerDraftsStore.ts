import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import {
	createJSONStorage,
	type PersistStorage,
	persist,
	type StateStorage,
} from "zustand/middleware";
import { shallow } from "zustand/shallow";
import type { PromptInputAttachmentItem } from "@/components/ai-elements/prompt-input";

/**
 * One attachment's trip to cloud storage, which starts when it is attached
 * rather than when the message is sent — so the transfer overlaps composing
 * instead of holding up the send.
 */
export interface AttachmentUpload {
	/** 0–1, for the ring on the thumbnail. */
	progress: number;
	/** Set once the bytes are up. What a send hands the host. */
	fileId?: string;
	/** Set when it failed. A send retries rather than reporting it here. */
	error?: string;
}

/** What a surface had typed and attached when you last left it. */
export interface ComposerDraft {
	text: string;
	attachments: PromptInputAttachmentItem[];
	/**
	 * Keyed by attachment id. Kept beside the attachments rather than on them
	 * so a progress tick leaves the `attachments` array identity alone — it
	 * crosses into SwiftUI as a prop, and re-creating it sixty times a second
	 * would rebuild the whole tray.
	 *
	 * Only `beginUpload` adds an entry. A host draft uploads nothing, and an
	 * entry that nothing settles keeps the composer's Send disabled forever.
	 */
	uploads: Record<string, AttachmentUpload>;
}

const MAX_SAVED_DRAFTS = 100;

/** Android cannot read back a stored row over 2 MB. */
const MAX_SAVED_CHARACTERS = 500_000;

/**
 * Drafts per composer surface, oldest text change first.
 *
 * Only the text outlives the app, as on desktop. Attachment URIs point at files
 * in the app's cache, which the OS is free to evict between launches.
 */
interface ComposerDraftsStore {
	draftsByKey: Record<string, ComposerDraft>;
	/** False until AsyncStorage answers. A composer reads its draft only once. */
	hasHydrated: boolean;
	setText: (key: string, text: string) => void;
	addAttachments: (key: string, items: PromptInputAttachmentItem[]) => void;
	removeAttachment: (key: string, id: string) => void;
	/** Swaps in what a held attachment became. No-op once it is removed. */
	replaceAttachment: (key: string, item: PromptInputAttachmentItem) => void;
	clearDraft: (key: string) => void;
	clearAllDrafts: () => void;
	beginUpload: (key: string, id: string) => void;
	setUploadProgress: (key: string, id: string, progress: number) => void;
	finishUpload: (key: string, id: string, fileId: string) => void;
	failUpload: (key: string, id: string, error: string) => void;
}

type DraftsByKey = Pick<ComposerDraftsStore, "draftsByKey">;

/** Stable identity, so a surface with no draft yet does not re-render on every
 *  unrelated key's change. */
export const EMPTY_DRAFT: ComposerDraft = {
	attachments: [],
	text: "",
	uploads: {},
};

const update = (
	{ draftsByKey }: DraftsByKey,
	key: string,
	change: (draft: ComposerDraft) => ComposerDraft,
) => {
	const draft = change(draftsByKey[key] ?? EMPTY_DRAFT);
	return { draftsByKey: { ...draftsByKey, [key]: draft } };
};

/** The newest drafts that fit. One that is too long alone stays in memory only. */
const draftsToSave = ({ draftsByKey }: ComposerDraftsStore): DraftsByKey => {
	const saved: [string, ComposerDraft][] = [];
	let characters = 0;
	for (const [key, { text }] of Object.entries(draftsByKey).reverse()) {
		if (saved.length === MAX_SAVED_DRAFTS) break;
		if (!text.trim() || characters + text.length > MAX_SAVED_CHARACTERS)
			continue;
		characters += text.length;
		saved.push([key, { ...EMPTY_DRAFT, text }]);
	}
	return { draftsByKey: Object.fromEntries(saved.reverse()) };
};

const savedTexts = ({ draftsByKey }: DraftsByKey) =>
	Object.entries(draftsByKey).flatMap(([key, { text }]) => [key, text]);

/**
 * Writes only texts that differ from the saved ones, so nothing until a read
 * has told what is saved. Most changes are upload progress, which is not saved.
 */
export function createDraftsStorage(
	storage: StateStorage,
): PersistStorage<DraftsByKey> | undefined {
	const json = createJSONStorage<DraftsByKey>(() => storage);
	if (!json) return undefined;
	let hasRead = false;
	let saved: string[] | null = null;
	const save = async (texts: string[], write: () => unknown) => {
		saved = texts;
		try {
			await write();
		} catch (error) {
			saved = null;
			throw error;
		}
	};
	return {
		getItem: async (name) => {
			const value = await json.getItem(name);
			hasRead = true;
			saved = value ? savedTexts(value.state) : [];
			return value;
		},
		setItem: (name, value) => {
			const texts = savedTexts(value.state);
			if (!hasRead || (saved && shallow(saved, texts))) return;
			return save(texts, () => json.setItem(name, value));
		},
		removeItem: (name) => {
			hasRead = true;
			return save([], () => json.removeItem(name));
		},
	};
}

export const useComposerDraftsStore = create<ComposerDraftsStore>()(
	persist(
		(set) => ({
			draftsByKey: {},
			hasHydrated: false,
			setText: (key, text) =>
				set(({ draftsByKey }) => {
					const { [key]: current = EMPTY_DRAFT, ...rest } = draftsByKey;
					return { draftsByKey: { ...rest, [key]: { ...current, text } } };
				}),
			addAttachments: (key, items) =>
				set((state) =>
					update(state, key, (draft) => ({
						...draft,
						attachments: [...draft.attachments, ...items],
					})),
				),
			removeAttachment: (key, id) =>
				set((state) =>
					update(state, key, (draft) => {
						const { [id]: _dropped, ...uploads } = draft.uploads;
						return {
							...draft,
							attachments: draft.attachments.filter((item) => item.id !== id),
							uploads,
						};
					}),
				),
			replaceAttachment: (key, item) =>
				set((state) => {
					const draft = state.draftsByKey[key];
					if (!draft?.attachments.some((held) => held.id === item.id))
						return state;
					return update(state, key, (current) => ({
						...current,
						attachments: current.attachments.map((held) =>
							held.id === item.id ? item : held,
						),
					}));
				}),
			clearDraft: (key) =>
				set((state) => {
					const { [key]: _removed, ...rest } = state.draftsByKey;
					return { draftsByKey: rest };
				}),
			clearAllDrafts: () => {
				useComposerDraftsStore.persist.clearStorage();
				set({ draftsByKey: {} });
			},
			beginUpload: (key, id) =>
				set((state) => {
					const draft = state.draftsByKey[key];
					if (!draft?.attachments.some((item) => item.id === id)) return state;
					return update(state, key, (current) => ({
						...current,
						uploads: {
							...current.uploads,
							[id]: { progress: 0, fileId: undefined, error: undefined },
						},
					}));
				}),
			setUploadProgress: (key, id, progress) =>
				set((state) => patchUpload(state, key, id, { progress })),
			finishUpload: (key, id, fileId) =>
				set((state) =>
					patchUpload(state, key, id, {
						progress: 1,
						fileId,
						error: undefined,
					}),
				),
			failUpload: (key, id, error) =>
				set((state) => patchUpload(state, key, id, { error })),
		}),
		{
			name: "composer-drafts-v1",
			storage: createDraftsStorage(AsyncStorage),
			partialize: draftsToSave,
			onRehydrateStorage: () => () =>
				useComposerDraftsStore.setState({ hasHydrated: true }),
		},
	),
);

/**
 * Writes one attachment's upload state, ignoring an attachment the draft no
 * longer holds — an upload that lands after its attachment was removed, or
 * after the draft was sent, must not resurrect either.
 */
const patchUpload = (
	state: ComposerDraftsStore,
	key: string,
	id: string,
	change: Partial<AttachmentUpload>,
) => {
	const existing = state.draftsByKey[key]?.uploads[id];
	if (!existing) return state;
	return update(state, key, (draft) => ({
		...draft,
		uploads: { ...draft.uploads, [id]: { ...existing, ...change } },
	}));
};

const HOME_SURFACE = "home";

/** The draft keys of one account in one organization. */
export const draftKeysFor = (
	userId: string | null,
	organizationId: string | null,
) => {
	const owner = `${userId}:${organizationId}`;
	return {
		home: `${owner}:${HOME_SURFACE}`,
		workspace: (workspaceId: string) => `${owner}:workspace:${workspaceId}`,
	};
};

export const draftSurface = (key: string) =>
	key.endsWith(`:${HOME_SURFACE}`) ? "home" : "workspace";
