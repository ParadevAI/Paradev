import { useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import type { MachineSize } from "@superset/shared/billing";
import { MACHINE_SIZE_NAMES } from "@superset/shared/machine-size-names";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useSession } from "@/lib/auth/client";
import { apiClient } from "@/lib/trpc/client";
import { knownSizes } from "./utils/knownSizes";

const STALE_MS = 5 * 60_000;

export interface MachineSizeOption {
	size: MachineSize;
	name: string;
	spec: string;
}

/** The machine sizes the organization's plan offers; empty until the API has answered. */
export function useMachineSizeOptions({
	enabled = true,
}: {
	enabled?: boolean;
} = {}) {
	const { i18n, t } = useLingui();
	const { formatNumber } = useFormat();
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId ?? null;

	const query = useQuery({
		queryKey: ["cloud", "machine-sizes", organizationId],
		enabled: enabled && organizationId !== null,
		staleTime: STALE_MS,
		networkMode: "always" as const,
		queryFn: () =>
			apiClient.cloudWorkspace.machineSizes.query({
				organizationId: organizationId as string,
			}),
	});
	const { data } = query;

	const options = useMemo<MachineSizeOption[]>(
		() =>
			knownSizes(data?.sizes ?? []).map(({ name: size, vcpus, memoryGb }) => {
				const vcpuCount = formatNumber(vcpus);
				const memory = formatNumber(memoryGb);
				return {
					size,
					name: i18n._(MACHINE_SIZE_NAMES[size]),
					spec: t({ message: `${vcpuCount} vCPU · ${memory} GB` }),
				};
			}),
		[data, i18n, t, formatNumber],
	);

	return {
		options,
		defaultSize: data?.defaultSize ?? null,
		failed: query.isLoadingError,
		refetch: () => void query.refetch(),
	};
}
