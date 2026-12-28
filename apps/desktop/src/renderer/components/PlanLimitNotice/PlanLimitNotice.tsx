import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { UpgradeButton } from "renderer/components/UpgradeButton";
import { useUpgradeAction } from "renderer/hooks/useUpgradeAction";

interface PlanLimitNoticeProps {
	/** What the plan allows, and any way to make room without upgrading. */
	children: ReactNode;
	onLeave?: () => void;
}

export function PlanLimitNotice({ children, onLeave }: PlanLimitNoticeProps) {
	const action = useUpgradeAction();
	return (
		<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md border border-border bg-muted/30 px-3 py-2.5">
			<p className="min-w-0 flex-1 basis-48 text-sm">
				{children}
				{action?.kind === "ask-owner" && (
					<>
						{" "}
						<Trans>Only an owner can change the plan.</Trans>
					</>
				)}
			</p>
			<UpgradeButton action={action} onLeave={onLeave} />
		</div>
	);
}
