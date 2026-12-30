import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { CgLaptop } from "react-icons/cg";
import { LuGitBranch, LuMonitor } from "react-icons/lu";
import { useNow } from "renderer/hooks/useNow";
import { WorkspaceChecksDot } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceChecksDot";
import { WorkspaceDiffStats } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceDiffStats";
import { WorkspaceOwnerAvatar } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceOwnerAvatar";
import { WorkspaceProjectIcon } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceProjectIcon";
import { WorkspaceStateGlyph } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceStateGlyph";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { shouldShowWorkspaceBranch } from "renderer/routes/_authenticated/_dashboard/workspaces/utils/shouldShowWorkspaceBranch";
import { workspaceActivityAt } from "renderer/routes/_authenticated/_dashboard/workspaces/utils/sortWorkspaces";
import { CloudGlyph } from "renderer/routes/_authenticated/components/CloudGlyph";
import { PRIcon } from "renderer/screens/main/components/PRIcon/PRIcon";
import { getWorkspaceDisplayName } from "renderer/utils/getWorkspaceDisplayName";
import { branchRepeatsName } from "./utils/branchRepeatsName";
import { hasStateBeyondColumn } from "./utils/hasStateBeyondColumn";

const FACT_CLASS =
	"inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums leading-none text-muted-foreground";

export function BoardCardBody({
	workspace,
	showProject,
	onOpen,
	...triggerProps
}: {
	workspace: AccessibleV2Workspace;
	showProject: boolean;
	onOpen?: () => void;
	// ContextMenuTrigger asChild merges its handlers/ref in here; they must
	// reach the real <button> or right-click never opens the menu.
} & React.ComponentPropsWithRef<"button">) {
	const now = useNow(60_000);
	const { t } = useLingui();
	const asleepLabel =
		workspace.sandbox?.status === "asleep" ? t(workspace.sandbox.label) : null;
	const { formatCompactRelativeTime } = useFormat();
	const isDone = workspace.pr?.state === "merged";
	const isLocalWorkspace = workspace.type === "local";
	const hasBranch = shouldShowWorkspaceBranch(workspace);
	const showBranch = hasBranch && !branchRepeatsName(workspace);
	const name = getWorkspaceDisplayName(workspace);
	const nameTitle =
		hasBranch && !showBranch
			? `${name}\n${t({ message: `Branch: ${workspace.branch}` })}`
			: name;
	const timeLabel = formatCompactRelativeTime(
		workspaceActivityAt(workspace),
		now,
	);

	return (
		<button
			{...triggerProps}
			type="button"
			onClick={onOpen}
			className="w-full cursor-pointer rounded-lg border border-transparent bg-card px-3.5 py-3 text-left shadow-xs transition-colors hover:border-border hover:bg-accent/30"
		>
			<div className="mb-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
				{showProject && workspace.projectName && workspace.projectIconUrl ? (
					<WorkspaceProjectIcon
						projectName={workspace.projectName}
						iconUrl={workspace.projectIconUrl}
						size="sm"
						className="size-4 rounded-sm text-[9px]"
					/>
				) : null}
				{showProject ? (
					<span className="min-w-0 truncate">
						{workspace.projectName ?? <Trans>Session</Trans>}
					</span>
				) : null}
				{isLocalWorkspace ? (
					<Tooltip delayDuration={300}>
						<TooltipTrigger asChild>
							<span className="flex shrink-0 items-center">
								<CgLaptop
									className="size-3.5"
									aria-label={t({
										message: "Local workspace",
									})}
								/>
							</span>
						</TooltipTrigger>
						<TooltipContent side="top">
							<Trans>Local workspace</Trans>
						</TooltipContent>
					</Tooltip>
				) : null}
				{workspace.hostType === "cloud" ? (
					<span
						className="flex min-w-0 shrink items-center gap-1"
						title={asleepLabel ?? t({ message: "Cloud workspace" })}
					>
						<CloudGlyph
							className="size-3 shrink-0"
							state={asleepLabel ? "asleep" : "on"}
						/>
						<span className="truncate">{workspace.hostName}</span>
					</span>
				) : workspace.hostType === "remote-device" ? (
					<span className="flex min-w-0 shrink items-center gap-1">
						<LuMonitor className="size-3 shrink-0" />
						<span className="truncate">{workspace.hostName}</span>
					</span>
				) : null}
				<span className="ml-auto flex shrink-0 items-center gap-1.5">
					<WorkspaceOwnerAvatar workspace={workspace} />
					<span className="whitespace-nowrap tabular-nums">{timeLabel}</span>
				</span>
			</div>

			<div className="flex items-start gap-2">
				<p
					title={nameTitle}
					className={cn(
						"line-clamp-2 min-w-0 flex-1 wrap-anywhere text-[13px] font-medium leading-[18px]",
						// Done states recede so live work owns the contrast.
						isDone ? "text-muted-foreground" : "text-foreground",
					)}
				>
					{name}
				</p>
				{hasStateBeyondColumn(workspace) ? (
					<span className="flex h-[18px] shrink-0 items-center">
						<WorkspaceStateGlyph workspace={workspace} />
					</span>
				) : null}
			</div>

			{showBranch ? (
				<div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
					<LuGitBranch className="size-3 shrink-0" />
					<code className="min-w-0 truncate font-mono">{workspace.branch}</code>
				</div>
			) : null}

			<div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 empty:hidden">
				{workspace.pr ? (
					<span className={FACT_CLASS}>
						<PRIcon state={workspace.pr.state} className="size-3" />#
						{workspace.pr.prNumber}
						<WorkspaceChecksDot
							status={workspace.pr.checksStatus}
							checks={workspace.pr.checks}
						/>
					</span>
				) : null}
				<WorkspaceDiffStats workspace={workspace} className={FACT_CLASS} />
			</div>
		</button>
	);
}
