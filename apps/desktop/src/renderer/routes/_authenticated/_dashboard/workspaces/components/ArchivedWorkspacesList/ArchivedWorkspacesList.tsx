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
import { useWorkspacesFilterStore } from "../../stores/workspacesFilterStore";
import {
	WORKSPACE_ROW_HEIGHT,
	WORKSPACE_ROW_OVERSCAN,
} from "../WorkspaceRowLayout/constants";
import { ArchivedRetentionSetting } from "./components/ArchivedRetentionSetting";
import { ArchivedWorkspaceRow } from "./components/ArchivedWorkspaceRow";
import { ArchiveFilters } from "./components/ArchiveFilters";
import { DeleteArchivedWorkspacesButton } from "./components/DeleteArchivedWorkspacesButton";
import { archivedDeletesAt } from "./utils/archivedDeletesAt";
import {
	ALL_ARCHIVES,
	archiveResultsState,
	filterArchives,
} from "./utils/filterArchives";

interface ArchivedWorkspacesListProps {
	archivedWorkspaces: AccessibleV2Workspace[];
	searchQuery: string;
	isReady: boolean;
	cloudEnabled: boolean;
	cloudArchivesFailed: boolean;
	onRetryCloudArchives: () => void;
}

export function ArchivedWorkspacesList({
	archivedWorkspaces,
	searchQuery,
	isReady,
	cloudEnabled,
	cloudArchivesFailed,
	onRetryCloudArchives,
}: ArchivedWorkspacesListProps) {
	const setSearchQuery = useWorkspacesFilterStore(
		(state) => state.setSearchQuery,
	);
	const [filters, setFilters] = useState(ALL_ARCHIVES);
	const now = useNow(60_000).getTime();
	const hasFilters =
		filters.creator !== "all" ||
		filters.period !== "all" ||
		filters.host !== "all";
	const isFiltered = searchQuery.trim() !== "" || hasFilters;
	const { hours, overrides } = useArchivedWorkspaceRetention(useHostUrl(null));
	const rows = useMemo(
		() => filterArchives(archivedWorkspaces, filters, searchQuery, now),
		[archivedWorkspaces, filters, searchQuery, now],
	);

	const { showEmpty, showCount, showCloudError } = archiveResultsState(
		filters.host,
		isReady,
		cloudArchivesFailed,
		rows.length,
	);
	function clearFilters() {
		setFilters(ALL_ARCHIVES);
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
			<div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 max-h-[40vh] overflow-y-auto @max-md:px-3 border-b border-border/60 px-6 py-1">
				<div className="flex min-w-0 flex-wrap items-center gap-1.5">
					<ArchiveFilters
						cloudEnabled={cloudEnabled}
						showClear={!showEmpty}
						onClear={clearFilters}
						workspaces={archivedWorkspaces}
						value={filters}
						onChange={setFilters}
					/>
					{showCount ? (
						<span className="border-l pl-3 text-xs tabular-nums text-muted-foreground">
							<Plural value={rows.length} one="# result" other="# results" />
						</span>
					) : null}
				</div>
				<div className="ml-auto flex flex-wrap items-center justify-end gap-2">
					<ArchivedRetentionSetting />
					<DeleteArchivedWorkspacesButton workspaces={rows} className="-mr-2" />
				</div>
			</div>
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
										deletesAt={archivedDeletesAt(workspace, {
											hours,
											overrides,
										})}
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
