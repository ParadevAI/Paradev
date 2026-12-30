import { useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { useNavigate } from "@tanstack/react-router";
import { memo, type ReactNode, useEffect, useState } from "react";
import { LuArchive, LuPin, LuPinOff } from "react-icons/lu";
import { useNow } from "renderer/hooks/useNow";
import { pullRequestRefFromUrl } from "renderer/lib/github/pullRequestRef";
import { navigateToWorkspace } from "renderer/routes/_authenticated/_dashboard/utils/workspace-navigation";
import { WorkspaceChecksDot } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceChecksDot";
import {
	type WorkspaceActions,
	WorkspaceContextMenu,
} from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceContextMenu";
import { WorkspaceDiffStats } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceDiffStats";
import { WorkspaceRowLayout } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceRowLayout";
import { WorkspaceStateGlyph } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceStateGlyph";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { hasLiveWorkspaceState } from "renderer/routes/_authenticated/_dashboard/workspaces/utils/hasLiveWorkspaceState";
import { workspaceActivityAt } from "renderer/routes/_authenticated/_dashboard/workspaces/utils/sortWorkspaces";
import { PRIcon } from "renderer/screens/main/components/PRIcon/PRIcon";
import { usePullRequestPaneIntent } from "renderer/stores/pull-request-pane-intent";

interface WorkspaceRowProps {
	workspace: AccessibleV2Workspace;
	isCurrentRoute: boolean;
}

const HOVER_ACTION_CLASS =
	"flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-foreground/10 hover:text-foreground disabled:pointer-events-none disabled:opacity-40";

function RowHoverAction({
	label,
	onClick,
	disabled = false,
	children,
}: {
	label: string;
	onClick: () => void;
	disabled?: boolean;
	children: ReactNode;
}) {
	return (
		<Tooltip delayDuration={300}>
			<TooltipTrigger asChild>
				<button
					type="button"
					disabled={disabled}
					onClick={onClick}
					aria-label={label}
					className={HOVER_ACTION_CLASS}
				>
					{children}
				</button>
			</TooltipTrigger>
			<TooltipContent side="top">{label}</TooltipContent>
		</Tooltip>
	);
}

// Memoized: filter/sort changes re-render the whole list, and at hundreds of
// rows (each carrying a context menu, marquee, and tooltips) that costs
// hundreds of ms per menu-checkbox toggle. Workspace object identities are
// stable across those changes, so unchanged rows must skip.
export const WorkspaceRow = memo(function WorkspaceRow({
	workspace,
	isCurrentRoute,
}: WorkspaceRowProps) {
	const now = useNow(60_000);
	const { formatDateTime, formatAge } = useFormat();

	const { t } = useLingui();
	const navigate = useNavigate();
	// The selected look appears on click, not once the route has changed: a
	// slow route transition otherwise reads as a click that did nothing.
	const [isOpening, setIsOpening] = useState(false);
	useEffect(() => {
		if (!isOpening) return;
		const timeout = setTimeout(() => setIsOpening(false), 2000);
		return () => clearTimeout(timeout);
	}, [isOpening]);

	const creatorLabel = workspace.isCreatedByCurrentUser
		? t({ message: "you" })
		: workspace.createdByName;

	// The visible age tracks activity (matches the sort); creation and
	// last-agent-event details live in the tooltip.
	const timeLabel = formatAge(workspaceActivityAt(workspace), now);
	const showsLiveState = hasLiveWorkspaceState(workspace);
	const createdAtLabel = formatDateTime(workspace.createdAt, undefined);
	const timeTitle = [
		creatorLabel
			? t({
					message: `Created ${createdAtLabel} by ${creatorLabel}`,
				})
			: t({
					message: `Created ${createdAtLabel}`,
				}),
		workspace.lastAgentEventAt
			? t({
					message: `Last agent activity ${formatDateTime(new Date(workspace.lastAgentEventAt), undefined)}`,
				})
			: null,
	]
		.filter(Boolean)
		.join("\n");

	const renderHoverActions = (actions: WorkspaceActions) => (
		<>
			{workspace.isInSidebar ? (
				actions.canRemoveFromSidebar && !isCurrentRoute ? (
					<RowHoverAction
						label={t({ message: "Hide from Sidebar" })}
						onClick={actions.removeFromSidebar}
					>
						<LuPinOff className="size-3.5" />
					</RowHoverAction>
				) : null
			) : (
				<RowHoverAction
					label={t({ message: "Show on Sidebar" })}
					onClick={actions.addToSidebar}
				>
					<LuPin className="size-3.5" />
				</RowHoverAction>
			)}
			{workspace.isCreatedByCurrentUser && (
				<RowHoverAction
					label={t({ message: "Archive workspace" })}
					onClick={actions.archive}
				>
					<LuArchive className="size-3.5" />
				</RowHoverAction>
			)}
		</>
	);

	return (
		<WorkspaceContextMenu workspace={workspace} isCurrentRoute={isCurrentRoute}>
			{(actions) => (
				<WorkspaceRowLayout
					workspace={workspace}
					aria-current={isCurrentRoute ? "page" : undefined}
					onActivate={() => {
						setIsOpening(true);
						actions.open();
					}}
					title={
						workspace.pr
							? t({
									message: `PR #${workspace.pr.prNumber} (${workspace.pr.state})`,
								})
							: undefined
					}
					className={cn(
						(isCurrentRoute || isOpening) &&
							"bg-muted hover:bg-muted focus-visible:bg-muted",
					)}
					status={
						showsLiveState ? (
							<WorkspaceStateGlyph workspace={workspace} />
						) : undefined
					}
					// Done and dead states recede so live work owns the contrast.
					muted={
						workspace.pr?.state === "merged" ||
						workspace.sandbox?.status === "failed"
					}
					timeLabel={timeLabel}
					timeTitle={timeTitle}
					hoverActions={renderHoverActions(actions)}
				>
					{workspace.pr ? (
						<button
							type="button"
							onClick={() => {
								if (!workspace.pr) return;
								// Opens the PR pane inside the workspace instead of GitHub.
								const ref = pullRequestRefFromUrl(workspace.pr.url);
								if (!ref) {
									window.open(workspace.pr.url, "_blank");
									return;
								}
								usePullRequestPaneIntent.getState().request({
									workspaceId: workspace.id,
									...ref,
								});
								void navigateToWorkspace(workspace.id, navigate);
							}}
							aria-label={t({
								message: `Pull request #${workspace.pr.prNumber}, ${workspace.pr.state}`,
							})}
							className="flex h-[18px] shrink-0 items-center gap-1 rounded-[6px] bg-foreground/[0.06] px-1.5 text-xs font-medium leading-4 tabular-nums text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
						>
							<PRIcon state={workspace.pr.state} className="size-3" />
							<span className="@max-2xl:hidden">#{workspace.pr.prNumber}</span>
							<WorkspaceChecksDot
								status={workspace.pr.checksStatus}
								checks={workspace.pr.checks}
							/>
						</button>
					) : null}

					<WorkspaceDiffStats
						workspace={workspace}
						className="flex shrink-0 items-center gap-1.5 text-[11px] tabular-nums leading-none @max-lg:hidden"
					/>
				</WorkspaceRowLayout>
			)}
		</WorkspaceContextMenu>
	);
});
