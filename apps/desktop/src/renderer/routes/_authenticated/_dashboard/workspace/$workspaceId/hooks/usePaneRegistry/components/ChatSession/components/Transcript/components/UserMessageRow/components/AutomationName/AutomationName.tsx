import { Trans } from "@lingui/react/macro";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

export function AutomationName({
	id,
	sessionId,
}: {
	id: string;
	sessionId: string;
}) {
	const { data: name } = cloudTrpc.automation.listOrgRuns.useQuery(
		{ automationId: id },
		{
			retry: false,
			select: ({ runs }) =>
				runs
					.find((run) => run.chatSessionId === sessionId)
					?.automationName.trim(),
		},
	);
	if (!name) return <Trans>Automation</Trans>;
	return (
		<>
			<span className="sr-only">
				<Trans>Automation</Trans>
			</span>
			<span className="min-w-0 truncate" title={name}>
				{name}
			</span>
		</>
	);
}
