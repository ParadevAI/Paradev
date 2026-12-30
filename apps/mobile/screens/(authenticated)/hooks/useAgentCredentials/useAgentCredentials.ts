import type { RouterOutputs } from "@superset/trpc";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/auth/client";
import { apiClient } from "@/lib/trpc/client";

export type AgentCredential = RouterOutputs["agentCredential"]["list"][number];

/** The viewer's own agent sign-ins for cloud workspaces, never the secrets. */
export function useAgentCredentials({
	enabled = true,
}: {
	enabled?: boolean;
} = {}) {
	const userId = useSession().data?.user.id;
	return useQuery({
		queryKey: ["cloud", "agentCredential", "list", userId],
		queryFn: () => apiClient.agentCredential.list.query(),
		enabled: enabled && !!userId,
	});
}
