import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useMatchRoute } from "renderer/hooks/useMatchRoute";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { playRingtone } from "renderer/lib/ringtones/play";
import { electronTrpcClient } from "renderer/lib/trpc-client";
import { useRingtoneStore } from "renderer/stores/ringtone";
import { NOTIFICATION_EVENTS } from "shared/constants";
import {
	chatNotification,
	chatNotificationGroup,
	placeOfReplyTarget,
} from "../../utils/chatNotification";
import type { ChatsStore } from "../useChatsStore";

/** A busy chat plays at most one sound in this window. */
const SOUND_DEBOUNCE_MS = 5_000;

const warn = (what: string) => (error: unknown) =>
	console.warn(`[chats] ${what} failed:`, error);

async function playSound() {
	const [muted, volume] = await Promise.all([
		electronTrpcClient.settings.getNotificationSoundsMuted.query(),
		electronTrpcClient.settings.getNotificationVolume.query(),
	]);
	await playRingtone({
		ringtoneId: useRingtoneStore.getState().selectedRingtoneId,
		volume,
		muted,
	});
}

/**
 * Desktop notifications for new messages and questions: a click opens the
 * conversation, a reply typed in the notification is sent to it, and reading it
 * anywhere takes its notifications away.
 */
export function useChatNotifications(store: ChatsStore) {
	const navigate = useNavigate();
	const matchRoute = useMatchRoute();
	const viewed = matchRoute({ to: "/chats/$chatId", fuzzy: true });
	const current = { ...store, openChatId: viewed ? viewed.chatId : null };
	const latest = useRef(current);
	latest.current = current;

	electronTrpc.notifications.subscribe.useSubscription(undefined, {
		onData: (event) => {
			if (event.type === NOTIFICATION_EVENTS.OPEN_ROUTE && event.data) {
				void navigate({ href: event.data.path });
			}
			if (event.type === NOTIFICATION_EVENTS.NOTIFICATION_REPLY && event.data) {
				const place = placeOfReplyTarget(event.data.target);
				if (!place) return;
				const { chatId, threadId } = place;
				const talk = threadId
					? latest.current.threadTalks.of(chatId, threadId)
					: latest.current;
				talk.dispatch({ type: "send", chatId, text: event.data.text });
			}
		},
	});

	const subscribe = store.live.subscribe;
	useEffect(() => {
		const lastSoundAt = new Map<string, number>();
		return subscribe((signal) => {
			if (signal.type !== "event") return;
			const { state, openChatId } = latest.current;
			if (!state) return;
			const { event } = signal;
			const readGroup =
				event.type === "thread.read"
					? chatNotificationGroup(event.read.groupId, event.read.threadId)
					: event.type === "chat.read" && event.userId === state.meId
						? chatNotificationGroup(event.groupId)
						: null;
			if (readGroup) {
				void electronTrpcClient.notifications.closeGroup
					.mutate({ groupId: readGroup })
					.catch(warn("clearing notifications"));
				return;
			}
			const content = chatNotification(state, event, {
				openChatId,
				focused: document.hasFocus(),
			});
			if (!content) return;
			const now = Date.now();
			const chime =
				now - (lastSoundAt.get(content.groupId) ?? 0) >= SOUND_DEBOUNCE_MS;
			if (chime) lastSoundAt.set(content.groupId, now);
			void electronTrpcClient.notifications.showNative
				.mutate({ ...content, chime })
				.then(
					(result) => result.appChimes,
					(error) => {
						warn("notification")(error);
						return chime;
					},
				)
				.then((appChimes) => {
					if (appChimes) return playSound();
				})
				.catch(warn("notification sound"));
		});
	}, [subscribe]);
}
