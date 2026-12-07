import { useOrgHosts } from "@/hooks/useOrgHosts";
import { hostServiceUrl } from "@/lib/host-service/client";

export function useMachineHostUrl(
	machineId: string | undefined,
): string | null {
	const { hosts } = useOrgHosts();
	const host = machineId
		? hosts.find((entry) => entry.machineId === machineId)
		: undefined;
	return host ? hostServiceUrl(host.organizationId, host.machineId) : null;
}
