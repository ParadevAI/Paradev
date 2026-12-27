import type { ChatSendMode } from "@superset/db/schema";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

/** What Enter does in chat while the agent works. Steer until the account setting loads. */
export function useChatSendMode(): ChatSendMode {
	const { data } = cloudTrpc.userSettings.get.useQuery();
	return data?.chatSendMode ?? "steer";
}
