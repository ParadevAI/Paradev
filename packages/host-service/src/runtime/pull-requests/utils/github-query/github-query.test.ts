import { describe, expect, test } from "bun:test";
import type { Octokit } from "@octokit/rest";
import {
	fetchOpenPullRequestsFromGh,
	fetchPullRequestByHeadFromGh,
	fetchPullRequestByNumber,
	fetchPullRequestByNumberFromGh,
	fetchPullRequestChecksFromGh,
	fetchPullRequestMergeQueueStateFromGh,
	fetchPullRequestReviewDecisionFromGh,
	fetchPullRequestsByHeadsFromGh,
	parseBatchedPullRequests,
	parseMergedAt,
} from "./github-query";

interface GhCall {
	args: string[];
}

function createExecGh(responses: unknown[]) {
	const calls: GhCall[] = [];
	const execGh = async (args: string[]) => {
		calls.push({ args });
		const response = responses.shift();
		if (response instanceof Error) throw response;
		return response;
	};

	return { calls, execGh };
}

describe("GitHub pull request REST queries", () => {
	test("normalizes a numbered merged PR lookup through gh and Octokit", async () => {
		const raw = {
			number: 42,
			title: "Deleted branch",
			html_url: "https://github.com/owner/repo/pull/42",
			state: "closed",
			merged_at: "2026-05-01T10:00:00Z",
			head: {
				ref: "deleted-feature",
				sha: "abc123",
				repo: { name: "repo", owner: { login: "owner" } },
			},
		};
		const repo = { owner: "owner", name: "repo" };
		const { execGh, calls } = createExecGh([raw]);
		const fromGh = await fetchPullRequestByNumberFromGh(execGh, repo, 42);
		const octokit = {
			rest: {
				pulls: {
					get: async (params: unknown) => {
						expect(params).toEqual({
							owner: "owner",
							repo: "repo",
							pull_number: 42,
						});
						return { data: raw };
					},
				},
			},
		} as unknown as Octokit;

		const fromOctokit = await fetchPullRequestByNumber(octokit, repo, 42);

		expect(fromGh).toMatchObject({
			number: 42,
			state: "MERGED",
			headRefName: "deleted-feature",
			headRefOid: "abc123",
			mergedAt: Date.parse(raw.merged_at),
		});
		expect(fromOctokit).toEqual(fromGh);
		expect(calls[0]?.args).toEqual([
			"api",
			"--method",
			"GET",
			"repos/owner/repo/pulls/42",
		]);
	});

	test("fetches only the PR matching the requested upstream head", async () => {
		const { calls, execGh } = createExecGh([
			[
				{
					number: 42,
					title: "Fix sidebar",
					html_url: "https://github.com/superset-sh/superset/pull/42",
					state: "open",
					draft: false,
					merged_at: null,
					updated_at: "2026-05-08T12:00:00Z",
					head: {
						ref: "fix/sidebar",
						sha: "abc123",
						repo: {
							name: "superset",
							owner: { login: "superset-sh" },
						},
					},
					base: {
						repo: {
							full_name: "superset-sh/superset",
						},
					},
				},
			],
		]);

		const result = await fetchPullRequestByHeadFromGh(
			execGh,
			{ owner: "superset-sh", name: "superset" },
			{ owner: "superset-sh", repo: "superset", branch: "fix/sidebar" },
		);

		expect(result).toEqual({
			number: 42,
			title: "Fix sidebar",
			url: "https://github.com/superset-sh/superset/pull/42",
			state: "OPEN",
			isDraft: false,
			headRefName: "fix/sidebar",
			headRefOid: "abc123",
			isCrossRepository: false,
			headRepositoryOwner: { login: "superset-sh" },
			headRepository: { name: "superset" },
			updatedAt: "2026-05-08T12:00:00Z",
			mergedAt: null,
		});
		expect(calls).toEqual([
			{
				args: [
					"api",
					"--method",
					"GET",
					"repos/superset-sh/superset/pulls",
					"-f",
					"state=all",
					"-f",
					"head=superset-sh:fix/sidebar",
					"-f",
					"sort=updated",
					"-f",
					"direction=desc",
					"-f",
					"per_page=10",
				],
			},
		]);
	});

	// GitHub's merged_at is the authoritative merge time; the runtime persists
	// it instead of stamping the sweep that first noticed the merge.
	test("carries GitHub's merged_at as epoch ms on merged PRs", async () => {
		const { execGh } = createExecGh([
			[
				{
					number: 42,
					title: "Merged earlier",
					html_url: "https://github.com/superset-sh/superset/pull/42",
					state: "closed",
					draft: false,
					merged_at: "2026-05-01T10:00:00Z",
					updated_at: "2026-05-01T10:00:00Z",
					head: {
						ref: "fix/sidebar",
						sha: "abc123",
						repo: {
							name: "superset",
							owner: { login: "superset-sh" },
						},
					},
					base: { repo: { full_name: "superset-sh/superset" } },
				},
			],
		]);

		const result = await fetchPullRequestByHeadFromGh(
			execGh,
			{ owner: "superset-sh", name: "superset" },
			{ owner: "superset-sh", repo: "superset", branch: "fix/sidebar" },
		);

		expect(result?.state).toBe("MERGED");
		expect(result?.mergedAt).toBe(Date.parse("2026-05-01T10:00:00Z"));
	});

	// GitHub reports merged via a non-null merged_at, so an unparseable value
	// still means merged; only the timestamp is unknown.
	test("drops an unparseable merged_at but keeps the merged state", async () => {
		const { execGh } = createExecGh([
			[
				{
					number: 42,
					title: "Merged, bad clock",
					html_url: "https://github.com/superset-sh/superset/pull/42",
					state: "closed",
					draft: false,
					merged_at: "not-a-date",
					updated_at: "2026-05-01T10:00:00Z",
					head: {
						ref: "fix/sidebar",
						sha: "abc123",
						repo: {
							name: "superset",
							owner: { login: "superset-sh" },
						},
					},
					base: { repo: { full_name: "superset-sh/superset" } },
				},
			],
		]);

		const result = await fetchPullRequestByHeadFromGh(
			execGh,
			{ owner: "superset-sh", name: "superset" },
			{ owner: "superset-sh", repo: "superset", branch: "fix/sidebar" },
		);

		expect(result?.state).toBe("MERGED");
		expect(result?.mergedAt).toBeNull();
	});

	test("filters REST head candidates by exact upstream repository", async () => {
		const { execGh } = createExecGh([
			[
				{
					number: 41,
					title: "Wrong fork",
					html_url: "https://github.com/superset-sh/superset/pull/41",
					state: "open",
					draft: false,
					merged_at: null,
					updated_at: "2026-05-08T12:05:00Z",
					head: {
						ref: "fix/sidebar",
						sha: "wrong",
						repo: {
							name: "other-repo",
							owner: { login: "fork-owner" },
						},
					},
					base: {
						repo: {
							full_name: "superset-sh/superset",
						},
					},
				},
				{
					number: 42,
					title: "Right fork",
					html_url: "https://github.com/superset-sh/superset/pull/42",
					state: "open",
					draft: false,
					merged_at: null,
					updated_at: "2026-05-08T12:00:00Z",
					head: {
						ref: "fix/sidebar",
						sha: "abc123",
						repo: {
							name: "fork-repo",
							owner: { login: "Fork-Owner" },
						},
					},
					base: {
						repo: {
							full_name: "superset-sh/superset",
						},
					},
				},
			],
		]);

		const result = await fetchPullRequestByHeadFromGh(
			execGh,
			{ owner: "superset-sh", name: "superset" },
			{ owner: "fork-owner", repo: "fork-repo", branch: "fix/sidebar" },
		);

		expect(result?.number).toBe(42);
		expect(result?.headRepositoryOwner?.login).toBe("Fork-Owner");
		expect(result?.headRepository?.name).toBe("fork-repo");
	});

	test("prefers an open PR over a more recently updated merged one on the same head", async () => {
		const pr = (number: number, state: string, mergedAt: string | null) => ({
			number,
			title: `PR ${number}`,
			html_url: `https://github.com/superset-sh/superset/pull/${number}`,
			state,
			draft: false,
			merged_at: mergedAt,
			updated_at: "2026-05-08T12:00:00Z",
			head: {
				ref: "fix/sidebar",
				sha: `sha-${number}`,
				repo: { name: "superset", owner: { login: "superset-sh" } },
			},
			base: { repo: { full_name: "superset-sh/superset" } },
		});
		const { execGh } = createExecGh([
			[pr(350, "closed", "2026-01-05T10:00:00Z"), pr(5700, "open", null)],
		]);

		const result = await fetchPullRequestByHeadFromGh(
			execGh,
			{ owner: "superset-sh", name: "superset" },
			{ owner: "superset-sh", repo: "superset", branch: "fix/sidebar" },
		);

		expect(result?.number).toBe(5700);
	});

	// The per-head candidate filter is exact on the branch: it must NOT match a
	// case-variant head, so distinct case-variant branches never cross-match
	// here. Case drift is recovered by the runtime's open-PR sweep instead.
	test("does not match a case-variant branch in per-head filtering", async () => {
		const { execGh } = createExecGh([
			[
				{
					number: 43,
					title: "Case drift",
					html_url: "https://github.com/superset-sh/superset/pull/43",
					state: "open",
					draft: false,
					merged_at: null,
					updated_at: "2026-05-08T12:00:00Z",
					head: {
						ref: "Roshvan/fix-thing",
						sha: "abc123",
						repo: {
							name: "superset",
							owner: { login: "superset-sh" },
						},
					},
					base: {
						repo: {
							full_name: "superset-sh/superset",
						},
					},
				},
			],
		]);

		const result = await fetchPullRequestByHeadFromGh(
			execGh,
			{ owner: "superset-sh", name: "superset" },
			{ owner: "superset-sh", repo: "superset", branch: "roshvan/fix-thing" },
		);

		expect(result).toBeNull();
	});

	test("sweeps open PRs sorted by most recently updated", async () => {
		const { calls, execGh } = createExecGh([
			[
				{
					number: 44,
					title: "Open sweep",
					html_url: "https://github.com/superset-sh/superset/pull/44",
					state: "open",
					draft: false,
					merged_at: null,
					updated_at: "2026-05-08T12:00:00Z",
					head: {
						ref: "Roshvan/fix-thing",
						sha: "def456",
						repo: {
							name: "superset",
							owner: { login: "superset-sh" },
						},
					},
					base: {
						repo: {
							full_name: "superset-sh/superset",
						},
					},
				},
				{ number: "not-a-pr" },
			],
		]);

		const result = await fetchOpenPullRequestsFromGh(execGh, {
			owner: "superset-sh",
			name: "superset",
		});

		expect(result).toHaveLength(1);
		expect(result[0]?.number).toBe(44);
		expect(calls).toEqual([
			{
				args: [
					"api",
					"--method",
					"GET",
					"repos/superset-sh/superset/pulls",
					"-f",
					"state=open",
					"-f",
					"sort=updated",
					"-f",
					"direction=desc",
					"-f",
					"per_page=100",
					"--jq",
					expect.stringContaining("html_url"),
				],
			},
		]);
		// The projection must keep every field normalizePullRequest reads;
		// dropping one silently discards PRs from the sweep.
		const jqExpression = calls[0]?.args.at(-1) ?? "";
		for (const field of [
			"number",
			"title",
			"html_url",
			"state",
			"merged_at",
			"draft",
			"updated_at",
			".head.ref",
			".head.sha",
			".head.repo.name",
			".head.repo.owner.login",
			".head.user.login",
			".base.repo.full_name",
		]) {
			expect(jqExpression).toContain(field);
		}
	});

	test("derives review decision from latest REST reviews by author", async () => {
		const { calls, execGh } = createExecGh([
			[
				{
					user: { login: "a" },
					state: "APPROVED",
					submitted_at: "2026-05-08T12:00:00Z",
				},
				{
					user: { login: "a" },
					state: "CHANGES_REQUESTED",
					submitted_at: "2026-05-08T12:05:00Z",
				},
			],
		]);

		const result = await fetchPullRequestReviewDecisionFromGh(
			execGh,
			{ owner: "superset-sh", name: "superset" },
			42,
			"OPEN",
		);

		expect(result).toBe("CHANGES_REQUESTED");
		expect(calls).toEqual([
			{
				args: [
					"api",
					"--method",
					"GET",
					"repos/superset-sh/superset/pulls/42/reviews",
					"-f",
					"per_page=100",
				],
			},
		]);
	});

	test("keeps open PRs pending when no terminal review exists", async () => {
		const { execGh } = createExecGh([[]]);

		const result = await fetchPullRequestReviewDecisionFromGh(
			execGh,
			{ owner: "superset-sh", name: "superset" },
			42,
			"OPEN",
		);

		expect(result).toBe("REVIEW_REQUIRED");
	});

	test("fetches check runs and commit statuses for the matched PR head SHA", async () => {
		const { calls, execGh } = createExecGh([
			{
				check_runs: [
					{
						name: "Typecheck",
						conclusion: "success",
						details_url: "https://github.com/superset-sh/superset/actions/1",
						status: "completed",
						started_at: "2026-05-08T12:00:00Z",
						completed_at: "2026-05-08T12:03:00Z",
					},
				],
			},
			[
				{
					context: "CodeRabbit",
					state: "success",
					target_url: "https://coderabbit.ai",
					created_at: "2026-05-08T12:04:00Z",
				},
			],
		]);

		const result = await fetchPullRequestChecksFromGh(
			execGh,
			{ owner: "superset-sh", name: "superset" },
			"abc123",
		);

		expect(result).toEqual([
			{
				__typename: "CheckRun",
				name: "Typecheck",
				conclusion: "SUCCESS",
				detailsUrl: "https://github.com/superset-sh/superset/actions/1",
				status: "COMPLETED",
				startedAt: "2026-05-08T12:00:00Z",
				completedAt: "2026-05-08T12:03:00Z",
				checkSuite: null,
			},
			{
				__typename: "StatusContext",
				context: "CodeRabbit",
				state: "SUCCESS",
				targetUrl: "https://coderabbit.ai",
				createdAt: "2026-05-08T12:04:00Z",
			},
		]);
		expect(calls).toEqual([
			{
				args: [
					"api",
					"--method",
					"GET",
					"repos/superset-sh/superset/commits/abc123/check-runs",
					"-f",
					"per_page=100",
				],
			},
			{
				args: [
					"api",
					"--method",
					"GET",
					"repos/superset-sh/superset/commits/abc123/statuses",
					"-f",
					"per_page=100",
				],
			},
		]);
	});

	test("detects a PR sitting in the merge queue via GraphQL", async () => {
		const { calls, execGh } = createExecGh([
			{
				data: {
					repository: { pullRequest: { mergeQueueEntry: { id: "MQE_1" } } },
				},
			},
		]);

		const result = await fetchPullRequestMergeQueueStateFromGh(
			execGh,
			{ owner: "superset-sh", name: "superset" },
			42,
		);

		expect(result).toBe(true);
		expect(calls).toEqual([
			{
				args: [
					"api",
					"graphql",
					"-f",
					"query=query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){mergeQueueEntry{id}}}}",
					"-f",
					"owner=superset-sh",
					"-f",
					"name=superset",
					"-F",
					"number=42",
				],
			},
		]);
	});

	test("reports not-queued when mergeQueueEntry is null", async () => {
		const { execGh } = createExecGh([
			{ data: { repository: { pullRequest: { mergeQueueEntry: null } } } },
		]);

		const result = await fetchPullRequestMergeQueueStateFromGh(
			execGh,
			{ owner: "superset-sh", name: "superset" },
			42,
		);

		expect(result).toBe(false);
	});
});

// Date.parse accepts far more than GitHub ever sends, and quietly turns the
// excess into a merge time: a zone-less value is read as local time, so the
// same payload lands on a different instant per host, and an impossible
// calendar date rolls forward into a real one. Both would be stored as if
// GitHub had reported them.
function batchedNode(overrides: Record<string, unknown>) {
	return {
		number: 1,
		title: "PR",
		url: "https://github.com/base/repo/pull/1",
		state: "OPEN",
		isDraft: false,
		headRefName: "feature",
		headRefOid: "sha-1",
		isCrossRepository: false,
		updatedAt: "2026-05-08T12:00:00Z",
		mergedAt: null,
		headRepositoryOwner: { login: "base" },
		headRepository: { name: "repo" },
		mergeQueueEntry: null,
		reviews: { nodes: [] },
		commits: { nodes: [] },
		...overrides,
	};
}

describe("batched GraphQL pull request lookup", () => {
	test("maps each head to its own PR with reviews, checks, and merge-queue state", async () => {
		const { calls, execGh } = createExecGh([
			{
				data: {
					repository: {
						h0: {
							nodes: [
								batchedNode({
									number: 9,
									headRepositoryOwner: { login: "fork" },
									headRepository: { name: "repo-fork" },
								}),
								batchedNode({
									number: 7,
									mergeQueueEntry: { id: "entry" },
									reviews: {
										nodes: [
											{
												state: "APPROVED",
												submittedAt: "2026-05-08T10:00:00Z",
												author: { login: "a" },
											},
										],
									},
									commits: {
										nodes: [
											{
												commit: {
													statusCheckRollup: {
														contexts: {
															nodes: [
																{
																	__typename: "CheckRun",
																	name: "build",
																	status: "COMPLETED",
																	conclusion: "SUCCESS",
																	detailsUrl: "https://ci/build",
																	startedAt: null,
																	completedAt: null,
																},
																{
																	__typename: "StatusContext",
																	context: "deploy",
																	state: "PENDING",
																	targetUrl: null,
																	createdAt: null,
																},
															],
														},
													},
												},
											},
										],
									},
								}),
							],
						},
						h1: { nodes: [] },
					},
				},
			},
		]);
		const heads = [
			{ owner: "base", repo: "repo", branch: "feature" },
			{ owner: "base", repo: "repo", branch: "no-pr" },
		];

		const data = await fetchPullRequestsByHeadsFromGh(
			execGh,
			{ owner: "base", name: "repo" },
			heads,
		);
		const [found, missing] = parseBatchedPullRequests(data, heads);
		if (!found || found instanceof Error) throw new Error("no PR for feature");

		expect(calls).toHaveLength(1);
		expect(calls[0]?.args).toContain("h0=feature");
		expect(calls[0]?.args).toContain("h1=no-pr");
		expect(found.node.number).toBe(7);
		expect(found.reviewDecision).toBe("APPROVED");
		expect(found.isInMergeQueue).toBe(true);
		expect(found.checksTruncated).toBe(false);
		expect(found.checks).toEqual([
			{
				__typename: "CheckRun",
				name: "build",
				status: "COMPLETED",
				conclusion: "SUCCESS",
				detailsUrl: "https://ci/build",
				startedAt: null,
				completedAt: null,
				checkSuite: null,
			},
			{
				__typename: "StatusContext",
				context: "deploy",
				state: "PENDING",
				targetUrl: null,
				createdAt: null,
			},
		]);
		expect(missing).toBeNull();
	});

	const feature = [{ owner: "base", repo: "repo", branch: "feature" }];
	const forkNode = (number: number) =>
		batchedNode({
			number,
			headRepositoryOwner: { login: `fork-${number}` },
			headRepository: { name: "repo" },
		});

	test("a full page of fork PRs on the same branch name is not read as no PR", () => {
		const nodes = Array.from({ length: 10 }, (_, index) => forkNode(index));
		const [full] = parseBatchedPullRequests(
			{ repository: { h0: { pageInfo: { hasNextPage: true }, nodes } } },
			feature,
		);
		const [complete] = parseBatchedPullRequests(
			{ repository: { h0: { pageInfo: { hasNextPage: false }, nodes } } },
			feature,
		);

		expect(full).toBeInstanceOf(Error);
		expect(complete).toBeNull();
	});

	test("a closed PR on a full page does not stand in for an open one beyond it", () => {
		const closed = batchedNode({ number: 3, state: "CLOSED" });
		const [beyondPage] = parseBatchedPullRequests(
			{
				repository: {
					h0: { pageInfo: { hasNextPage: true }, nodes: [closed] },
				},
			},
			feature,
		);
		const [onlyClosed] = parseBatchedPullRequests(
			{ repository: { h0: { nodes: [closed] } } },
			feature,
		);

		expect(beyondPage).toBeInstanceOf(Error);
		expect(onlyClosed).toMatchObject({ node: { number: 3 } });
	});

	test("a PR node that cannot be read is not read as no PR", () => {
		const [found] = parseBatchedPullRequests(
			{ repository: { h0: { nodes: [{ number: 7 }] } } },
			feature,
		);

		const [deletedFork] = parseBatchedPullRequests(
			{
				repository: {
					h0: { nodes: [batchedNode({ headRepositoryOwner: null })] },
				},
			},
			feature,
		);

		expect(found).toBeInstanceOf(Error);
		expect(deletedFork).toBeNull();
	});

	test("flags checks cut off at one page", () => {
		const [found] = parseBatchedPullRequests(
			{
				repository: {
					h0: {
						nodes: [
							batchedNode({
								commits: {
									nodes: [
										{
											commit: {
												statusCheckRollup: {
													contexts: {
														pageInfo: { hasNextPage: true },
														nodes: [],
													},
												},
											},
										},
									],
								},
							}),
						],
					},
				},
			},
			feature,
		);

		expect(found).toMatchObject({ checksTruncated: true });
	});

	test("rejects an answer without a requested head instead of reading it as no PR", () => {
		expect(() =>
			parseBatchedPullRequests({ repository: {} }, [
				{ owner: "base", repo: "repo", branch: "feature" },
			]),
		).toThrow();
	});
});

describe("parseMergedAt", () => {
	test("accepts the ISO 8601 UTC timestamps GitHub sends", () => {
		expect(parseMergedAt("2026-05-01T10:00:00Z")).toBe(
			Date.parse("2026-05-01T10:00:00Z"),
		);
		expect(parseMergedAt("2026-05-01T10:00:00.123Z")).toBe(
			Date.parse("2026-05-01T10:00:00.123Z"),
		);
		// A real leap day stays a real leap day.
		expect(parseMergedAt("2028-02-29T10:00:00Z")).toBe(
			Date.parse("2028-02-29T10:00:00Z"),
		);
	});

	test("rejects a calendar date that does not exist", () => {
		// Date.parse rolls February 31st forward to March 3rd.
		expect(Date.parse("2026-02-31T10:00:00Z")).not.toBeNaN();
		expect(parseMergedAt("2026-02-31T10:00:00Z")).toBeNull();
		expect(parseMergedAt("2026-04-31T00:00:00Z")).toBeNull();
		expect(parseMergedAt("2026-02-29T10:00:00Z")).toBeNull();
	});

	test("rejects timestamps outside GitHub's format", () => {
		// No zone marker: the instant would depend on the host's timezone.
		expect(parseMergedAt("2026-05-01T10:00:00")).toBeNull();
		expect(parseMergedAt("2026-05-01 10:00:00")).toBeNull();
		expect(parseMergedAt("2026-05-01")).toBeNull();
		expect(parseMergedAt("2026")).toBeNull();
		expect(parseMergedAt("May 1, 2026")).toBeNull();
		expect(parseMergedAt("Fri, 01 May 2026 10:00:00 GMT")).toBeNull();
		expect(parseMergedAt("not-a-date")).toBeNull();
	});

	test("reports no merge time for an absent merged_at", () => {
		expect(parseMergedAt(null)).toBeNull();
		expect(parseMergedAt("")).toBeNull();
	});
});
