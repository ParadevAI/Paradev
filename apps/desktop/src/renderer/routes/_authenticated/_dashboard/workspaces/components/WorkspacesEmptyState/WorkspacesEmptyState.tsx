import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@superset/ui/empty";
import { LuLayers, LuSearchX } from "react-icons/lu";
import { useCurrentViewFilters } from "../../hooks/useCurrentViewFilters";
import {
	BUILT_IN_VIEW_ALL,
	EMPTY_VIEW_FILTERS,
	sameViewFilters,
	useWorkspacesFilterStore,
} from "../../stores/workspacesFilterStore";

export function WorkspacesEmptyState() {
	const searchQuery = useWorkspacesFilterStore((state) => state.searchQuery);
	const activeViewId = useWorkspacesFilterStore((state) => state.activeViewId);
	const reset = useWorkspacesFilterStore((state) => state.reset);
	const currentFilters = useCurrentViewFilters();
	// Offer reset for anything the user can undo beyond the plain All view.
	const hasActiveFilters =
		searchQuery.trim() !== "" ||
		activeViewId !== BUILT_IN_VIEW_ALL ||
		!sameViewFilters(currentFilters, EMPTY_VIEW_FILTERS);
	return (
		<Empty className="min-h-0 flex-1 overflow-y-auto border-0">
			<EmptyHeader>
				<EmptyMedia
					variant="icon"
					className="size-14 [&_svg:not([class*='size-'])]:size-7"
				>
					{hasActiveFilters ? <LuSearchX /> : <LuLayers />}
				</EmptyMedia>
				<EmptyTitle>
					{hasActiveFilters ? (
						<Trans>No workspaces match your filters</Trans>
					) : (
						<Trans>No workspaces yet</Trans>
					)}
				</EmptyTitle>
				<EmptyDescription>
					{hasActiveFilters ? (
						<Trans>Try a different search term or another place.</Trans>
					) : (
						<Trans>Workspaces you can open will show up here.</Trans>
					)}
				</EmptyDescription>
			</EmptyHeader>
			{hasActiveFilters ? (
				<EmptyContent>
					<Button variant="outline" size="sm" onClick={reset}>
						<Trans>Clear filters</Trans>
					</Button>
				</EmptyContent>
			) : null}
		</Empty>
	);
}
