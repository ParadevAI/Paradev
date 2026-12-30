import { useLingui } from "@lingui/react/macro";
import { formatNumber } from "@superset/i18n/format";
import {
	MAX_ATTACHMENT_BYTES,
	MAX_ATTACHMENTS,
} from "@superset/shared/attachment-limits";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useCallback } from "react";
import { Alert } from "react-native";
import {
	type AttachmentCandidate,
	createAttachmentId,
	documentAssetCandidate,
	imageAssetCandidate,
	type PromptInputAttachmentInput,
} from "@/components/ai-elements/prompt-input";
import {
	attachmentSize,
	discardAttachmentFile,
} from "@/lib/attachments/attachmentFile";
import { swapPrepared } from "@/lib/attachments/swapPrepared";
import {
	cancelAttachmentUpload,
	startAttachmentUploads,
} from "@/lib/attachments/upload";
import { posthog } from "@/lib/posthog";
import {
	EMPTY_DRAFT,
	HOME_DRAFT_KEY,
	useComposerDraftsStore,
} from "@/screens/(authenticated)/stores/composerDraftsStore";

export type AttachmentSource = "camera" | "photos" | "files" | "paste";

const composerName = (key: string) =>
	key === HOME_DRAFT_KEY ? "home" : "workspace";

/**
 * The picker's own figure where it gave one, the file on disk otherwise —
 * the camera, the native sheet and paste all hand over a uri and nothing
 * else. `size` is 0 for anything unreadable, which passes here and is caught
 * at upload, where the failure can name the file.
 */
function sizeOf(item: PromptInputAttachmentInput): number {
	return item.size ?? attachmentSize(item.uri);
}

/**
 * One composer surface's draft — its text and its attachment tray.
 *
 * Both live in React Native. The tray has to: the pickers, the attachments
 * sheet, paste and the terminal's uploader all mutate it, and the composer only
 * renders a mirror. Keeping the text beside it rather than in Swift is what
 * makes a draft one thing that can be saved and restored, instead of two halves
 * in two languages with two lifetimes.
 *
 * The key scopes it. Surfaces that pass different keys cannot see each other's
 * drafts, which is the point: before this there was a single tray for the whole
 * app, so an image attached on the home screen was sitting in every workspace.
 *
 * Note what is **not** subscribed: the text. A caller only reads it once, to
 * hand it back at mount, and the composer owns it from then on. Subscribing
 * would re-render the whole surface on every keystroke — a cost the composer
 * does not pay today, since its text never crosses into React Native at all.
 * `readText` is the one-shot read instead.
 */
export function useComposerDraft(key: string) {
	const { t } = useLingui();
	const attachments = useComposerDraftsStore(
		(state) => (state.draftsByKey[key] ?? EMPTY_DRAFT).attachments,
	);
	const setTextForKey = useComposerDraftsStore((state) => state.setText);
	const addForKey = useComposerDraftsStore((state) => state.addAttachments);
	const removeForKey = useComposerDraftsStore(
		(state) => state.removeAttachment,
	);
	const clearForKey = useComposerDraftsStore((state) => state.clearDraft);

	const setText = useCallback(
		(text: string) => setTextForKey(key, text),
		[key, setTextForKey],
	);

	/** The saved text, read once — see the note above about not subscribing. */
	const readText = useCallback(
		() => useComposerDraftsStore.getState().draftsByKey[key]?.text ?? "",
		[key],
	);

	const room = useCallback(
		() =>
			Math.max(
				0,
				MAX_ATTACHMENTS -
					(useComposerDraftsStore.getState().draftsByKey[key]?.attachments
						.length ?? 0),
			),
		[key],
	);

	const alertFull = useCallback(
		() =>
			Alert.alert(
				t({
					message: `You can attach up to ${MAX_ATTACHMENTS} files`,
				}),
			),
		[t],
	);

	const alertTooLarge = useCallback(
		() =>
			Alert.alert(
				t({
					message: "Attachment is too large",
				}),
				t({
					message: `Each attachment is at most ${formatNumber(MAX_ATTACHMENT_BYTES / 1024 / 1024)} MB.`,
				}),
			),
		[t],
	);

	// Enforced here rather than at send: this is the one funnel every source
	// goes through (both pickers, the camera, the native sheet, paste), and a
	// file the composer cannot send is better refused while the user is still
	// looking at the picker than after they have written a message around it.
	const add = useCallback(
		async (items: AttachmentCandidate[], source: AttachmentSource) => {
			if (items.length === 0) return;

			// A candidate with `prepare` is measured once it is ready: what it
			// shows meanwhile is not what is sent.
			const sized = items.filter(
				(item) => item.prepare || sizeOf(item) <= MAX_ATTACHMENT_BYTES,
			);
			// From the store, not the rendered list: two adds in one tick — a
			// paste landing while a picker returns — would both measure the
			// same stale count and together overshoot the cap, which the
			// host then refuses once the uploads have already run.
			const accepted = sized.slice(0, room());

			// One reason, size first: it names a specific file the user chose,
			// where the count is about the tray as a whole. Two alerts in a row
			// would only bury the more useful one.
			if (sized.length < items.length) alertTooLarge();
			else if (accepted.length < sized.length) alertFull();
			if (accepted.length === 0) return;

			const held = accepted.map(({ prepare, ...item }) => ({
				item: { ...item, id: createAttachmentId() },
				prepare,
			}));
			addForKey(
				key,
				held.map(({ item }) => item),
			);
			// Started here rather than at send: the upload then runs while the
			// message is still being written, which on a large file is the
			// whole difference in how the send feels.
			startAttachmentUploads(
				key,
				held.filter(({ prepare }) => !prepare).map(({ item }) => item),
			);

			const unreadable: string[] = [];
			let tooLarge = false;
			let added = accepted.length;
			await Promise.all(
				held.map(async ({ item, prepare }) => {
					if (!prepare) return;
					const outcome = await swapPrepared(
						key,
						item,
						prepare,
						discardAttachmentFile,
					);
					if (outcome.status === "ready") {
						if (sizeOf(outcome.item) <= MAX_ATTACHMENT_BYTES) {
							startAttachmentUploads(key, [outcome.item]);
							return;
						}
						removeForKey(key, item.id);
						tooLarge = true;
					} else if (outcome.status === "unreadable") {
						unreadable.push(item.name ?? "");
					}
					added -= 1;
				}),
			);

			if (unreadable.length > 0) {
				Alert.alert(
					t({
						message: "Unable to read file",
					}),
					unreadable.filter(Boolean).join("\n") || undefined,
				);
			} else if (tooLarge) {
				alertTooLarge();
			}
			if (added > 0) {
				posthog.capture("attachment_added", {
					source,
					count: added,
					composer: composerName(key),
				});
			}
		},
		[key, addForKey, removeForKey, room, alertFull, alertTooLarge, t],
	);

	const remove = useCallback(
		(id: string) => {
			cancelAttachmentUpload(id);
			removeForKey(key, id);
			posthog.capture("attachment_removed", { composer: composerName(key) });
		},
		[key, removeForKey],
	);

	// Whatever is still in flight belongs to a draft that no longer exists.
	// After a send they have all finished and there is nothing to abort.
	const clear = useCallback(() => {
		for (const item of useComposerDraftsStore.getState().draftsByKey[key]
			?.attachments ?? []) {
			cancelAttachmentUpload(item.id);
		}
		clearForKey(key);
	}, [key, clearForKey]);

	const openImagePicker = useCallback(async () => {
		const selectionLimit = room();
		if (selectionLimit === 0) {
			alertFull();
			return false;
		}
		try {
			const result = await ImagePicker.launchImageLibraryAsync({
				allowsMultipleSelection: true,
				selectionLimit,
				mediaTypes: ["images"],
				// Automatic, stacked over the attachments sheet, sometimes hides
				// the picker's bottom bar.
				presentationStyle:
					ImagePicker.UIImagePickerPresentationStyle.PAGE_SHEET,
				quality: 1,
			});
			if (result.canceled) return false;
			void add(result.assets.map(imageAssetCandidate), "photos");
			return true;
		} catch {
			Alert.alert(
				t({
					message: "Could not open Photos",
				}),
			);
			return false;
		}
	}, [add, room, alertFull, t]);

	const openFilePicker = useCallback(async () => {
		try {
			const result = await DocumentPicker.getDocumentAsync({ multiple: true });
			if (result.canceled) return false;
			void add(result.assets.map(documentAssetCandidate), "files");
			return true;
		} catch {
			Alert.alert(
				t({
					message: "Could not open Files",
				}),
			);
			return false;
		}
	}, [add, t]);

	return {
		add,
		attachments,
		clear,
		openFilePicker,
		openImagePicker,
		readText,
		remove,
		setText,
	};
}

export type ComposerDraftControls = ReturnType<typeof useComposerDraft>;
