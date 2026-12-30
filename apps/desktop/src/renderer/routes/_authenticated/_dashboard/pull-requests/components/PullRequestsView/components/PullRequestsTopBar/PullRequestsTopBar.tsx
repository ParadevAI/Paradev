import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { cn } from "@superset/ui/utils";
import { LuListFilter, LuRefreshCw } from "react-icons/lu";
import type { HostProjectItem } from "renderer/hooks/host-projects/useHostProjects";
import { PageHeader } from "renderer/routes/_authenticated/_dashboard/components/PageHeader";
import { ProjectFilter } from "renderer/routes/_authenticated/_dashboard/components/ProjectFilter";
import { WorkItemsSearch } from "renderer/routes/_authenticated/_dashboard/components/WorkItemsSearch";
import type { ProjectQueryTarget } from "renderer/routes/_authenticated/_dashboard/hooks/useProjectQueryTargets";
import { PullRequestDetailToggle } from "renderer/routes/_authenticated/_dashboard/pull-requests/components/PullRequestDetailToggle";
import { usePullRequestsSplitViewStore } from "renderer/routes/_authenticated/_dashboard/pull-requests/stores/pullRequestsSplitViewStore";
import type { PullRequestReviewFilter } from "renderer/routes/_authenticated/_dashboard/pull-requests/utils/pullRequestReviewFilter";
import { AuthorFilter } from "./components/AuthorFilter";
import { OrganizationFilter } from "./components/OrganizationFilter";
import { ReviewerFilter } from "./components/ReviewerFilter";
import { ReviewFilter } from "./components/ReviewFilter";

type PullRequestsStateFilter = "open" | "all" | "merged";

interface PullRequestsTopBarProps {
	searchQuery: string;
	onSearchChange: (query: string) => void;
	hostProjects: HostProjectItem[];
	areProjectsReady: boolean;
	projectFilters: string[];
	orgFilter: string | null;
	organizations: string[];
	allowedProjectIds: ReadonlySet<string>;
	onOrgFilterChange: (orgs: string | null) => void;
	onProjectFiltersChange: (projectIds: string[]) => void;
	projectTargets: ProjectQueryTarget[];
	authorFilter: string | null;
	onAuthorFilterChange: (author: string | null) => void;
	reviewerFilter: string | null;
	onReviewerFilterChange: (reviewer: string | null) => void;
	reviewFilter: PullRequestReviewFilter | null;
	onReviewFilterChange: (review: PullRequestReviewFilter | null) => void;
	stateFilter: PullRequestsStateFilter;
	onStateFilterChange: (state: PullRequestsStateFilter) => void;
	/** Matches for the current filters, shown on the active state tab; null while unknown. */
	resultCount: number | null;
	isRefreshing: boolean;
	onRefresh?: () => void;
}

export function PullRequestsTopBar({
	searchQuery,
	onSearchChange,
	hostProjects,
	areProjectsReady,
	projectFilters,
	orgFilter,
	organizations,
	allowedProjectIds,
	onOrgFilterChange,
	onProjectFiltersChange,
	projectTargets,
	authorFilter,
	onAuthorFilterChange,
	reviewerFilter,
	onReviewerFilterChange,
	reviewFilter,
	onReviewFilterChange,
	stateFilter,
	onStateFilterChange,
	resultCount,
	isRefreshing,
	onRefresh,
}: PullRequestsTopBarProps) {
	const { t } = useLingui();
	const { formatNumber } = useFormat();
	const isDetailCollapsed = usePullRequestsSplitViewStore(
		(state) => state.isDetailCollapsed,
	);
	const stateTabs: ReadonlyArray<{
		value: PullRequestsStateFilter;
		label: string;
	}> = [
		{
			value: "all",
			label: t({
				message: "All",
			}),
		},
		{
			value: "open",
			label: t({
				message: "Open",
				context: "status",
			}),
		},
		{
			value: "merged",
			label: t({
				message: "Merged",
			}),
		},
	];
	const activeFilterCount = [
		projectFilters.length > 0,
		!!orgFilter,
		!!authorFilter,
		!!reviewerFilter,
		!!reviewFilter,
	].filter(Boolean).length;

	return (
		<div
			data-pull-requests-toolbar
			className="flex shrink-0 flex-col px-3 pb-2"
		>
			<PageHeader
				className="-mx-3"
				contentClassName="px-3"
				start={
					<div
						role="radiogroup"
						aria-label={t({
							message: "Filter by state",
						})}
						className="flex items-center gap-1"
					>
						{stateTabs.map((tab) => (
							// biome-ignore lint/a11y/useSemanticElements: styled as a pill button, not a native radio input
							<button
								key={tab.value}
								type="button"
								role="radio"
								onClick={() => onStateFilterChange(tab.value)}
								aria-checked={stateFilter === tab.value}
								className={cn(
									"rounded-md px-2 py-1 text-xs font-medium transition-colors",
									stateFilter === tab.value
										? "bg-accent text-foreground"
										: "text-muted-foreground hover:text-foreground",
								)}
							>
								{tab.label}
								{stateFilter === tab.value && resultCount !== null ? (
									<span className="ml-1.5 tabular-nums text-muted-foreground">
										{formatNumber(resultCount)}
									</span>
								) : null}
							</button>
						))}
					</div>
				}
				end={
					<div className="flex items-center gap-0.5">
						{onRefresh ? (
							<button
								type="button"
								onClick={onRefresh}
								disabled={isRefreshing}
								title={t({
									message: "Refresh",
								})}
								aria-label={t({
									message: "Refresh pull requests",
								})}
								className="flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:text-foreground disabled:hover:text-muted-foreground"
							>
								<SpinningIcon
									icon={LuRefreshCw}
									className={cn(
										"size-3.5",
										isRefreshing && "animate-spin motion-reduce:animate-none",
									)}
									strokeWidth={1.75}
								/>
							</button>
						) : null}
						<PullRequestDetailToggle />
					</div>
				}
				reservesWindowControls={isDetailCollapsed}
			/>
			<div className="flex items-center gap-1.5">
				<div className="min-w-0 flex-1">
					<WorkItemsSearch
						value={searchQuery}
						onChange={onSearchChange}
						placeholder={t({
							message: "Search pull requests…",
						})}
						label={t({
							message: "Search pull requests",
						})}
						className="bg-muted"
					/>
				</div>
				<Popover>
					<PopoverTrigger asChild>
						<Button
							variant="outline"
							size="icon-xs"
							className="relative shrink-0"
							aria-label={
								activeFilterCount > 0
									? t({
											message: `Filters, ${activeFilterCount} active`,
										})
									: t({
											message: "Filters",
										})
							}
							title={t({
								message: "Filters",
							})}
						>
							<LuListFilter className="size-3.5" />
							{activeFilterCount > 0 && (
								<span
									aria-hidden="true"
									className="absolute -right-1 -top-1 flex size-3.5 items-center justify-center rounded-full bg-primary text-[9px] font-medium text-primary-foreground"
								>
									{activeFilterCount}
								</span>
							)}
						</Button>
					</PopoverTrigger>
					<PopoverContent align="end" className="w-80 p-2">
						<OrganizationFilter
							organizations={organizations}
							value={orgFilter}
							onChange={onOrgFilterChange}
						/>
						<div className="flex items-center justify-between gap-2">
							<span className="pl-1 text-xs text-muted-foreground">
								<Trans>Repository</Trans>
							</span>
							<ProjectFilter
								hostProjects={hostProjects}
								isReady={areProjectsReady}
								value={projectFilters}
								allowedProjectIds={orgFilter ? allowedProjectIds : undefined}
								onChange={onProjectFiltersChange}
								alwaysShowLabel
							/>
						</div>
						<div className="flex items-center justify-between gap-2">
							<span className="pl-1 text-xs text-muted-foreground">
								<Trans>Author</Trans>
							</span>
							<AuthorFilter
								value={authorFilter}
								onChange={onAuthorFilterChange}
								projectTargets={projectTargets}
							/>
						</div>
						<div className="flex items-center justify-between gap-2">
							<span className="pl-1 text-xs text-muted-foreground">
								<Trans>Reviewer</Trans>
							</span>
							<ReviewerFilter
								value={reviewerFilter}
								onChange={onReviewerFilterChange}
								projectTargets={projectTargets}
							/>
						</div>
						<div className="flex items-center justify-between gap-2">
							<span className="pl-1 text-xs text-muted-foreground">
								<Trans>Reviews</Trans>
							</span>
							<ReviewFilter
								value={reviewFilter}
								onChange={onReviewFilterChange}
							/>
						</div>
					</PopoverContent>
				</Popover>
			</div>
		</div>
	);
}
