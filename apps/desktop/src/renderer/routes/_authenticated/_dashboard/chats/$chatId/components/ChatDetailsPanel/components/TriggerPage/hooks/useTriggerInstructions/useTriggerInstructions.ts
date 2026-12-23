import { cloudTrpc } from "renderer/lib/cloud-trpc";
import {
	type SubscribeToSignals,
	useTriggerSignals,
} from "../../../../hooks/useTriggerSignals";

interface UseTriggerInstructionsOptions {
	chatId: string;
	devId: string;
	triggerId: string;
	canRead: boolean;
	subscribe: SubscribeToSignals;
}

export function useTriggerInstructions({
	chatId,
	devId,
	triggerId,
	canRead,
	subscribe,
}: UseTriggerInstructionsOptions): string | undefined {
	const list = cloudTrpc.chats.devAutomations.list.useQuery(
		{ devId },
		{ enabled: canRead, staleTime: 0, refetchOnWindowFocus: false },
	);
	useTriggerSignals({
		chatId,
		subscribe: canRead ? subscribe : null,
		onChange: list.refetch,
	});
	return list.data?.find(({ id }) => id === triggerId)?.prompt;
}
