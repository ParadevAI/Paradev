import { Trans } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/auth/client";
import { apiClient } from "@/lib/trpc/client";

export function AutomationName({
	id,
	sessionId,
}: {
	id: string;
	sessionId: string;
}) {
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId;
	const { data: name } = useQuery({
		queryKey: ["cloud", "automation", "listOrgRuns", organizationId, id],
		enabled: Boolean(organizationId),
		queryFn: () => apiClient.automation.listOrgRuns.query({ automationId: id }),
		select: ({ runs }) =>
			runs
				.find((run) => run.chatSessionId === sessionId)
				?.automationName.trim(),
		staleTime: 30_000,
		retry: false,
	});
	return name || <Trans>Automation</Trans>;
}
