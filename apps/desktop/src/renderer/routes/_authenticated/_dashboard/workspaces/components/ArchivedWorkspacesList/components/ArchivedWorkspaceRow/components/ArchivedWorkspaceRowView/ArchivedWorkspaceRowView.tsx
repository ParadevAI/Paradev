import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import type { ComponentPropsWithRef } from "react";
import { LuArchiveRestore, LuMonitor, LuTrash2 } from "react-icons/lu";
import { MarqueeText } from "renderer/components/MarqueeText";
import { WorkspaceOwnerAvatar } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceOwnerAvatar";
import { WorkspaceProjectIcon } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceProjectIcon";
import { CloudGlyph } from "renderer/routes/_authenticated/components/CloudGlyph";

interface ArchivedWorkspaceRowViewProps {
	name: string;
	owner: ComponentPropsWithRef<typeof WorkspaceOwnerAvatar>["workspace"];
	branchLabel?: string;
	archivedAtLabel: string;
	retentionLabel?: string | null;
	projectName: string | null;
	projectIconUrl: string | null;
	place: "this-device" | "other-device" | "cloud";
	placeLabel: string;
	timeLabel: string;
	isDeletedSoon?: boolean;
	isBackAfterFailedRestore?: boolean;
	/** Absent for a workspace that cannot be restored from here. */
	restore?: {
		/** Set while the restore cannot run, with the reason. */
		blockedReason?: string;
		onRestore: () => void;
	};
	/** Opens the delete confirmation. Absent when the workspace cannot be deleted from here. */
	onDeleteForever?: () => void;
	/** Absent when a click on the row itself does nothing. */
	onRowClick?: () => void;
}

function neighbourRow(
	row: HTMLElement,
	offset: 1 | -1,
): HTMLElement | undefined {
	const rows = Array.from(
		row
			.closest("[data-archived-rows]")
			?.querySelectorAll<HTMLElement>("[data-archived-row]") ?? [],
	);
	return rows[rows.indexOf(row) + offset];
}

export function ArchivedWorkspaceRowView({
	name,
	owner,
	branchLabel,
	archivedAtLabel,
	retentionLabel,
	projectName,
	projectIconUrl,
	place,
	placeLabel,
	timeLabel,
	isDeletedSoon = false,
	isBackAfterFailedRestore = false,
	restore,
	onDeleteForever,
	onRowClick,
	...contextMenuTriggerProps
}: ArchivedWorkspaceRowViewProps &
	Omit<
		ComponentPropsWithRef<"div">,
		"children" | "className" | "onClick" | "onKeyDown" | "role" | "tabIndex"
	>) {
	const { t } = useLingui();
	const project = projectName ?? t({ message: "Session" });
	const rowClass = cn(
		"group flex items-center gap-3 @max-md:gap-1.5 @max-md:px-3 border-b border-border/40 px-6 py-2 text-sm outline-none transition-colors duration-300",
		isBackAfterFailedRestore && "bg-amber-500/10",
	);

	const content = (
		<>
			<span aria-hidden className="size-4 shrink-0" />
			<span className="flex min-w-0 flex-1 items-center gap-2">
				<MarqueeText
					title={branchLabel ? `${name}\n${branchLabel}` : name}
					className="min-w-0 font-medium text-foreground"
				>
					{name}
				</MarqueeText>
				<WorkspaceOwnerAvatar workspace={owner} />
				{place !== "this-device" ? (
					<span
						title={placeLabel}
						className="flex shrink-0 items-center text-muted-foreground/70"
					>
						{place === "cloud" ? (
							<CloudGlyph className="size-3.5" />
						) : (
							<LuMonitor className="size-3.5" strokeWidth={2} />
						)}
						<span className="sr-only">{placeLabel}</span>
					</span>
				) : null}
			</span>
			{retentionLabel ? (
				<span
					title={retentionLabel}
					className={cn(
						"max-w-36 shrink-0 truncate text-xs tabular-nums @max-lg:hidden",
						isDeletedSoon
							? "text-amber-600 dark:text-amber-400"
							: "text-muted-foreground",
					)}
				>
					{retentionLabel}
				</span>
			) : null}
			<span
				className="flex w-32 shrink-0 items-center gap-1.5 text-xs text-muted-foreground @max-3xl:hidden"
				title={project}
			>
				<WorkspaceProjectIcon
					projectName={project}
					iconUrl={projectIconUrl}
					size="sm"
					className="size-4 rounded-sm text-[9px]"
				/>
				<span className="min-w-0 truncate">{project}</span>
			</span>

			<span
				className={cn(
					"w-[3.25rem] shrink-0 truncate text-right text-xs tabular-nums text-muted-foreground",
					isDeletedSoon && "@max-lg:text-amber-600 @max-lg:dark:text-amber-400",
				)}
				title={archivedAtLabel}
			>
				<span aria-hidden>{timeLabel}</span>
				<span className="sr-only">{archivedAtLabel}</span>
			</span>

			<span
				className="flex shrink-0 items-center gap-1.5"
				title={restore?.blockedReason}
			>
				<span className="size-7">
					{onDeleteForever ? (
						<Button
							type="button"
							variant="ghost"
							size="icon"
							aria-label={t({ message: "Delete forever" })}
							title={t({ message: "Delete forever" })}
							className={cn(
								"size-7 text-muted-foreground hover:text-destructive",
								onRowClick
									? "invisible group-focus-within:visible group-hover:visible"
									: "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100",
							)}
							onClick={(event) => {
								event.stopPropagation();
								onDeleteForever();
							}}
							onKeyDown={(event) => event.stopPropagation()}
						>
							<LuTrash2 className="size-3.5" />
						</Button>
					) : null}
				</span>
				{restore ? (
					<Button
						type="button"
						variant="outline"
						size="sm"
						className="h-7 shrink-0 px-2.5 text-xs @max-lg:size-7 @max-lg:p-0"
						disabled={restore.blockedReason !== undefined}
						title={restore.blockedReason ?? t({ message: "Restore" })}
						onClick={(event) => {
							event.stopPropagation();
							restore.onRestore();
						}}
						onKeyDown={(event) => event.stopPropagation()}
					>
						<LuArchiveRestore aria-hidden className="size-3.5 @lg:hidden" />
						<span className="@max-lg:sr-only">
							<Trans>Restore</Trans>
						</span>
					</Button>
				) : null}
			</span>
		</>
	);

	if (!onRowClick) {
		return (
			<div {...contextMenuTriggerProps} className={rowClass}>
				{content}
			</div>
		);
	}
	const restoreAndKeepFocus = (row: HTMLElement) => {
		const next = neighbourRow(row, 1) ?? neighbourRow(row, -1);
		onRowClick();
		next?.focus();
	};
	return (
		// biome-ignore lint/a11y/useSemanticElements: The row contains a nested button, so it cannot be a native button.
		<div
			{...contextMenuTriggerProps}
			role="button"
			tabIndex={0}
			data-archived-row
			onClick={onRowClick}
			onKeyDown={(event) => {
				if (event.target !== event.currentTarget) return;
				if (event.key === "ArrowDown" || event.key === "ArrowUp") {
					event.preventDefault();
					neighbourRow(
						event.currentTarget,
						event.key === "ArrowDown" ? 1 : -1,
					)?.focus();
				}
				if (event.key === "Enter" || event.key === " ") {
					event.preventDefault();
					restoreAndKeepFocus(event.currentTarget);
				}
			}}
			className={cn(
				rowClass,
				"cursor-pointer hover:bg-accent/50 focus-visible:bg-accent/50",
				"focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset",
			)}
		>
			{content}
		</div>
	);
}
