import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { LuMonitor } from "react-icons/lu";
import { WorkspaceProjectIcon } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceProjectIcon";
import { CloudGlyph } from "renderer/routes/_authenticated/components/CloudGlyph";

interface ArchivedWorkspaceRowViewProps {
	name: string;
	projectName: string | null;
	projectIconUrl: string | null;
	place: "this-device" | "other-device" | "cloud";
	placeLabel: string;
	timeLabel: ReactNode;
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
		"group flex min-h-11 items-center gap-3 border-b border-border/40 px-6 py-2 text-sm outline-none transition-colors duration-300",
		isBackAfterFailedRestore && "bg-amber-500/10",
	);

	const content = (
		<>
			<span className="flex min-w-0 flex-1 items-center gap-2">
				<span className="min-w-0 truncate font-medium text-foreground">
					{name}
				</span>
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
					"w-36 shrink-0 truncate text-right text-xs tabular-nums @max-lg:hidden",
					isDeletedSoon
						? "text-amber-600 dark:text-amber-400"
						: "text-muted-foreground",
				)}
			>
				{timeLabel}
			</span>

			<span className="flex shrink-0 items-center gap-1.5">
				{onDeleteForever ? (
					<Button
						type="button"
						variant="outline"
						size="sm"
						className="invisible h-7 shrink-0 px-2.5 text-xs text-muted-foreground hover:border-destructive/40 hover:text-destructive group-focus-within:visible group-hover:visible"
						onClick={(event) => {
							event.stopPropagation();
							onDeleteForever();
						}}
						onKeyDown={(event) => event.stopPropagation()}
					>
						<Trans>Delete forever</Trans>
					</Button>
				) : null}
				{restore ? (
					<Button
						type="button"
						variant="outline"
						size="sm"
						className="h-7 shrink-0 px-2.5 text-xs"
						disabled={restore.blockedReason !== undefined}
						title={restore.blockedReason}
						onClick={(event) => {
							event.stopPropagation();
							restore.onRestore();
						}}
						onKeyDown={(event) => event.stopPropagation()}
					>
						<Trans>Restore</Trans>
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
