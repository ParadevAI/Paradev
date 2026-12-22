import { useEffect } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { changesDevWorkspaces } from "../../utils/changesDevWorkspaces";
import type { ChatsStore } from "../useChatsStore";

/** Keeps `chats.devWorkspaces`, which `useDevWorkspaceCreator` reads, in step with the chats' events. */
export function useDevWorkspaceUpdates(store: ChatsStore) {
	const utils = cloudTrpc.useUtils();
	const subscribe = store.live.subscribe;
	useEffect(
		() =>
			subscribe((signal) => {
				if (changesDevWorkspaces(signal))
					void utils.chats.devWorkspaces.invalidate();
			}),
		[subscribe, utils],
	);
}
