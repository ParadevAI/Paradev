import { describe, expect, test } from "bun:test";
import type { Octokit } from "@octokit/rest";
import {
	fetchBatchedPullRequests,
	fetchOpenPullRequestsFromGh,
	fetchPullRequestByHeadFromGh,
	fetchPullRequestChecks,
	fetchPullRequestChecksFromGh,
	fetchPullRequestMergeQueueStateFromGh,
	fetchPullRequestReviewDecisionFromGh,
	parseBatchedPullRequests,
	parseMergedAt,
	queryGitHubFromGh,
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
					"-f",
					"page=1",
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
					"-f",
					"page=1",
				],
			},
		]);
	});

	describe("when a head has more checks than one page holds", () => {
		const repository = { owner: "superset-sh", name: "superset" };
		const checkRuns = Array.from({ length: 120 }, (_, index) => ({
			name: `check-${index + 1}`,
			status: "completed",
			conclusion: index === 110 ? "failure" : "success",
		}));
		const statuses = Array.from({ length: 101 }, (_, index) => ({
			context: `status-${index + 1}`,
			state: index === 100 ? "failure" : "success",
		}));
		const pageOf = <T>(items: T[], page: number) =>
			items.slice((page - 1) * 100, page * 100);

		function createPagedExecGh(failOnPage?: number) {
			const requests: string[] = [];
			const execGh = async (args: string[]) => {
				const endpoint = args[3]?.split("/").pop();
				const page = Number(
					args.find((arg) => arg.startsWith("page="))?.slice(5) ?? 1,
				);
				requests.push(`${endpoint} ${page}`);
				if (page === failOnPage) throw new Error("HTTP 502");
				return endpoint === "check-runs"
					? { check_runs: pageOf(checkRuns, page) }
					: pageOf(statuses, page);
			};
			return { requests, execGh };
		}

		function expectEveryCheck(
			checks: Awaited<ReturnType<typeof fetchPullRequestChecks>>,
		) {
			expect(checks).toHaveLength(221);
			expect(checks).toContainEqual(
				expect.objectContaining({ name: "check-111", conclusion: "FAILURE" }),
			);
			expect(checks).toContainEqual(
				expect.objectContaining({ context: "status-101", state: "FAILURE" }),
			);
		}

		test("reads every page through gh", async () => {
			const { requests, execGh } = createPagedExecGh();

			expectEveryCheck(
				await fetchPullRequestChecksFromGh(execGh, repository, "abc123"),
			);
			expect(requests.sort()).toEqual([
				"check-runs 1",
				"check-runs 2",
				"statuses 1",
				"statuses 2",
			]);
		});

		test("reads every page through Octokit", async () => {
			const octokit = {
				rest: {
					checks: {
						listForRef: async ({ page = 1 }: { page?: number }) => ({
							data: { check_runs: pageOf(checkRuns, page) },
						}),
					},
					repos: {
						listCommitStatusesForRef: async ({
							page = 1,
						}: {
							page?: number;
						}) => ({ data: pageOf(statuses, page) }),
					},
				},
			} as unknown as Octokit;

			expectEveryCheck(
				await fetchPullRequestChecks(octokit, repository, "abc123"),
			);
		});

		test("rejects malformed Octokit status pages", async () => {
			const octokit = {
				rest: {
					checks: { listForRef: async () => ({ data: { check_runs: [] } }) },
					repos: {
						listCommitStatusesForRef: async ({ page }: { page: number }) => ({
							data: page === 1 ? pageOf(statuses, 1) : "unavailable",
						}),
					},
				},
			} as unknown as Octokit;
			await expect(
				fetchPullRequestChecks(octokit, repository, "abc123"),
			).rejects.toThrow("on page 2");
		});

		test("fails instead of returning part of the checks when a later page fails", async () => {
			const { execGh } = createPagedExecGh(2);

			await expect(
				fetchPullRequestChecksFromGh(execGh, repository, "abc123"),
			).rejects.toThrow("HTTP 502");
		});

		test.each([
			"check-runs",
			"statuses",
		])("rejects a malformed second page of %s", async (endpoint) => {
			const { execGh } = createPagedExecGh();
			await expect(
				fetchPullRequestChecksFromGh(
					async (args) =>
						args[3]?.endsWith(endpoint) && args.includes("page=2")
							? {}
							: execGh(args),
					repository,
					"abc123",
				),
			).rejects.toThrow("on page 2");
		});

		test("accepts exactly 1,000 check runs when the overflow page is empty", async () => {
			const execGh = async (args: string[]) => {
				if (args[3]?.endsWith("/statuses")) return [];
				return {
					check_runs: args.includes("page=11") ? [] : checkRuns.slice(0, 100),
				};
			};
			expect(
				await fetchPullRequestChecksFromGh(execGh, repository, "abc123"),
			).toHaveLength(1000);
		});

		test("rejects a partial result when the REST limit is exceeded", async () => {
			const requests: string[] = [];
			const execGh = async (args: string[]) => {
				const isCheckRuns = args[3]?.endsWith("/check-runs");
				if (!isCheckRuns) return [];
				requests.push(args.at(-1) ?? "");
				return { check_runs: checkRuns.slice(0, 100) };
			};

			await expect(
				fetchPullRequestChecksFromGh(execGh, repository, "abc123"),
			).rejects.toThrow("REST pagination limit");

			expect(requests).toHaveLength(11);
			expect(requests.at(-1)).toBe("page=11");
		});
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

		const [found, missing] = await fetchBatchedPullRequests(
			(query, variables) => queryGitHubFromGh(execGh, query, variables),
			{ owner: "base", name: "repo" },
			heads,
		);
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

	test("continues only truncated heads from their commit and cursor", async () => {
		const commit = (name: string, endCursor: string | null) => ({
			statusCheckRollup: {
				contexts: {
					pageInfo: { hasNextPage: endCursor !== null, endCursor },
					nodes: [
						{
							__typename: "CheckRun",
							name,
							status: "COMPLETED",
							conclusion: endCursor ? "SUCCESS" : "FAILURE",
						},
					],
				},
			},
		});
		const { calls, execGh } = createExecGh([
			{
				data: {
					repository: {
						h0: {
							nodes: [
								batchedNode({
									commits: { nodes: [{ commit: commit("build", "page-one") }] },
								}),
							],
						},
						h1: { nodes: [batchedNode({ number: 2, headRefName: "other" })] },
					},
				},
			},
			{ data: { repository: { h0: commit("lint", "page-two") } } },
			{ data: { repository: { h0: commit("test", null) } } },
		]);
		const [found] = await fetchBatchedPullRequests(
			(query, variables) => queryGitHubFromGh(execGh, query, variables),
			{ owner: "base", name: "repo" },
			[...feature, { owner: "base", repo: "repo", branch: "other" }],
		);
		expect(calls).toHaveLength(3);
		expect(calls[1]?.args).toContain("sha0=sha-1");
		expect(calls[1]?.args).toContain("cursor0=page-one");
		expect(calls[1]?.args.join(" ")).not.toContain("cursor1");
		expect(calls[2]?.args).toContain("cursor0=page-two");
		expect(found).toMatchObject({
			checksTruncated: false,
			checks: [
				{ name: "build" },
				{ name: "lint" },
				{ name: "test", conclusion: "FAILURE" },
			],
		});
	});

	test("a failed continuation leaves only unfinished heads for REST", async () => {
		const contexts = {
			pageInfo: { hasNextPage: true, endCursor: "next" },
			nodes: [],
		};
		const commit = { statusCheckRollup: { contexts } };
		const repository = {
			h0: { nodes: [batchedNode({ commits: { nodes: [{ commit }] } })] },
			h1: { nodes: [batchedNode({ number: 2, headRefName: "other" })] },
		};
		const [first, second] = await fetchBatchedPullRequests(
			async (_, variables) => {
				if (variables.cursor0) throw new Error("HTTP 502");
				return { repository };
			},
			{ owner: "base", name: "repo" },
			[...feature, { owner: "base", repo: "repo", branch: "other" }],
		);
		expect(first).toMatchObject({ checksTruncated: true });
		expect(second).toMatchObject({ checksTruncated: false });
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
