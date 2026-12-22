import { type ChatState, messageLoadOf } from "@superset/chats-core";
import { olderMessagesOf } from "@superset/chats-sync";
import { useCallback, useEffect, useState } from "react";

/** How far back a jump looks for a message that is not loaded. */
const MAX_PAGES = 4;

/** Shows a message of the chat, first loading older pages until it is there. */
export function useJumpToMessage({
	state,
	chatId,
	loadOlder,
	show,
}: {
	state: ChatState | null;
	chatId: string;
	loadOlder: () => Promise<void>;
	show: (messageId: string) => void;
}): (messageId: string) => void {
	const [target, setTarget] = useState<{ id: string; pages: number } | null>(
		null,
	);
	const isLoaded =
		!!target && !!state?.messages.some((message) => message.id === target.id);
	const older = state ? olderMessagesOf(state, chatId) : null;
	const isLoading =
		!!older?.loading ||
		(!!state && messageLoadOf(state, chatId)?.status === "loading");
	const canLoad = !!older?.hasMore;

	useEffect(() => {
		if (!target) return;
		if (isLoaded) {
			setTarget(null);
			show(target.id);
			return;
		}
		if (isLoading) return;
		if (!canLoad || target.pages >= MAX_PAGES) {
			setTarget(null);
			return;
		}
		void loadOlder().then(() =>
			setTarget((current) =>
				current?.id === target.id
					? { ...current, pages: current.pages + 1 }
					: current,
			),
		);
	}, [target, isLoaded, isLoading, canLoad, loadOlder, show]);

	return useCallback((messageId) => setTarget({ id: messageId, pages: 0 }), []);
}
