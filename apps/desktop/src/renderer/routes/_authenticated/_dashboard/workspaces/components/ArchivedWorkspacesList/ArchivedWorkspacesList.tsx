import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@superset/ui/empty";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useRef } from "react";
import { LuArchive, LuSearchX } from "react-icons/lu";
import { useArchivedWorkspaceRetention } from "renderer/hooks/host-service/useArchivedWorkspaceRetention";
import { useHostUrl } from "renderer/hooks/host-service/useHostTargetUrl";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { useWorkspacesFilterStore } from "renderer/routes/_authenticated/_dashboard/workspaces/stores/workspacesFilterStore";
import { ArchivedRetentionSetting } from "./components/ArchivedRetentionSetting";
import { ArchivedWorkspaceRow } from "./components/ArchivedWorkspaceRow";
import { DeleteArchivedWorkspacesButton } from "./components/DeleteArchivedWorkspacesButton";
import { archivedDeletesAt } from "./utils/archivedDeletesAt";

interface ArchivedWorkspacesListProps {
	archivedWorkspaces: AccessibleV2Workspace[];
	isReady: boolean;
	cloudArchivesFailed: boolean;
	onRetryCloudArchives: () => void;
}

const ESTIMATED_ROW_HEIGHT = 45;
const OVERSCAN = 8;

export function ArchivedWorkspacesList({
	archivedWorkspaces,
	isReady,
	cloudArchivesFailed,
	onRetryCloudArchives,
}: ArchivedWorkspacesListProps) {
	const hasSearch = useWorkspacesFilterStore(
		(state) => state.searchQuery.trim() !== "",
	);
	const { hours, overrides } = useArchivedWorkspaceRetention(useHostUrl(null));

	const rows = useMemo(
		() =>
			[...archivedWorkspaces].sort(
				(a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0),
			),
		[archivedWorkspaces],
	);

	const scrollRef = useRef<HTMLDivElement>(null);
	const virtualizer = useVirtualizer({
		count: rows.length,
		getScrollElement: () => scrollRef.current,
		estimateSize: () => ESTIMATED_ROW_HEIGHT,
		getItemKey: (index) => rows[index]?.id ?? index,
		overscan: OVERSCAN,
	});

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="flex h-9 shrink-0 items-center gap-2 border-b border-border/60 px-6">
				<ArchivedRetentionSetting />
				<span className="flex-1" />
				<DeleteArchivedWorkspacesButton workspaces={rows} className="-mr-2" />
			</div>
			{cloudArchivesFailed ? (
				<div className="flex h-9 shrink-0 items-center gap-2 border-b border-border/60 px-6 text-[11px] text-muted-foreground">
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
			) : isReady ? (
				<Empty className="flex-1 border-0">
					<EmptyHeader>
						<EmptyMedia
							variant="icon"
							className="size-14 [&_svg:not([class*='size-'])]:size-7"
						>
							{hasSearch ? <LuSearchX /> : <LuArchive />}
						</EmptyMedia>
						<EmptyTitle>
							{hasSearch ? (
								<Trans>No workspaces match your search</Trans>
							) : (
								<Trans>Nothing archived</Trans>
							)}
						</EmptyTitle>
						{hasSearch ? null : (
							<EmptyDescription>
								<Trans>
									Workspaces you archive stay here until they are deleted.
								</Trans>
							</EmptyDescription>
						)}
					</EmptyHeader>
				</Empty>
			) : (
				<div className="min-h-0 flex-1" />
			)}
		</div>
	);
}
