import {
	type HostIconName,
	isHostIconName,
} from "@superset/shared/host-appearance";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

export interface HostAppearance {
	name: string;
	icon: HostIconName | null;
	color: string | null;
}

/**
 * One host's name, icon and color from the roster `useKnownHosts` keeps
 * fresh. It never fetches on its own once the roster is cached.
 */
export function useHostAppearance(hostId: string): HostAppearance | null {
	const organizationId = useActiveOrganizationId();
	const { data } = cloudTrpc.host.roster.useQuery(
		{ organizationId: organizationId ?? "" },
		{
			enabled: organizationId !== null,
			staleTime: Number.POSITIVE_INFINITY,
			select: (rows): HostAppearance | null => {
				const host = rows.find((row) => row.machineId === hostId);
				if (!host) return null;
				return {
					name: host.name,
					icon: isHostIconName(host.icon) ? host.icon : null,
					color: host.color ?? null,
				};
			},
		},
	);
	return data ?? null;
}
