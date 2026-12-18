import {
	areProjectFiltersEqual,
	normalizeProjectFilters,
	parseProjectFilterParam,
	serializeProjectFilters,
} from "renderer/routes/_authenticated/_dashboard/components/ProjectFilter/project-filter-utils";
import { normalizeGithubLogins } from "renderer/routes/_authenticated/_dashboard/pull-requests/utils/normalizeGithubLogins";
import {
	normalizePullRequestReviewFilter,
	type PullRequestReviewFilter,
} from "renderer/routes/_authenticated/_dashboard/pull-requests/utils/pullRequestReviewFilter";
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface PullRequestsFilterState {
	search: string;
	projectFilters: string[];
	orgFilter: string | null;
	authorFilter: string | null;
	reviewerFilter: string | null;
	reviewFilter: PullRequestReviewFilter | null;
	includeClosed: boolean;
	/** Narrows further to merged-only — independent of includeClosed, which
	 *  the "is:merged" qualifier takes precedence over on the backend. */
	mergedOnly: boolean;
	setSearch: (search: string) => void;
	setProjectFilters: (projectFilters: string[]) => void;
	setOrgFilter: (orgFilter: string | null) => void;
	setAuthorFilter: (authorFilter: string | null) => void;
	setReviewerFilter: (reviewerFilter: string | null) => void;
	setReviewFilter: (reviewFilter: PullRequestReviewFilter | null) => void;
	setIncludeClosed: (includeClosed: boolean) => void;
	setMergedOnly: (mergedOnly: boolean) => void;
}

type PersistedPullRequestsFilterState = Pick<
	PullRequestsFilterState,
	| "projectFilters"
	| "orgFilter"
	| "authorFilter"
	| "reviewerFilter"
	| "reviewFilter"
	| "includeClosed"
	| "mergedOnly"
>;

export function migratePullRequestsFilterState(
	persistedState: unknown,
): PersistedPullRequestsFilterState {
	const state =
		persistedState && typeof persistedState === "object"
			? (persistedState as Record<string, unknown>)
			: {};
	const legacyProject =
		typeof state.projectFilter === "string" ? state.projectFilter : null;
	return {
		projectFilters: normalizeProjectFilters(
			state.projectFilters ?? (legacyProject ? [legacyProject] : []),
		),
		orgFilter: normalizeGithubLogins(state.orgFilter),
		authorFilter: normalizeGithubLogins(state.authorFilter),
		reviewerFilter: normalizeGithubLogins(state.reviewerFilter),
		reviewFilter: normalizePullRequestReviewFilter(state.reviewFilter),
		includeClosed: state.includeClosed === true,
		mergedOnly: state.mergedOnly === true,
	};
}

export const usePullRequestsFilterStore = create<PullRequestsFilterState>()(
	persist(
		(set) => ({
			search: "",
			projectFilters: [],
			orgFilter: null,
			authorFilter: null,
			reviewerFilter: null,
			reviewFilter: null,
			includeClosed: false,
			mergedOnly: false,
			setSearch: (search) => set({ search }),
			// Bail on equal content: views sync filters back through an effect,
			// so an always-fresh array here becomes an infinite update loop.
			setProjectFilters: (projectFilters) =>
				set((state) => {
					const next = normalizeProjectFilters(projectFilters);
					return areProjectFiltersEqual(state.projectFilters, next)
						? state
						: { projectFilters: next };
				}),
			setOrgFilter: (orgFilter) =>
				set({ orgFilter: normalizeGithubLogins(orgFilter) }),
			setAuthorFilter: (authorFilter) =>
				set({ authorFilter: normalizeGithubLogins(authorFilter) }),
			setReviewerFilter: (reviewerFilter) =>
				set({ reviewerFilter: normalizeGithubLogins(reviewerFilter) }),
			setReviewFilter: (reviewFilter) =>
				set({
					reviewFilter: normalizePullRequestReviewFilter(reviewFilter),
				}),
			setIncludeClosed: (includeClosed) => set({ includeClosed }),
			setMergedOnly: (mergedOnly) => set({ mergedOnly }),
		}),
		{
			name: "pull-requests-filter-state",
			version: 9,
			migrate: migratePullRequestsFilterState,
			partialize: (state) => ({
				projectFilters: state.projectFilters,
				orgFilter: state.orgFilter,
				authorFilter: state.authorFilter,
				reviewerFilter: state.reviewerFilter,
				reviewFilter: state.reviewFilter,
				includeClosed: state.includeClosed,
				mergedOnly: state.mergedOnly,
			}),
		},
	),
);

export function resolvePullRequestProjectFilters({
	projects,
	project,
	orgs,
	selectedPrNumber,
}: {
	projects?: string;
	project?: string;
	orgs?: string;
	selectedPrNumber: number | null;
}) {
	if (projects !== undefined || normalizeGithubLogins(orgs))
		return parseProjectFilterParam(projects);
	if (selectedPrNumber === null && project) {
		return normalizeProjectFilters([project]);
	}
	return undefined;
}

interface PullRequestsFilters {
	search: string;
	projectFilters: string[];
	orgFilter: string | null;
	authorFilter: string | null;
	reviewerFilter: string | null;
	reviewFilter: PullRequestReviewFilter | null;
	includeClosed: boolean;
	mergedOnly: boolean;
}

export function pullRequestsSearchFromFilters(
	filters: PullRequestsFilters,
): Record<string, string> {
	const search: Record<string, string> = {};
	if (filters.search) search.search = filters.search;
	const projects = serializeProjectFilters(filters.projectFilters);
	if (projects) search.projects = projects;
	if (filters.orgFilter) search.orgs = filters.orgFilter;
	if (filters.authorFilter) search.author = filters.authorFilter;
	if (filters.reviewerFilter) search.reviewer = filters.reviewerFilter;
	if (filters.reviewFilter) search.review = filters.reviewFilter;
	if (filters.mergedOnly) search.state = "merged";
	else if (filters.includeClosed) search.state = "all";
	return search;
}
