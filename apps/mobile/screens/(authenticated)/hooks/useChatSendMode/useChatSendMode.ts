import type { ChatSendMode } from "@superset/db/schema";
import { useQuery } from "@tanstack/react-query";
import { userSettingsQuery } from "../useAcpChatEnabled";

/** What sending does in chat while the agent works. Steer until the account setting loads. */
export function useChatSendMode(): ChatSendMode {
	const { data } = useQuery(userSettingsQuery);
	return data?.chatSendMode ?? "steer";
}
