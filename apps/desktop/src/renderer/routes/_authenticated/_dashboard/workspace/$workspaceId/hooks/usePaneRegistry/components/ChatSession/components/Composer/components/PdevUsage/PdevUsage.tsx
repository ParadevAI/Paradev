import { useAccountUsage } from "../../../../../../hooks/useAccountUsage";
import { PdevUsageContent } from "./components/PdevUsageContent";

export function PdevUsage({
	workspaceId,
	terminalId,
}: {
	workspaceId: string;
	terminalId: string;
}) {
	const { account, now, pdevSession } = useAccountUsage(
		workspaceId,
		terminalId,
	);
	if (account?.agent !== "pdev") return null;
	return (
		<PdevUsageContent
			costUsd={pdevSession?.costUsd ?? null}
			now={now}
			windows={account.windows}
		/>
	);
}
