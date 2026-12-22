import type { SyncSignal } from "@superset/chats-sync";
import { useEffect } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

const RELOAD_DELAY_MS = 300;

interface UseChatAutomationsOptions {
	chatId: string;
	/** The chat store's signals, once it has mounted. */
	subscribe: ((listener: (signal: SyncSignal) => void) => () => void) | null;
	/** Changes that come together load the list once. */
	reloadDelayMs?: number;
}

const changesList = (signal: SyncSignal, chatId: string) =>
	signal.type === "bootstrapped" ||
	(signal.type === "event" &&
		signal.event.type === "dev_automations.changed" &&
		signal.event.groupId === chatId);

/** The automations of the chat's Devs, loaded again when one is made, changed or deleted, and when a run starts or ends. */
export function useChatAutomations({
	chatId,
	subscribe,
	reloadDelayMs = RELOAD_DELAY_MS,
}: UseChatAutomationsOptions) {
	const list = cloudTrpc.chats.devAutomations.listForChat.useQuery(
		{ chatId },
		{ staleTime: 0, refetchOnWindowFocus: false },
	);
	const { refetch } = list;
	useEffect(() => {
		if (!subscribe) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const unsubscribe = subscribe((signal) => {
			if (!changesList(signal, chatId)) return;
			timer ??= setTimeout(() => {
				timer = undefined;
				void refetch();
			}, reloadDelayMs);
		});
		return () => {
			clearTimeout(timer);
			unsubscribe();
		};
	}, [subscribe, chatId, refetch, reloadDelayMs]);
	return list;
}
