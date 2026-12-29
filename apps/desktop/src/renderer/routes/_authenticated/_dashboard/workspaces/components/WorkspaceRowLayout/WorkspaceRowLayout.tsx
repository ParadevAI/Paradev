import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type {
	ComponentPropsWithRef,
	KeyboardEvent,
	MouseEvent,
	ReactNode,
} from "react";
import { LuMonitor, LuMonitorOff } from "react-icons/lu";
import { MarqueeText } from "renderer/components/MarqueeText";
import { useFocusVisible } from "renderer/hooks/useFocusVisible";
import { CloudGlyph } from "renderer/routes/_authenticated/components/CloudGlyph";
import { getWorkspaceDisplayName } from "renderer/utils/getWorkspaceDisplayName";
import type { AccessibleV2Workspace } from "../../hooks/useAccessibleWorkspaces";
import { shouldShowWorkspaceBranch } from "../../utils/shouldShowWorkspaceBranch";
import { WorkspaceOwnerAvatar } from "../WorkspaceOwnerAvatar";
import { WorkspaceProjectIcon } from "../WorkspaceProjectIcon";
import { WORKSPACE_ROW_HEIGHT } from "./constants";

export type WorkspaceRowData = Pick<
	AccessibleV2Workspace,
	| "type"
	| "name"
	| "branch"
	| "createdByName"
	| "createdByImage"
	| "isCreatedByCurrentUser"
	| "projectName"
	| "projectIconUrl"
	| "hostType"
	| "hostName"
	| "hostIsOnline"
	| "sandbox"
>;

interface WorkspaceRowLayoutProps
	extends Omit<ComponentPropsWithRef<"div">, "onClick" | "role" | "tabIndex"> {
	workspace: WorkspaceRowData;
	status?: ReactNode;
	muted?: boolean;
	timeLabel: string;
	timeTitle: string;
	timeClassName?: string;
	hoverActions?: ReactNode;
	actions?: ReactNode;
	onActivate?: (
		event: MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>,
	) => void;
}

export function WorkspaceRowLayout({
	workspace,
	status,
	muted,
	children,
	timeLabel,
	timeTitle,
	timeClassName,
	hoverActions,
	actions,
	onActivate,
	onKeyDown,
	className,
	title,
	style,
	...triggerProps
}: WorkspaceRowLayoutProps) {
	const { t } = useLingui();
	// Drives the name’s hover-reveal for keyboard users: the row, not the name span, is tabbable.
	const { isFocusVisible, onFocus, onBlur } = useFocusVisible();
	const name = getWorkspaceDisplayName(workspace);
	// The branch stays one hover away rather than taking a slot of its own.
	const branchLabel = shouldShowWorkspaceBranch(workspace)
		? t({ message: `Branch: ${workspace.branch}` })
		: null;
	const project = workspace.projectName ?? t({ message: "Session" });
	const isCloud = workspace.hostType === "cloud";
	// This device cannot be offline from its own point of view, whatever presence says.
	const offline =
		workspace.hostType === "remote-device" && !workspace.hostIsOnline;
	const asleepLabel =
		workspace.sandbox?.status === "asleep" ? t(workspace.sandbox.label) : null;
	const whereLabel = isCloud
		? (asleepLabel ?? t({ message: "Cloud workspace" }))
		: offline
			? t({ message: `${workspace.hostName}: device offline` })
			: workspace.hostName;

	// Rows contain action buttons, so the row itself cannot be a native button.
	const activation = onActivate
		? {
				role: "button",
				tabIndex: 0,
				onFocus,
				onBlur,
				onClick: (event: MouseEvent<HTMLDivElement>) => {
					if (
						event.target instanceof Element &&
						event.target.closest("button, a")
					)
						return;
					onActivate(event);
				},
				onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
					if (event.target !== event.currentTarget) return;
					onKeyDown?.(event);
					if (
						!event.defaultPrevented &&
						(event.key === "Enter" || event.key === " ")
					) {
						event.preventDefault();
						onActivate(event);
					}
				},
			}
		: undefined;
	return (
		<div
			{...triggerProps}
			{...activation}
			title={[title, branchLabel].filter(Boolean).join("\n") || undefined}
			style={{ ...style, minHeight: WORKSPACE_ROW_HEIGHT }}
			className={cn(
				"group flex items-center gap-3 border-b border-border/40 px-6 text-sm outline-none transition-colors @max-md:gap-1.5 @max-md:px-3",
				onActivate &&
					"cursor-pointer hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset",
				className,
			)}
		>
			{status ?? <span aria-hidden className="size-4 shrink-0" />}
			<span className="flex min-w-0 flex-1 items-center gap-2">
				<MarqueeText
					title={branchLabel ? `${name}\n${branchLabel}` : name}
					forceActive={isFocusVisible}
					className={cn(
						"min-w-0 font-medium",
						muted ? "text-muted-foreground" : "text-foreground",
					)}
				>
					{name}
				</MarqueeText>
				<WorkspaceOwnerAvatar workspace={workspace} />
				{workspace.hostType !== "local-device" && (
					<span
						title={whereLabel}
						className={cn(
							"flex shrink-0 items-center text-muted-foreground/70",
							offline && "text-muted-foreground/50",
						)}
					>
						{isCloud ? (
							<CloudGlyph
								className="size-3.5"
								state={asleepLabel ? "asleep" : "on"}
							/>
						) : offline ? (
							<LuMonitorOff className="size-3.5" />
						) : (
							<LuMonitor className="size-3.5" />
						)}
						<span className="sr-only">{whereLabel}</span>
					</span>
				)}
			</span>
			{children}
			<span
				className="flex w-32 shrink-0 items-center gap-1.5 text-xs text-muted-foreground @max-3xl:hidden"
				title={project}
			>
				<WorkspaceProjectIcon
					projectName={project}
					iconUrl={workspace.projectIconUrl}
					size="sm"
					className="size-4 rounded-sm text-[9px]"
				/>
				<span className="min-w-0 truncate">{project}</span>
			</span>
			<span className="grid w-[3.25rem] shrink-0 items-center justify-items-end [&>*]:col-start-1 [&>*]:row-start-1">
				<span
					className={cn(
						"w-full truncate text-right text-xs tabular-nums text-muted-foreground",
						hoverActions &&
							"group-hover:invisible group-focus-within:invisible",
						offline && "text-muted-foreground/60",
						timeClassName,
					)}
					title={timeTitle}
				>
					<span aria-hidden>{timeLabel}</span>
					<span className="sr-only">{timeTitle}</span>
				</span>
				{hoverActions && (
					<span className="hidden items-center gap-1 group-hover:flex group-focus-within:flex">
						{hoverActions}
					</span>
				)}
			</span>
			{actions}
		</div>
	);
}
