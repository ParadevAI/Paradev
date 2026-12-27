import { Plural, Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@superset/ui/empty";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useRef, useState } from "react";
import { LuArchive, LuSearchX } from "react-icons/lu";
import { useArchivedWorkspaceRetention } from "renderer/hooks/host-service/useArchivedWorkspaceRetention";
import { useHostUrl } from "renderer/hooks/host-service/useHostTargetUrl";
import { useNow } from "renderer/hooks/useNow";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { ArchivedRetentionSetting } from "renderer/routes/_authenticated/components/ArchivedRetentionSetting";
import { archivedDeletesAt } from "renderer/routes/_authenticated/components/ArchivedRetentionSetting/utils/archivedDeletesAt";
import { useCurrentViewFilters } from "../../hooks/useCurrentViewFilters";
import {
	EMPTY_VIEW_FILTERS,
	sameViewFilters,
	useWorkspacesFilterStore,
} from "../../stores/workspacesFilterStore";
import {
	type ArchivePeriod,
	archiveResultsState,
	filterArchives,
} from "../../utils/filterArchives";
import {
	V2WorkspacesFilterBar,
	type WorkspaceFilterOptions,
} from "../V2WorkspacesFilterBar";
import {
	WORKSPACE_ROW_HEIGHT,
	WORKSPACE_ROW_OVERSCAN,
} from "../WorkspaceRowLayout/constants";
import { ArchivedWorkspaceRow } from "./components/ArchivedWorkspaceRow";
import { DeleteArchivedWorkspacesButton } from "./components/DeleteArchivedWorkspacesButton";

interface ArchivedWorkspacesListProps {
	archivedWorkspaces: AccessibleV2Workspace[];
	searchQuery: string;
	isReady: boolean;
	filterOptions: WorkspaceFilterOptions;
	cloudArchivesFailed: boolean;
	onRetryCloudArchives: () => void;
}

export function ArchivedWorkspacesList({
	archivedWorkspaces,
	searchQuery,
	isReady,
	filterOptions,
	cloudArchivesFailed,
	onRetryCloudArchives,
}: ArchivedWorkspacesListProps) {
	const setSearchQuery = useWorkspacesFilterStore(
		(state) => state.setSearchQuery,
	);
	const resetToView = useWorkspacesFilterStore((state) => state.resetToView);
	const filters = useCurrentViewFilters();
	const searchPending = useWorkspacesFilterStore(
		(state) => state.searchQuery !== searchQuery,
	);
	const [period, setPeriod] = useState<ArchivePeriod>("all");
	const now = useNow(60_000).getTime();
	const hasFilters =
		period !== "all" || !sameViewFilters(filters, EMPTY_VIEW_FILTERS);
	const isFiltered = searchQuery.trim() !== "" || hasFilters;
	const hostUrl = useHostUrl(null);
	const retention = useArchivedWorkspaceRetention(hostUrl, {
		watchCleanup: true,
	});
	const { hours, overrides, skipped } = retention;
	const skippedById = useMemo(
		() => new Map(skipped?.map((row) => [row.id, row])),
		[skipped],
	);
	const rows = useMemo(
		() => filterArchives(archivedWorkspaces, period, now),
		[archivedWorkspaces, period, now],
	);

	const { showEmpty, showCount, showCloudError } = archiveResultsState(
		filters.whereFilter,
		isReady,
		cloudArchivesFailed,
		rows.length,
	);
	function clearFilters() {
		resetToView();
		setPeriod("all");
		setSearchQuery("");
	}

	const scrollRef = useRef<HTMLDivElement>(null);
	const virtualizer = useVirtualizer({
		count: rows.length,
		getScrollElement: () => scrollRef.current,
		estimateSize: () => WORKSPACE_ROW_HEIGHT,
		getItemKey: (index) => rows[index]?.id ?? index,
		overscan: WORKSPACE_ROW_OVERSCAN,
	});

	return (
		<div className="@container flex min-h-0 flex-1 flex-col">
			<V2WorkspacesFilterBar
				{...filterOptions}
				archive={{
					period,
					onPeriodChange: setPeriod,
					onClear: clearFilters,
					controls: (
						<>
							{showCount && (
								<span className="border-l pl-3 text-xs tabular-nums text-muted-foreground">
									<Plural
										value={rows.length}
										one="# result"
										other="# results"
									/>
								</span>
							)}
							<div className="ml-auto flex flex-wrap items-center justify-end gap-2">
								{retention.supported && (
									<>
										<span className="text-[11px] text-muted-foreground">
											<Trans>
												Delete my archived workspaces on this device
											</Trans>
										</span>
										<ArchivedRetentionSetting
											key={JSON.stringify([hostUrl, retention.userId])}
											retention={retention}
											triggerClassName="h-7! w-auto gap-1.5 px-2 text-xs"
										/>
									</>
								)}
								<DeleteArchivedWorkspacesButton
									workspaces={rows}
									disabled={searchPending}
									className="-mr-2"
								/>
							</div>
						</>
					),
				}}
			/>
			{showCloudError ? (
				<div className="flex min-h-9 py-1 shrink-0 items-center gap-2 border-b border-border/60 px-6 text-[11px] text-muted-foreground">
					<Trans>Couldn't load archived cloud workspaces.</Trans>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						className="h-6 px-2 text-[11px]"
						onClick={onRetryCloudArchives}
					>
						<Trans>Retry</Trans>
					</Button>
				</div>
			) : null}
			{rows.length > 0 ? (
				<div
					ref={scrollRef}
					data-archived-rows
					className="@container min-h-0 flex-1 overflow-y-auto"
				>
					<div
						className="relative w-full"
						style={{ height: virtualizer.getTotalSize() }}
					>
						{virtualizer.getVirtualItems().map((virtualItem) => {
							const workspace = rows[virtualItem.index];
							if (!workspace) return null;
							const isMine =
								workspace.isCreatedByCurrentUser &&
								workspace.hostType === "local-device";
							const skip = isMine ? skippedById.get(workspace.id) : undefined;
							return (
								<div
									key={virtualItem.key}
									data-index={virtualItem.index}
									ref={virtualizer.measureElement}
									className="absolute left-0 top-0 w-full"
									style={{ transform: `translateY(${virtualItem.start}px)` }}
								>
									<ArchivedWorkspaceRow
										workspace={workspace}
										now={now}
										cleanupReason={
											skip?.archivedAt === workspace.archivedAt
												? skip?.reason
												: undefined
										}
										deletesAt={
											isMine
												? archivedDeletesAt(workspace, { hours, overrides })
												: null
										}
									/>
								</div>
							);
						})}
					</div>
				</div>
			) : showEmpty ? (
				<Empty className="min-h-0 flex-1 overflow-y-auto border-0">
					<EmptyHeader>
						<EmptyMedia
							variant="icon"
							className="size-14 [&_svg:not([class*='size-'])]:size-7"
						>
							{isFiltered ? <LuSearchX /> : <LuArchive />}
						</EmptyMedia>
						<EmptyTitle>
							{hasFilters ? (
								<Trans>No workspaces match your filters</Trans>
							) : isFiltered ? (
								<Trans>No workspaces match your search</Trans>
							) : (
								<Trans>Nothing archived</Trans>
							)}
						</EmptyTitle>
						{isFiltered ? null : (
							<EmptyDescription>
								<Trans>
									Workspaces you archive stay here until they are deleted.
								</Trans>
							</EmptyDescription>
						)}
					</EmptyHeader>
					{isFiltered && (
						<Button size="sm" variant="outline" onClick={clearFilters}>
							<Trans>Clear filters</Trans>
						</Button>
					)}
				</Empty>
			) : (
				<div className="min-h-0 flex-1" />
			)}
		</div>
	);
}
