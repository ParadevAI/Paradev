import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { MouseEventHandler } from "react";
import type { WorkspaceRunStatus } from "renderer/hooks/host-workspaces/useHostWorkspaces";
import { useSharedNow } from "renderer/hooks/useSharedNow";
import type { DashboardSidebarWorkspaceIndentation } from "../../../../../../types";
import {
	describeWorkspaceRunStatus,
	type WorkspaceRunStatusTone,
} from "./utils/describeWorkspaceRunStatus";

const TICK_MS = 30_000;

const TONE_CLASS_NAMES: Record<WorkspaceRunStatusTone, string> = {
	muted: "text-muted-foreground",
	"due-soon": "text-amber-600 dark:text-amber-400",
	overdue: "text-red-600 dark:text-red-400",
};

interface DashboardSidebarWorkspaceRunStatusProps {
	runStatus: WorkspaceRunStatus;
	indentation: DashboardSidebarWorkspaceIndentation;
	/** Invoked when the line is clicked, like a click on the row. */
	onClick?: MouseEventHandler<HTMLDivElement>;
}

/** The run status an agent reported, as a line under the workspace name. */
export function DashboardSidebarWorkspaceRunStatus({
	runStatus,
	indentation,
	onClick,
}: DashboardSidebarWorkspaceRunStatusProps) {
	const { t } = useLingui();
	const now = useSharedNow(TICK_MS);
	const { elapsed, checked, due, tone } = describeWorkspaceRunStatus(
		runStatus,
		now,
	);
	const dueText = due?.text;
	const parts = [
		elapsed,
		checked === null ? null : t({ message: `checked ${checked}` }),
		due === null
			? null
			: due.state === "overdue"
				? t({ message: `${dueText} overdue` })
				: t({ message: `due ${dueText}` }),
	].filter((part) => part !== null);

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: a click mirrors the row click; keyboard activation lives on the row button
		// biome-ignore lint/a11y/useKeyWithClickEvents: keyboard activation lives on the workspace row button
		<div
			className={cn(
				"-mt-1 truncate pr-2 pb-1 text-[11px] leading-4 tabular-nums",
				indentation === "top-level"
					? "pl-8"
					: indentation === "grouped"
						? "pl-16"
						: "pl-12",
				TONE_CLASS_NAMES[tone],
				onClick && "cursor-pointer",
			)}
			onClick={onClick}
		>
			{parts.join(" · ")}
		</div>
	);
}
