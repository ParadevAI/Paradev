import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { LuPlus } from "react-icons/lu";
import { PageHeader } from "renderer/routes/_authenticated/_dashboard/components/PageHeader";
import { WorkItemsSearch } from "renderer/routes/_authenticated/_dashboard/components/WorkItemsSearch";
import {
	BUILT_IN_VIEW_ARCHIVED,
	useWorkspacesFilterStore,
} from "renderer/routes/_authenticated/_dashboard/workspaces/stores/workspacesFilterStore";
import {
	V2WorkspacesFilterBar,
	type WorkspaceFilterOptions,
} from "../V2WorkspacesFilterBar";
import { V2WorkspacesViewsBar } from "./components/V2WorkspacesViewsBar";

interface WorkspacesHeaderProps extends WorkspaceFilterOptions {
	onCreate: () => void;
}

/** Title row, then the views, then the active view's filters as chips. */
export function WorkspacesHeader({
	onCreate,
	...filterOptions
}: WorkspacesHeaderProps) {
	const { t } = useLingui();
	const searchQuery = useWorkspacesFilterStore((state) => state.searchQuery);
	const setSearchQuery = useWorkspacesFilterStore(
		(state) => state.setSearchQuery,
	);

	const isArchived = useWorkspacesFilterStore(
		(state) => state.activeViewId === BUILT_IN_VIEW_ARCHIVED,
	);

	return (
		<div
			data-workspaces-toolbar
			className="@container shrink-0 border-b border-border"
		>
			<PageHeader
				contentClassName="gap-3 px-6 @max-md:gap-1.5 @max-md:px-3"
				start={
					<h1 className="truncate text-lg font-semibold">
						<Trans>Workspaces</Trans>
					</h1>
				}
				end={
					<div className="flex min-w-36 items-center gap-2">
						<WorkItemsSearch
							value={searchQuery}
							onChange={setSearchQuery}
							placeholder={t({ message: "Search workspaces…" })}
							label={t({ message: "Search workspaces" })}
							containerClassName="min-w-0 w-56 @max-3xl:w-40"
						/>
						<Button
							size="sm"
							className="shrink-0 @max-2xl:size-8 @max-2xl:p-0"
							title={t({ message: "Create workspace" })}
							onClick={onCreate}
						>
							<LuPlus className="size-3.5" />
							<span className="@max-2xl:sr-only">
								<Trans>Create workspace</Trans>
							</span>
						</Button>
					</div>
				}
			/>
			<V2WorkspacesViewsBar cloudEnabled={filterOptions.cloudEnabled} />
			{!isArchived ? <V2WorkspacesFilterBar {...filterOptions} /> : null}
		</div>
	);
}
