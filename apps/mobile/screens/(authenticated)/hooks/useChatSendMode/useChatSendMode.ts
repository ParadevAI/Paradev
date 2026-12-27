import type { ChatSendMode } from "@superset/db/schema";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/auth/client";
import { userSettingsQuery } from "../useAcpChatEnabled";

/** What sending does in chat while the agent works. Steer until the account setting loads. */
export function useChatSendMode(): ChatSendMode {
	const { data: session } = useSession();
	const { data } = useQuery(userSettingsQuery(session?.user.id));
	return data?.chatSendMode ?? "steer";
}
