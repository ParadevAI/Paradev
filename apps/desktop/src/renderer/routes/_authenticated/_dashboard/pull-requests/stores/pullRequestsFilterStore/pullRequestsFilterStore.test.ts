import { describe, expect, test } from "bun:test";
import {
	migratePullRequestsFilterState,
	pullRequestsSearchFromFilters,
	resolvePullRequestProjectFilters,
	usePullRequestsFilterStore,
} from "./pullRequestsFilterStore";

describe("usePullRequestsFilterStore.setProjectFilters", () => {
	test("does not notify subscribers when filters are unchanged", () => {
		// Views sync filters back through an effect keyed on this array, so an
		// always-fresh reference here regresses into an infinite update loop.
		const { setProjectFilters } = usePullRequestsFilterStore.getState();
		setProjectFilters(["project-1", "project-2"]);
		const before = usePullRequestsFilterStore.getState().projectFilters;
		let notifications = 0;
		const unsubscribe = usePullRequestsFilterStore.subscribe(() => {
			notifications += 1;
		});
		setProjectFilters(["project-1", "project-2"]);
		unsubscribe();
		expect(usePullRequestsFilterStore.getState().projectFilters).toBe(before);
		expect(notifications).toBe(0);
		usePullRequestsFilterStore.getState().setProjectFilters([]);
	});
});

test("opening a PR and clearing its organization never pins the list to that PR's repository", () => {
	const detail = { project: "api", selectedPrNumber: 42 };
	expect(resolvePullRequestProjectFilters({ ...detail, orgs: "acme" })).toEqual(
		[],
	);
	expect(resolvePullRequestProjectFilters(detail)).toBeUndefined();
	expect(
		resolvePullRequestProjectFilters({
			...detail,
			projects: "web",
			orgs: "acme",
		}),
	).toEqual(["web"]);
});

test("only valid organizations override a legacy repository link", () => {
	const list = { project: "api", selectedPrNumber: null };
	expect(resolvePullRequestProjectFilters({ ...list, orgs: "@@" })).toEqual([
		"api",
	]);
	expect(resolvePullRequestProjectFilters({ ...list, orgs: "@acme" })).toEqual(
		[],
	);
});

test("legacy list links still select a single repository", () => {
	expect(
		resolvePullRequestProjectFilters({
			project: "api",
			selectedPrNumber: null,
		}),
	).toEqual(["api"]);
});

describe("pullRequestsSearchFromFilters", () => {
	test("omits default filters", () => {
		expect(
			pullRequestsSearchFromFilters({
				search: "",
				projectFilters: [],
				orgFilter: null,
				authorFilter: null,
				reviewerFilter: null,
				reviewFilter: null,
				includeClosed: false,
				mergedOnly: false,
			}),
		).toEqual({});
	});

	test("serializes independent pull request filters", () => {
		expect(
			pullRequestsSearchFromFilters({
				search: "remote host",
				projectFilters: ["project-1", "project-2"],
				orgFilter: "ParadevAI,acme",
				authorFilter: "octocat,teammate",
				reviewerFilter: "reviewer-one,reviewer-two",
				reviewFilter: "changes-requested",
				includeClosed: true,
				mergedOnly: false,
			}),
		).toEqual({
			search: "remote host",
			projects: "project-1,project-2",
			orgs: "ParadevAI,acme",
			author: "octocat,teammate",
			reviewer: "reviewer-one,reviewer-two",
			review: "changes-requested",
			state: "all",
		});
	});

	test("mergedOnly wins over includeClosed in the serialized state", () => {
		expect(
			pullRequestsSearchFromFilters({
				search: "",
				projectFilters: [],
				orgFilter: null,
				authorFilter: null,
				reviewerFilter: null,
				reviewFilter: null,
				includeClosed: true,
				mergedOnly: true,
			}),
		).toEqual({ state: "merged" });
	});
});

describe("migratePullRequestsFilterState", () => {
	test("moves the legacy single repository into the multi-select state", () => {
		expect(
			migratePullRequestsFilterState({
				projectFilter: "project-1",
				authorFilter: " @octocat ",
				reviewFilter: "approved",
			}),
		).toMatchObject({
			projectFilters: ["project-1"],
			orgFilter: null,
			authorFilter: "octocat",
			reviewFilter: "approved",
		});
	});

	test("defaults corrupt persisted values safely", () => {
		expect(
			migratePullRequestsFilterState({
				projectFilters: ["project-1", 42, "project-1"],
				authorFilter: "octocat author:someone-else",
				reviewFilter: "review:approved",
				includeClosed: "true",
				mergedOnly: "true",
			}),
		).toMatchObject({
			projectFilters: ["project-1"],
			authorFilter: null,
			reviewFilter: null,
			includeClosed: false,
			mergedOnly: false,
		});
		expect(migratePullRequestsFilterState(null)).toMatchObject({
			projectFilters: [],
			authorFilter: null,
			reviewFilter: null,
			includeClosed: false,
			mergedOnly: false,
		});
	});
});

test("keeps the reviewer filter independent of the author filter", () => {
	const store = usePullRequestsFilterStore.getState();
	store.setAuthorFilter("alice");
	// Deduped case-insensitively, but each login keeps the casing first seen.
	store.setReviewerFilter(" @bob, CAROL, BOB ");
	expect(usePullRequestsFilterStore.getState().reviewerFilter).toBe(
		"bob,CAROL",
	);
	expect(usePullRequestsFilterStore.getState().authorFilter).toBe("alice");
	// Injected qualifiers must not survive into the GitHub query.
	store.setReviewerFilter("bob review-requested:carol");
	expect(usePullRequestsFilterStore.getState().reviewerFilter).toBeNull();
	store.setAuthorFilter(null);
});

test("restores saved multiple authors", () => {
	expect(
		migratePullRequestsFilterState({ authorFilter: "alice, @bob, ALICE" })
			.authorFilter,
	).toBe("alice,bob");
	usePullRequestsFilterStore.getState().setAuthorFilter("alice, @bob, ALICE");
	expect(usePullRequestsFilterStore.getState().authorFilter).toBe("alice,bob");
	usePullRequestsFilterStore.getState().setAuthorFilter(null);
	expect(usePullRequestsFilterStore.getState().authorFilter).toBeNull();
});
