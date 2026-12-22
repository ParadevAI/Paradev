import { Trans } from "@lingui/react/macro";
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
import { ArchivedWorkspaceRetentionSelect } from "renderer/routes/_authenticated/components/ArchivedWorkspaceRetentionSelect";
import { ArchivedWorkspaceRow } from "./components/ArchivedWorkspaceRow";
import { DeleteArchivedWorkspacesButton } from "./components/DeleteArchivedWorkspacesButton";
import { archivedDeletesAt } from "./utils/archivedDeletesAt";

interface ArchivedWorkspacesListProps {
	/** Archived rows only. */
	workspaces: AccessibleV2Workspace[];
	isReady: boolean;
}

const ESTIMATED_ROW_HEIGHT = 45;
const OVERSCAN = 8;

export function ArchivedWorkspacesList({
	workspaces,
	isReady,
}: ArchivedWorkspacesListProps) {
	const hasSearch = useWorkspacesFilterStore(
		(state) => state.searchQuery.trim() !== "",
	);
	const localHostUrl = useHostUrl(null);
	const retention = useArchivedWorkspaceRetention(localHostUrl);
	const { hours, overrides } = retention;

	const rows = useMemo(
		() =>
			[...workspaces].sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0)),
		[workspaces],
	);

	const scrollRef = useRef<HTMLDivElement>(null);
	const virtualizer = useVirtualizer({
		count: rows.length,
		getScrollElement: () => scrollRef.current,
		estimateSize: () => ESTIMATED_ROW_HEIGHT,
		getItemKey: (index) => rows[index]?.id ?? index,
		overscan: OVERSCAN,
	});

	if (rows.length === 0) {
		// A host that hasn't answered yet must not read as empty (cache-first rule).
		if (!isReady) return <div className="min-h-0 flex-1" />;
		return (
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
		);
	}

	const hasDeviceArchive = rows.some(
		(workspace) => workspace.hostType !== "cloud",
	);

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			{hasDeviceArchive ? (
				<div className="flex h-9 shrink-0 items-center gap-2 border-b border-border/60 px-6">
					<span className="text-[11px] text-muted-foreground">
						<Trans>Delete archived workspaces</Trans>
					</span>
					{retention.supported ? (
						<ArchivedWorkspaceRetentionSelect
							value={retention.hours}
							hasPreviousDefaults={!!retention.overrides?.length}
							supportsHours={retention.supportsHours}
							disabled={
								!localHostUrl || retention.isLoading || retention.isSaving
							}
							triggerClassName="h-7! w-auto gap-1.5 px-2 text-xs"
							onChange={retention.setHours}
						/>
					) : null}
					<span className="flex-1" />
					<DeleteArchivedWorkspacesButton workspaces={rows} className="-mr-2" />
				</div>
			) : null}
			{/* @container so rows can shed metadata as the pane narrows. */}
			<div
				ref={scrollRef}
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
									deletesAt={archivedDeletesAt(workspace, { hours, overrides })}
								/>
							</div>
						);
					})}
				</div>
			</div>
		</div>
	);
}
