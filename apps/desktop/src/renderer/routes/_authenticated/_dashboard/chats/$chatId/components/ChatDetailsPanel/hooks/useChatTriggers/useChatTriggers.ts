import { cloudTrpc } from "renderer/lib/cloud-trpc";
import {
	type SubscribeToSignals,
	useTriggerSignals,
} from "../useTriggerSignals";

interface UseChatTriggersOptions {
	chatId: string;
	now: Date;
	subscribe: SubscribeToSignals;
	reloadDelayMs?: number;
}

const startOfDay = (now: Date) =>
	new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();

/** The triggers of the chat's Devs with how many events each had since the viewer's midnight. */
export function useChatTriggers({
	chatId,
	now,
	subscribe,
	reloadDelayMs,
}: UseChatTriggersOptions) {
	const list = cloudTrpc.chats.devAutomations.listForChat.useQuery(
		{ chatId, dayStart: startOfDay(now) },
		{ staleTime: 0, refetchOnWindowFocus: false },
	);
	useTriggerSignals({
		chatId,
		subscribe,
		onChange: list.refetch,
		delayMs: reloadDelayMs,
	});
	return list;
}
