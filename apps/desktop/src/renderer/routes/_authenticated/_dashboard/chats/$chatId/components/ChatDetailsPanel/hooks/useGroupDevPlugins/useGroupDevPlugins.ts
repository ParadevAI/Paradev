import { useEffect } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import type { SubscribeToSignals } from "../useTriggerSignals";

interface UseGroupDevPluginsOptions {
	chatId: string;
	/** A 1:1 has no Devs of a group. */
	isGroup: boolean;
	subscribe: SubscribeToSignals;
}

/** What members turned on for the group's Devs, each with whose it is. */
export function useGroupDevPlugins({
	chatId,
	isGroup,
	subscribe,
}: UseGroupDevPluginsOptions) {
	const list = cloudTrpc.chats.groupDevPlugins.list.useQuery(
		{ groupId: chatId },
		{ enabled: isGroup, staleTime: 0 },
	);
	const { refetch } = list;
	useEffect(() => {
		if (!subscribe || !isGroup) return;
		return subscribe((signal) => {
			const isChanged =
				signal.type === "bootstrapped" ||
				(signal.type === "event" &&
					signal.event.type === "dev_plugins.changed" &&
					signal.event.groupId === chatId);
			if (isChanged) void refetch();
		});
	}, [subscribe, isGroup, chatId, refetch]);
	return list;
}
