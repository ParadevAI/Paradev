import { Trans } from "@lingui/react/macro";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

export function AutomationName({ id }: { id: string }) {
	const { data: name } = cloudTrpc.automation.get.useQuery(
		{ id },
		{ retry: false, select: (automation) => automation.name.trim() },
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
