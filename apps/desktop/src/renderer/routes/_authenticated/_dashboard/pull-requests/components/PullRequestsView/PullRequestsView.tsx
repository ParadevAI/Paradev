import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useDebouncedSearchNavigation } from "renderer/routes/_authenticated/_dashboard/hooks/useDebouncedSearchNavigation";
import { useProjectQueryTargets } from "renderer/routes/_authenticated/_dashboard/hooks/useProjectQueryTargets";
import { normalizeGithubLogins } from "renderer/routes/_authenticated/_dashboard/pull-requests/utils/normalizeGithubLogins";
import {
	normalizePullRequestReviewFilter,
	type PullRequestReviewFilter,
} from "renderer/routes/_authenticated/_dashboard/pull-requests/utils/pullRequestReviewFilter";
import {
	pullRequestsSearchFromFilters,
	usePullRequestsFilterStore,
} from "../../stores/pullRequestsFilterStore";
import { PullRequestsContent } from "./components/PullRequestsContent";
import { PullRequestsTopBar } from "./components/PullRequestsTopBar";
import { usePullRequestsList } from "./hooks/usePullRequestsList";
import { getRepositoryScope } from "./utils/getRepositoryScope";

interface PullRequestsViewProps {
	initialSearch?: string;
	initialProjects?: string[];
	initialOrgs?: string;
	initialAuthor?: string;
	initialReviewer?: string;
	initialReview?: string;
	initialState?: "open" | "all" | "merged";
	/** The PR currently open in the detail pane, if any — filter/search
	 *  changes navigate back to it instead of collapsing the detail pane. */
	selectedPrNumber?: number | null;
	/** The open PR's own project id — distinct from the list's `projects`
	 *  filter, and must survive filter-driven re-navigations. */
	selectedPrProjectId?: string | null;
	selectedPrRepo?: string | null;
}

export function PullRequestsView({
	initialSearch,
	initialProjects,
	initialOrgs,
	initialAuthor,
	initialReviewer,
	initialReview,
	initialState,
	selectedPrNumber = null,
	selectedPrProjectId = null,
	selectedPrRepo = null,
}: PullRequestsViewProps) {
	const navigate = useNavigate();
	const {
		search: storedSearch,
		projectFilters: storedProjectFilters,
		orgFilter: storedOrgFilter,
		authorFilter: storedAuthorFilter,
		reviewerFilter: storedReviewerFilter,
		reviewFilter: storedReviewFilter,
		includeClosed: storedIncludeClosed,
		mergedOnly: storedMergedOnly,
		setSearch: storeSetSearch,
		setProjectFilters: storeSetProjectFilters,
		setOrgFilter: storeSetOrgFilter,
		setAuthorFilter: storeSetAuthorFilter,
		setReviewerFilter: storeSetReviewerFilter,
		setReviewFilter: storeSetReviewFilter,
		setIncludeClosed: storeSetIncludeClosed,
		setMergedOnly: storeSetMergedOnly,
	} = usePullRequestsFilterStore();
	const [searchQuery, setSearchQuery] = useState(initialSearch ?? storedSearch);
	const projectFilters = initialProjects ?? storedProjectFilters;
	const orgFilter =
		initialOrgs === undefined && initialProjects === undefined
			? storedOrgFilter
			: normalizeGithubLogins(initialOrgs);
	const authorFilter =
		initialAuthor === undefined
			? storedAuthorFilter
			: normalizeGithubLogins(initialAuthor);
	const reviewerFilter =
		initialReviewer === undefined
			? storedReviewerFilter
			: normalizeGithubLogins(initialReviewer);
	const reviewFilter =
		initialReview === undefined
			? storedReviewFilter
			: normalizePullRequestReviewFilter(initialReview);
	const includeClosed =
		initialState === undefined
			? storedIncludeClosed
			: initialState === "all" || initialState === "merged";
	const mergedOnly =
		initialState === undefined ? storedMergedOnly : initialState === "merged";
	// Filter/search changes must not collapse an open detail pane.
	const navigateTo = useCallback(
		(search: Record<string, string>) =>
			selectedPrNumber != null
				? navigate({
						to: "/pull-requests/$prNumber",
						params: { prNumber: String(selectedPrNumber) },
						search: {
							...search,
							project: selectedPrProjectId ?? undefined,
							repo: selectedPrRepo ?? undefined,
						},
						replace: true,
					})
				: navigate({ to: "/pull-requests", search, replace: true }),
		[navigate, selectedPrNumber, selectedPrProjectId, selectedPrRepo],
	);
	const {
		isReady: areProjectsReady,
		canPruneFilters,
		projects: hostProjects,
		targets: repositoryTargets,
	} = useProjectQueryTargets(projectFilters);
	const { organizations, projectIds, availableOrgs } = useMemo(
		() => getRepositoryScope(hostProjects, orgFilter),
		[hostProjects, orgFilter],
	);
	const projectTargets = useMemo(
		() =>
			orgFilter
				? repositoryTargets.filter((target) => projectIds.has(target.projectId))
				: repositoryTargets,
		[repositoryTargets, projectIds, orgFilter],
	);

	// Sync only from the URL: depending on storedSearch would snap the input
	// back to the stale URL value on every keystroke until the debounced
	// navigation lands.
	useEffect(() => {
		if (initialSearch !== undefined) setSearchQuery(initialSearch);
	}, [initialSearch]);

	useEffect(() => {
		storeSetSearch(searchQuery);
	}, [searchQuery, storeSetSearch]);

	const buildSearch = useCallback(
		(overrides: {
			search?: string;
			projects?: string[];
			orgs?: string | null;
			author?: string | null;
			reviewer?: string | null;
			review?: PullRequestReviewFilter | null;
			includeClosed?: boolean;
			mergedOnly?: boolean;
		}) =>
			pullRequestsSearchFromFilters({
				search: overrides.search ?? searchQuery,
				projectFilters:
					overrides.projects !== undefined
						? overrides.projects
						: projectFilters,
				orgFilter: overrides.orgs === undefined ? orgFilter : overrides.orgs,
				authorFilter:
					overrides.author !== undefined ? overrides.author : authorFilter,
				reviewerFilter:
					overrides.reviewer !== undefined
						? overrides.reviewer
						: reviewerFilter,
				reviewFilter:
					overrides.review !== undefined ? overrides.review : reviewFilter,
				includeClosed: overrides.includeClosed ?? includeClosed,
				mergedOnly: overrides.mergedOnly ?? mergedOnly,
			}),
		[
			authorFilter,
			includeClosed,
			mergedOnly,
			projectFilters,
			orgFilter,
			reviewerFilter,
			reviewFilter,
			searchQuery,
		],
	);
	const navigateSearch = useCallback(
		(query: string) => navigateTo(buildSearch({ search: query })),
		[buildSearch, navigateTo],
	);
	const {
		cancelPendingSearchNavigation,
		scheduleSearchNavigation: syncSearchToUrl,
	} = useDebouncedSearchNavigation(navigateSearch);

	useEffect(() => {
		storeSetProjectFilters(projectFilters);
	}, [projectFilters, storeSetProjectFilters]);

	useEffect(() => {
		storeSetOrgFilter(orgFilter);
	}, [orgFilter, storeSetOrgFilter]);

	useEffect(() => {
		storeSetAuthorFilter(authorFilter);
	}, [authorFilter, storeSetAuthorFilter]);

	useEffect(() => {
		storeSetReviewerFilter(reviewerFilter);
	}, [reviewerFilter, storeSetReviewerFilter]);

	useEffect(() => {
		storeSetReviewFilter(reviewFilter);
	}, [reviewFilter, storeSetReviewFilter]);

	useEffect(() => {
		storeSetIncludeClosed(includeClosed);
	}, [includeClosed, storeSetIncludeClosed]);

	useEffect(() => {
		storeSetMergedOnly(mergedOnly);
	}, [mergedOnly, storeSetMergedOnly]);

	const repoSlugByProjectId = useMemo(
		() =>
			new Map(
				hostProjects.map((project) => [
					project.projectKey,
					project.repoOwner && project.repoName
						? `${project.repoOwner}/${project.repoName}`
						: project.name,
				]),
			),
		[hostProjects],
	);

	useEffect(() => {
		if (!canPruneFilters) return;
		const availableFilters = projectFilters.filter((projectId) =>
			projectIds.has(projectId),
		);
		if (
			availableFilters.length === projectFilters.length &&
			availableOrgs === orgFilter
		) {
			return;
		}
		cancelPendingSearchNavigation();
		storeSetProjectFilters(availableFilters);
		storeSetOrgFilter(availableOrgs);
		navigateTo(
			buildSearch({ projects: availableFilters, orgs: availableOrgs }),
		);
	}, [
		canPruneFilters,
		buildSearch,
		cancelPendingSearchNavigation,
		navigateTo,
		projectFilters,
		projectIds,
		orgFilter,
		availableOrgs,
		storeSetProjectFilters,
		storeSetOrgFilter,
	]);

	const handleSearchChange = useCallback(
		(query: string) => {
			setSearchQuery(query);
			storeSetSearch(query);
			syncSearchToUrl(query);
		},
		[storeSetSearch, syncSearchToUrl],
	);

	const handleOrgFilterChange = (orgs: string | null) => {
		if (orgs === orgFilter) return;
		cancelPendingSearchNavigation();
		storeSetProjectFilters([]);
		storeSetOrgFilter(orgs);
		navigateTo(buildSearch({ projects: [], orgs }));
	};

	const handleProjectFiltersChange = (projects: string[]) => {
		cancelPendingSearchNavigation();
		storeSetProjectFilters(projects);
		navigateTo(buildSearch({ projects }));
	};

	/** Drives the All / Open / Merged segmented control as one control. */
	const handleStateFilterChange = (next: "open" | "all" | "merged") => {
		cancelPendingSearchNavigation();
		const nextIncludeClosed = next !== "open";
		const nextMergedOnly = next === "merged";
		storeSetIncludeClosed(nextIncludeClosed);
		storeSetMergedOnly(nextMergedOnly);
		navigateTo(
			buildSearch({
				includeClosed: nextIncludeClosed,
				mergedOnly: nextMergedOnly,
			}),
		);
	};

	const handleAuthorFilterChange = (nextAuthor: string | null) => {
		cancelPendingSearchNavigation();
		storeSetAuthorFilter(nextAuthor);
		navigateTo(buildSearch({ author: nextAuthor }));
	};

	// Both of these compile to a `review-requested:` qualifier, and GitHub ORs
	// repeated qualifiers — asking for two at once widens the results instead
	// of narrowing them, so picking either one drops the other.
	const handleReviewerFilterChange = (nextReviewer: string | null) => {
		cancelPendingSearchNavigation();
		const clearsReview =
			!!nextReviewer && reviewFilter === "team-review-requested";
		storeSetReviewerFilter(nextReviewer);
		if (clearsReview) storeSetReviewFilter(null);
		navigateTo(
			buildSearch({
				reviewer: nextReviewer,
				...(clearsReview ? { review: null } : {}),
			}),
		);
	};

	const handleReviewFilterChange = (
		nextReview: PullRequestReviewFilter | null,
	) => {
		cancelPendingSearchNavigation();
		const clearsReviewer =
			nextReview === "team-review-requested" && !!reviewerFilter;
		storeSetReviewFilter(nextReview);
		if (clearsReviewer) storeSetReviewerFilter(null);
		navigateTo(
			buildSearch({
				review: nextReview,
				...(clearsReviewer ? { reviewer: null } : {}),
			}),
		);
	};

	const list = usePullRequestsList({
		projectTargets,
		searchQuery,
		authorFilter,
		reviewerFilter,
		reviewFilter,
		includeClosed,
		mergedOnly,
	});
	const canRefresh = projectTargets.some((target) => target.hostUrl);
	const hasRows = list.rows.length > 0;
	const resultCount =
		canRefresh && (hasRows || (!list.isFetching && !list.error))
			? list.totalCount
			: null;

	const stateFilter: "open" | "all" | "merged" = mergedOnly
		? "merged"
		: includeClosed
			? "all"
			: "open";

	return (
		<div
			data-pull-requests-view
			className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
		>
			<PullRequestsTopBar
				searchQuery={searchQuery}
				onSearchChange={handleSearchChange}
				hostProjects={hostProjects}
				areProjectsReady={areProjectsReady}
				projectFilters={projectFilters}
				orgFilter={orgFilter}
				onProjectFiltersChange={handleProjectFiltersChange}
				organizations={organizations}
				allowedProjectIds={projectIds}
				onOrgFilterChange={handleOrgFilterChange}
				projectTargets={projectTargets}
				authorFilter={authorFilter}
				onAuthorFilterChange={handleAuthorFilterChange}
				reviewerFilter={reviewerFilter}
				onReviewerFilterChange={handleReviewerFilterChange}
				reviewFilter={reviewFilter}
				onReviewFilterChange={handleReviewFilterChange}
				stateFilter={stateFilter}
				onStateFilterChange={handleStateFilterChange}
				resultCount={resultCount}
				isRefreshing={list.isFetching}
				onRefresh={canRefresh ? () => void list.refetch() : undefined}
			/>
			<div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
				<PullRequestsContent
					list={list}
					projectFilters={projectFilters}
					orgFilter={orgFilter}
					projectTargets={projectTargets}
					areProjectsReady={areProjectsReady}
					hasProjects={hostProjects.length > 0}
					searchQuery={searchQuery}
					authorFilter={authorFilter}
					reviewerFilter={reviewerFilter}
					reviewFilter={reviewFilter}
					includeClosed={includeClosed}
					mergedOnly={mergedOnly}
					selectedPrNumber={selectedPrNumber}
					selectedPrProjectId={selectedPrProjectId}
					repoSlugByProjectId={repoSlugByProjectId}
				/>
			</div>
		</div>
	);
}
