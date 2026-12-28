import type { SyncSignal } from "@superset/chats-sync";
import { useEffect } from "react";

const RELOAD_DELAY_MS = 300;

/** The chat store's signals, once it has mounted. */
export type SubscribeToSignals =
	| ((listener: (signal: SyncSignal) => void) => () => void)
	| null;

interface UseTriggerSignalsOptions {
	chatId: string;
	subscribe: SubscribeToSignals;
	onChange: () => unknown;
	/** Changes that come together are told once. */
	delayMs?: number;
}

function touchesTriggers(signal: SyncSignal, chatId: string): boolean {
	if (signal.type === "bootstrapped") return true;
	if (signal.type !== "event") return false;
	const { event } = signal;
	switch (event.type) {
		case "dev_automations.changed":
			return event.groupId === chatId;
		case "message.created":
		case "message.updated":
			return event.message.groupId === chatId && !!event.message.event;
		default:
			return false;
	}
}

/** Tells when the chat's triggers or what came in on them may have changed. */
export function useTriggerSignals({
	chatId,
	subscribe,
	onChange,
	delayMs = RELOAD_DELAY_MS,
}: UseTriggerSignalsOptions) {
	useEffect(() => {
		if (!subscribe) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const unsubscribe = subscribe((signal) => {
			if (!touchesTriggers(signal, chatId)) return;
			timer ??= setTimeout(() => {
				timer = undefined;
				onChange();
			}, delayMs);
		});
		return () => {
			clearTimeout(timer);
			unsubscribe();
		};
	}, [subscribe, chatId, onChange, delayMs]);
}
