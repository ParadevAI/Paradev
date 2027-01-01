import type { RouterOutputs } from "@superset/trpc";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/lib/auth/client";
import { apiClient } from "@/lib/trpc/client";
import { refetchOrReset } from "./utils/refetchOrReset";

export type AgentCredential = RouterOutputs["agentCredential"]["list"][number];

/** The viewer's own agent sign-ins for cloud workspaces, never the secrets. */
export function useAgentCredentials({
	enabled = true,
}: {
	enabled?: boolean;
} = {}) {
	const queryClient = useQueryClient();
	const userId = useSession().data?.user.id;
	const queryKey = ["cloud", "agentCredential", "list", userId];
	const query = useQuery({
		queryKey,
		queryFn: () => apiClient.agentCredential.list.query(),
		enabled: enabled && !!userId,
	});
	return {
		...query,
		/** The accounts after a change; undefined when they could not be read. */
		reread: () => refetchOrReset<AgentCredential[]>(queryClient, queryKey),
	};
}
