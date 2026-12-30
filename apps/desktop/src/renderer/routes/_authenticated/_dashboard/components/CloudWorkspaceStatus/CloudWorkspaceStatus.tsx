import { useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { WaveSpinner } from "@superset/ui/atoms/WaveSpinner";
import { LuArchive, LuInfo } from "react-icons/lu";
import type { CloudWorkspaceRow } from "renderer/hooks/useCloudWorkspaces";
import { cloudRowDisplayState } from "renderer/routes/_authenticated/_dashboard/utils/cloudRowDisplayState";

interface CloudWorkspaceStatusProps {
	workspace: Pick<
		CloudWorkspaceRow,
		"status" | "failureReason" | "agentStatus" | "agentStatusAt"
	>;
	seenAt: number | undefined;
	now?: Date;
}

export function CloudWorkspaceStatus({
	workspace,
	seenAt,
	now,
}: CloudWorkspaceStatusProps) {
	const { t } = useLingui();
	const { formatAge } = useFormat();
	const { sandbox, agentStatus } = cloudRowDisplayState(workspace, { seenAt });

	if (sandbox?.status === "provisioning") {
		return (
			<span
				role="img"
				aria-label={t(sandbox.label)}
				className="flex text-muted-foreground"
			>
				<WaveSpinner />
			</span>
		);
	}
	if (sandbox?.status === "archived") {
		return (
			<LuArchive
				role="img"
				aria-label={t(sandbox.label)}
				className="size-3.5 text-muted-foreground"
			/>
		);
	}
	if (sandbox?.status === "failed") {
		return (
			<LuInfo
				role="img"
				aria-label={t(sandbox.label)}
				className="size-3.5 text-red-400"
			/>
		);
	}
	switch (agentStatus) {
		case "permission":
			return (
				<span
					role="img"
					aria-label={t({ message: "Waiting for your input" })}
					className="relative flex size-1.5"
				>
					<span className="absolute inset-0 animate-ping rounded-full bg-yellow-400 opacity-75 motion-reduce:hidden" />
					<span className="relative size-1.5 rounded-full bg-yellow-500" />
				</span>
			);
		case "failed":
			return (
				<LuInfo
					role="img"
					aria-label={t({ message: "Agent run failed" })}
					className="size-3.5 text-red-400"
				/>
			);
		case "working":
			return (
				<span
					role="img"
					aria-label={t({ message: "Agent is working" })}
					className="flex text-amber-500"
				>
					<WaveSpinner />
				</span>
			);
		case "review":
			return (
				<span
					role="img"
					aria-label={t({ message: "Agent finished" })}
					className="size-1.5 rounded-full bg-success"
				/>
			);
	}
	if (!workspace.agentStatusAt) return null;
	return (
		<span className="text-[11px] tabular-nums text-muted-foreground">
			{formatAge(workspace.agentStatusAt, now)}
		</span>
	);
}
