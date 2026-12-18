import { Trans } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/auth/client";
import { apiClient } from "@/lib/trpc/client";

export function AutomationName({ id }: { id: string }) {
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId;
	const { data: name } = useQuery({
		queryKey: ["cloud", "automation", "get", organizationId, id],
		enabled: Boolean(organizationId),
		queryFn: () => apiClient.automation.get.query({ id }),
		select: (automation) => automation.name.trim(),
		staleTime: 30_000,
		retry: false,
	});
	return name || <Trans>Automation</Trans>;
}
