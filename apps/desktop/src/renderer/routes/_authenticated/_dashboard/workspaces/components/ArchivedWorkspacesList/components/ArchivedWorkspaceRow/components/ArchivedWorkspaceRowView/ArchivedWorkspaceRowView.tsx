import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import type { ComponentPropsWithRef } from "react";
import { LuArchiveRestore, LuTrash2 } from "react-icons/lu";
import type { ArchiveCleanupReason } from "renderer/hooks/host-service/useArchivedWorkspaceRetention";
import {
	type WorkspaceRowData,
	WorkspaceRowLayout,
} from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceRowLayout";

import { ArchiveCleanupNotice } from "./components/ArchiveCleanupNotice";

interface ArchivedWorkspaceRowViewProps {
	workspace: WorkspaceRowData;
	archivedAtLabel: string;
	retentionLabel?: string | null;
	cleanupReason?: ArchiveCleanupReason;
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
	workspace,
	archivedAtLabel,
	retentionLabel,
	cleanupReason,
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

	return (
		<WorkspaceRowLayout
			{...contextMenuTriggerProps}
			workspace={workspace}
			data-archived-row={onRowClick ? true : undefined}
			onActivate={
				onRowClick
					? (event) => {
							const row = event.currentTarget;
							const next =
								event.type === "keydown"
									? (neighbourRow(row, 1) ?? neighbourRow(row, -1))
									: undefined;
							onRowClick();
							next?.focus();
						}
					: undefined
			}
			onKeyDown={(event) => {
				if (event.key === "ArrowDown" || event.key === "ArrowUp") {
					event.preventDefault();
					neighbourRow(
						event.currentTarget,
						event.key === "ArrowDown" ? 1 : -1,
					)?.focus();
				}
			}}
			className={cn(
				"duration-300",
				isBackAfterFailedRestore && "bg-amber-500/10",
			)}
			timeLabel={timeLabel}
			timeTitle={archivedAtLabel}
			timeClassName={
				isDeletedSoon
					? "@max-lg:text-amber-600 @max-lg:dark:text-amber-400"
					: undefined
			}
			actions={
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
								onClick={onDeleteForever}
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
							onClick={restore.onRestore}
						>
							<LuArchiveRestore aria-hidden className="size-3.5 @lg:hidden" />
							<span className="@max-lg:sr-only">
								<Trans>Restore</Trans>
							</span>
						</Button>
					) : null}
				</span>
			}
		>
			{cleanupReason ? (
				<ArchiveCleanupNotice reason={cleanupReason} />
			) : retentionLabel ? (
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
		</WorkspaceRowLayout>
	);
}
