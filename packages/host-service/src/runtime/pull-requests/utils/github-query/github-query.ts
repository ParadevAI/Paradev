import type { Octokit } from "@octokit/rest";
import type { ExecGh } from "../../../../trpc/router/workspace-creation/utils/exec-gh";
import { checkRollupCursor } from "../check-rollup-cursor";
import type {
	GitHubCheckContextNode,
	GitHubPullRequestHeadRef,
	GitHubPullRequestNode,
	GitHubPullRequestReviewDecision,
} from "./types";

type PullRequestState = GitHubPullRequestNode["state"];

interface RestReview {
	user?: {
		login?: string | null;
	} | null;
	state?: string | null;
	submitted_at?: string | null;
}

interface RestCheckRun {
	name?: string | null;
	conclusion?: string | null;
	details_url?: string | null;
	html_url?: string | null;
	status?: string | null;
	started_at?: string | null;
	completed_at?: string | null;
}

interface RestCommitStatus {
	context?: string | null;
	state?: string | null;
	target_url?: string | null;
	created_at?: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function asArray(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}

function normalizePullRequestState(
	state: string,
	mergedAt: string | null | undefined,
): PullRequestState {
	if (mergedAt) return "MERGED";
	return state.toLowerCase() === "closed" ? "CLOSED" : "OPEN";
}

// GitHub stamps merged_at as ISO 8601 UTC (`2026-05-01T10:00:00Z`), optionally
// with fractional seconds.
const MERGED_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

// GitHub's merged_at is the authoritative merge time. A non-null value means
// merged even when it fails to parse; the state keeps that meaning and only
// the timestamp is dropped.
//
// Date.parse alone is far looser than the format above and silently invents a
// merge time from a value GitHub never sent: it reads a missing zone marker as
// local time, so the same payload lands on a different instant per host, and it
// rolls impossible calendar dates forward, so `2026-02-31T10:00:00Z` would be
// stored as March 3. Pin the format, then require the parse to render back to
// the value we were given, which only a real calendar date does.
export function parseMergedAt(mergedAt: string | null): number | null {
	if (!mergedAt || !MERGED_AT.test(mergedAt)) return null;
	const parsed = Date.parse(mergedAt);
	if (Number.isNaN(parsed)) return null;
	return new Date(parsed).toISOString().startsWith(mergedAt.slice(0, 19))
		? parsed
		: null;
}

function normalizePullRequest(raw: unknown): GitHubPullRequestNode | null {
	if (!isRecord(raw) || !isRecord(raw.head)) return null;
	const headRepo = isRecord(raw.head.repo) ? raw.head.repo : null;
	const headRepoOwner =
		headRepo && isRecord(headRepo.owner) ? headRepo.owner : null;
	const headUser = isRecord(raw.head.user) ? raw.head.user : null;
	const ownerLogin = headRepoOwner?.login ?? headUser?.login;

	if (
		typeof raw.number !== "number" ||
		typeof raw.title !== "string" ||
		typeof raw.html_url !== "string" ||
		typeof raw.state !== "string" ||
		typeof raw.head.ref !== "string" ||
		typeof raw.head.sha !== "string" ||
		typeof ownerLogin !== "string"
	) {
		return null;
	}

	const repoName =
		headRepo && typeof headRepo.name === "string" ? headRepo.name : null;
	const baseRepo =
		isRecord(raw.base) && isRecord(raw.base.repo) ? raw.base.repo : null;
	const baseFullName =
		baseRepo && typeof baseRepo.full_name === "string"
			? baseRepo.full_name.toLowerCase()
			: null;
	const headFullName = repoName
		? `${ownerLogin}/${repoName}`.toLowerCase()
		: null;
	const mergedAt = typeof raw.merged_at === "string" ? raw.merged_at : null;

	return {
		number: raw.number,
		title: raw.title,
		url: raw.html_url,
		state: normalizePullRequestState(raw.state, mergedAt),
		isDraft: raw.draft === true,
		headRefName: raw.head.ref,
		headRefOid: raw.head.sha,
		isCrossRepository:
			Boolean(baseFullName && headFullName) && baseFullName !== headFullName,
		headRepositoryOwner: { login: ownerLogin },
		headRepository: repoName ? { name: repoName } : null,
		updatedAt:
			typeof raw.updated_at === "string"
				? raw.updated_at
				: new Date(0).toISOString(),
		mergedAt: parseMergedAt(mergedAt),
	};
}

function headKey(
	owner: string | null | undefined,
	repo: string | null | undefined,
	branch: string,
): string | null {
	if (!owner || !repo) return null;
	// Exact match on the branch: this filters the results of a per-head query,
	// which GitHub already scopes case-sensitively server-side. Case drift is
	// recovered separately by the repo-wide open-PR sweep in the runtime.
	return `${owner.toLowerCase()}/${repo.toLowerCase()}#${branch}`;
}

function normalizePullRequestCandidates(
	raw: unknown,
	head: GitHubPullRequestHeadRef,
): GitHubPullRequestNode | null {
	const requestedKey = headKey(head.owner, head.repo, head.branch);
	const candidates = asArray(raw)
		.map((item) => normalizePullRequest(item))
		.filter(
			(node): node is GitHubPullRequestNode =>
				node !== null &&
				headKey(
					node.headRepositoryOwner?.login,
					node.headRepository?.name,
					node.headRefName,
				) === requestedKey,
		);
	// Candidates arrive most recently updated first; a reused branch name must
	// not resolve to an old merged PR while a newer one is still open.
	return (
		candidates.find((node) => node.state === "OPEN") ?? candidates[0] ?? null
	);
}

function mapReviewDecision(
	rawReviews: unknown,
	prState: PullRequestState,
): GitHubPullRequestReviewDecision {
	const latestByAuthor = new Map<string, RestReview>();

	for (const item of asArray(rawReviews)) {
		if (!isRecord(item)) continue;
		const review = item as RestReview;
		const login = review.user?.login;
		const state = review.state;
		if (!login || !state || state === "COMMENTED" || state === "PENDING") {
			continue;
		}

		const existing = latestByAuthor.get(login);
		if (
			!existing ||
			Date.parse(review.submitted_at ?? "") >
				Date.parse(existing.submitted_at ?? "")
		) {
			latestByAuthor.set(login, review);
		}
	}

	let hasApproval = false;
	for (const review of latestByAuthor.values()) {
		if (review.state === "CHANGES_REQUESTED") return "CHANGES_REQUESTED";
		if (review.state === "APPROVED") hasApproval = true;
	}

	if (hasApproval) return "APPROVED";
	return prState === "OPEN" ? "REVIEW_REQUIRED" : null;
}

function toCheckRunNode(raw: RestCheckRun): GitHubCheckContextNode | null {
	if (!raw.name) return null;

	return {
		__typename: "CheckRun",
		name: raw.name,
		conclusion: raw.conclusion?.toUpperCase() ?? null,
		detailsUrl: raw.details_url ?? raw.html_url ?? null,
		status: raw.status?.toUpperCase() ?? "UNKNOWN",
		startedAt: raw.started_at ?? null,
		completedAt: raw.completed_at ?? null,
		checkSuite: null,
	};
}

function toStatusContextNode(
	raw: RestCommitStatus,
): GitHubCheckContextNode | null {
	if (!raw.context || !raw.state) return null;

	return {
		__typename: "StatusContext",
		context: raw.context,
		state: raw.state.toUpperCase(),
		targetUrl: raw.target_url ?? null,
		createdAt: raw.created_at ?? null,
	};
}

export async function fetchPullRequestByHeadFromGh(
	execGh: ExecGh,
	repository: {
		owner: string;
		name: string;
	},
	head: GitHubPullRequestHeadRef,
): Promise<GitHubPullRequestNode | null> {
	const raw = await execGh([
		"api",
		"--method",
		"GET",
		`repos/${repository.owner}/${repository.name}/pulls`,
		"-f",
		"state=all",
		"-f",
		`head=${head.owner}:${head.branch}`,
		"-f",
		"sort=updated",
		"-f",
		"direction=desc",
		"-f",
		"per_page=10",
	]);

	return normalizePullRequestCandidates(raw, head);
}

export async function fetchPullRequestByHead(
	octokit: Octokit,
	repository: {
		owner: string;
		name: string;
	},
	head: GitHubPullRequestHeadRef,
): Promise<GitHubPullRequestNode | null> {
	const response = await octokit.rest.pulls.list({
		owner: repository.owner,
		repo: repository.name,
		state: "all",
		head: `${head.owner}:${head.branch}`,
		sort: "updated",
		direction: "desc",
		per_page: 10,
	});

	return normalizePullRequestCandidates(response.data, head);
}

export async function fetchPullRequestByNumberFromGh(
	execGh: ExecGh,
	repository: {
		owner: string;
		name: string;
	},
	prNumber: number,
): Promise<GitHubPullRequestNode | null> {
	const raw = await execGh([
		"api",
		"--method",
		"GET",
		`repos/${repository.owner}/${repository.name}/pulls/${prNumber}`,
	]);

	return normalizePullRequest(raw);
}

export async function fetchPullRequestByNumber(
	octokit: Octokit,
	repository: {
		owner: string;
		name: string;
	},
	prNumber: number,
): Promise<GitHubPullRequestNode | null> {
	const response = await octokit.rest.pulls.get({
		owner: repository.owner,
		repo: repository.name,
		pull_number: prNumber,
	});

	return normalizePullRequest(response.data);
}

// 100 full PR objects (bodies included) routinely exceed exec's stdout
// buffer, so project down to exactly what normalizePullRequest reads before
// the payload leaves gh. jq's null-indexing keeps absent nests as nulls,
// which normalizePullRequest already rejects the same way as missing keys.
const OPEN_PULL_REQUESTS_JQ =
	'if type == "array" then [.[] | select(type == "object") | {number, title, html_url, state, merged_at, draft, updated_at, head: {ref: .head.ref, sha: .head.sha, repo: {name: .head.repo.name, owner: {login: .head.repo.owner.login}}, user: {login: .head.user.login}}, base: {repo: {full_name: .base.repo.full_name}}}] else . end';

// GitHub's `head=` filter is case-sensitive on the branch (verified), so a
// drifted-case lookup returns nothing. This repo-wide sweep lets the caller
// match heads case-insensitively. Open PRs only — `state=all` is unbounded.
export async function fetchOpenPullRequestsFromGh(
	execGh: ExecGh,
	repository: {
		owner: string;
		name: string;
	},
): Promise<GitHubPullRequestNode[]> {
	const raw = await execGh([
		"api",
		"--method",
		"GET",
		`repos/${repository.owner}/${repository.name}/pulls`,
		"-f",
		"state=open",
		"-f",
		"sort=updated",
		"-f",
		"direction=desc",
		"-f",
		"per_page=100",
		"--jq",
		OPEN_PULL_REQUESTS_JQ,
	]);

	return asArray(raw)
		.map((item) => normalizePullRequest(item))
		.filter((node): node is GitHubPullRequestNode => node !== null);
}

export async function fetchOpenPullRequests(
	octokit: Octokit,
	repository: {
		owner: string;
		name: string;
	},
): Promise<GitHubPullRequestNode[]> {
	const response = await octokit.rest.pulls.list({
		owner: repository.owner,
		repo: repository.name,
		state: "open",
		sort: "updated",
		direction: "desc",
		per_page: 100,
	});

	return response.data
		.map((item) => normalizePullRequest(item))
		.filter((node): node is GitHubPullRequestNode => node !== null);
}

// GitHub's REST PR payloads don't expose merge-queue membership, so detect it
// via GraphQL: a non-null `mergeQueueEntry` means the PR is sitting in the
// repo's merge queue waiting its turn. Repos without a queue simply return null.
const MERGE_QUEUE_ENTRY_QUERY =
	"query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){mergeQueueEntry{id}}}}";

function hasMergeQueueEntry(data: unknown): boolean {
	if (!isRecord(data)) return false;
	const repository = isRecord(data.repository) ? data.repository : null;
	const pullRequest =
		repository && isRecord(repository.pullRequest)
			? repository.pullRequest
			: null;
	return Boolean(pullRequest && isRecord(pullRequest.mergeQueueEntry));
}

export async function fetchPullRequestMergeQueueStateFromGh(
	execGh: ExecGh,
	repository: {
		owner: string;
		name: string;
	},
	number: number,
): Promise<boolean> {
	const raw = await execGh([
		"api",
		"graphql",
		"-f",
		`query=${MERGE_QUEUE_ENTRY_QUERY}`,
		"-f",
		`owner=${repository.owner}`,
		"-f",
		`name=${repository.name}`,
		"-F",
		`number=${number}`,
	]);

	// `gh api graphql` wraps the payload in `{ data: ... }`; Octokit unwraps it.
	const data = isRecord(raw) && isRecord(raw.data) ? raw.data : raw;
	return hasMergeQueueEntry(data);
}

export async function fetchPullRequestMergeQueueState(
	octokit: Octokit,
	repository: {
		owner: string;
		name: string;
	},
	number: number,
): Promise<boolean> {
	const data = await octokit.graphql(MERGE_QUEUE_ENTRY_QUERY, {
		owner: repository.owner,
		name: repository.name,
		number,
	});

	return hasMergeQueueEntry(data);
}

export async function fetchPullRequestReviewDecisionFromGh(
	execGh: ExecGh,
	repository: {
		owner: string;
		name: string;
	},
	number: number,
	prState: PullRequestState,
): Promise<GitHubPullRequestReviewDecision> {
	const raw = await execGh([
		"api",
		"--method",
		"GET",
		`repos/${repository.owner}/${repository.name}/pulls/${number}/reviews`,
		"-f",
		"per_page=100",
	]);

	return mapReviewDecision(raw, prState);
}

export async function fetchPullRequestReviewDecision(
	octokit: Octokit,
	repository: {
		owner: string;
		name: string;
	},
	number: number,
	prState: PullRequestState,
): Promise<GitHubPullRequestReviewDecision> {
	const response = await octokit.rest.pulls.listReviews({
		owner: repository.owner,
		repo: repository.name,
		pull_number: number,
		per_page: 100,
	});

	return mapReviewDecision(response.data, prState);
}

const CHECKS_PER_PAGE = 100;
// Bounds the requests one PR can cost: 1,000 check runs and 1,000 statuses.
const MAX_CHECKS_PAGES = 10;

async function fetchEveryPage(
	fetchPage: (page: number) => Promise<unknown[]>,
): Promise<unknown[]> {
	const items: unknown[] = [];
	for (let page = 1; page <= MAX_CHECKS_PAGES; page++) {
		const pageItems = await fetchPage(page);
		items.push(...pageItems);
		if (pageItems.length < CHECKS_PER_PAGE) return items;
	}
	// A full final page may be exactly the limit. Probe for overflow before reporting success.
	if ((await fetchPage(MAX_CHECKS_PAGES + 1)).length) {
		throw new Error("GitHub checks exceeded the REST pagination limit");
	}
	return items;
}

function toCheckContextNodes(
	checkRuns: unknown[],
	statuses: unknown[],
): GitHubCheckContextNode[] {
	return [
		...checkRuns.map((item) => toCheckRunNode(item as RestCheckRun)),
		...statuses.map((item) => toStatusContextNode(item as RestCommitStatus)),
	].filter(
		(node): node is NonNullable<GitHubCheckContextNode> => node !== null,
	);
}

export async function fetchPullRequestChecksFromGh(
	execGh: ExecGh,
	repository: {
		owner: string;
		name: string;
	},
	headSha: string,
): Promise<GitHubCheckContextNode[]> {
	// Not `gh api --paginate`: `ConditionalGh` cannot parse or cache its output.
	const fetchPage = (endpoint: string, page: number) =>
		execGh([
			"api",
			"--method",
			"GET",
			`repos/${repository.owner}/${repository.name}/commits/${headSha}/${endpoint}`,
			"-f",
			`per_page=${CHECKS_PER_PAGE}`,
			"-f",
			`page=${page}`,
		]);
	const [checkRuns, statuses] = await Promise.all([
		fetchEveryPage(async (page) => {
			const raw = await fetchPage("check-runs", page);
			if (!isRecord(raw) || !Array.isArray(raw.check_runs)) {
				throw new Error(`Invalid GitHub check runs on page ${page}`);
			}
			return raw.check_runs;
		}),
		fetchEveryPage(async (page) => {
			const raw = await fetchPage("statuses", page);
			if (!Array.isArray(raw))
				throw new Error(`Invalid GitHub commit statuses on page ${page}`);
			return raw;
		}),
	]);

	return toCheckContextNodes(checkRuns, statuses);
}

export async function fetchPullRequestChecks(
	octokit: Octokit,
	repository: {
		owner: string;
		name: string;
	},
	headSha: string,
): Promise<GitHubCheckContextNode[]> {
	const request = {
		owner: repository.owner,
		repo: repository.name,
		ref: headSha,
		per_page: CHECKS_PER_PAGE,
	};
	const [checkRuns, statuses] = await Promise.all([
		fetchEveryPage(async (page) => {
			const response = await octokit.rest.checks.listForRef({
				...request,
				page,
			});
			return response.data.check_runs;
		}),
		fetchEveryPage(async (page) => {
			const response = await octokit.rest.repos.listCommitStatusesForRef({
				...request,
				page,
			});
			return response.data;
		}),
	]);

	return toCheckContextNodes(checkRuns, statuses);
}

export interface BatchedPullRequest {
	node: GitHubPullRequestNode;
	reviewDecision: GitHubPullRequestReviewDecision;
	checks: GitHubCheckContextNode[];
	/** Null when the PR cannot be queued (closed, draft). */
	isInMergeQueue: boolean | null;
	/** The head has more checks than one page holds; `checks` is partial. */
	checksTruncated: boolean;
	checksCursor: string | null;
}

// Heads per query. Each one asks for up to 10 PRs with their head commit's
// checks, so the query stays a few points and far from GitHub's node limit.
export const BATCHED_PULL_REQUEST_HEADS_PER_QUERY = 10;

function checkFields(after: string) {
	return `statusCheckRollup { contexts(first: 100${after}) { pageInfo { hasNextPage endCursor } nodes {
__typename
... on CheckRun { name conclusion detailsUrl status startedAt completedAt }
... on StatusContext { context state targetUrl createdAt }
} } }`;
}

const BATCHED_PULL_REQUEST_FIELDS = `fragment BatchedPullRequest on PullRequest {
number title url state isDraft headRefName headRefOid isCrossRepository updatedAt mergedAt
headRepositoryOwner { login } headRepository { name }
mergeQueueEntry { id }
reviews(last: 100) { nodes { state submittedAt author { login } } }
commits(last: 1) { nodes { commit { ${checkFields("")} } } }
}`;

function batchedPullRequestsQuery(headCount: number): string {
	const variables = Array.from(
		{ length: headCount },
		(_, index) => `$h${index}:String!`,
	).join(",");
	const aliases = Array.from(
		{ length: headCount },
		(_, index) =>
			`h${index}: pullRequests(headRefName: $h${index}, first: 10, orderBy: {field: UPDATED_AT, direction: DESC}) { pageInfo { hasNextPage } nodes { ...BatchedPullRequest } }`,
	).join("\n");
	return `query($owner:String!,$name:String!,${variables}){repository(owner:$owner,name:$name){\n${aliases}\n}}\n${BATCHED_PULL_REQUEST_FIELDS}`;
}

function stringOrNull(value: unknown): string | null {
	return typeof value === "string" ? value : null;
}

function normalizeGraphqlCheckContext(raw: unknown): GitHubCheckContextNode {
	if (!isRecord(raw)) return null;
	if (raw.__typename === "CheckRun" && typeof raw.name === "string") {
		return {
			__typename: "CheckRun",
			name: raw.name,
			conclusion: stringOrNull(raw.conclusion),
			detailsUrl: stringOrNull(raw.detailsUrl),
			status: stringOrNull(raw.status) ?? "UNKNOWN",
			startedAt: stringOrNull(raw.startedAt),
			completedAt: stringOrNull(raw.completedAt),
			checkSuite: null,
		};
	}
	if (
		raw.__typename === "StatusContext" &&
		typeof raw.context === "string" &&
		typeof raw.state === "string"
	) {
		return {
			__typename: "StatusContext",
			context: raw.context,
			state: raw.state,
			targetUrl: stringOrNull(raw.targetUrl),
			createdAt: stringOrNull(raw.createdAt),
		};
	}
	return null;
}

function hasNextPage(connection: Record<string, unknown>): boolean {
	return (
		isRecord(connection.pageInfo) && connection.pageInfo.hasNextPage === true
	);
}

function normalizeBatchedPullRequest(raw: unknown): BatchedPullRequest | null {
	if (!isRecord(raw)) return null;
	const owner = isRecord(raw.headRepositoryOwner)
		? stringOrNull(raw.headRepositoryOwner.login)
		: null;
	const repoName = isRecord(raw.headRepository)
		? stringOrNull(raw.headRepository.name)
		: null;
	if (
		typeof raw.number !== "number" ||
		typeof raw.title !== "string" ||
		typeof raw.url !== "string" ||
		(raw.state !== "OPEN" &&
			raw.state !== "CLOSED" &&
			raw.state !== "MERGED") ||
		typeof raw.headRefName !== "string" ||
		typeof raw.headRefOid !== "string" ||
		!owner
	) {
		return null;
	}
	const node: GitHubPullRequestNode = {
		number: raw.number,
		title: raw.title,
		url: raw.url,
		state: raw.state,
		isDraft: raw.isDraft === true,
		headRefName: raw.headRefName,
		headRefOid: raw.headRefOid,
		isCrossRepository: raw.isCrossRepository === true,
		headRepositoryOwner: { login: owner },
		headRepository: repoName ? { name: repoName } : null,
		updatedAt: stringOrNull(raw.updatedAt) ?? new Date(0).toISOString(),
		mergedAt: parseMergedAt(stringOrNull(raw.mergedAt)),
	};

	const reviews = isRecord(raw.reviews) ? asArray(raw.reviews.nodes) : [];
	const restReviews: RestReview[] = reviews.filter(isRecord).map((review) => ({
		user: isRecord(review.author)
			? { login: stringOrNull(review.author.login) }
			: null,
		state: stringOrNull(review.state),
		submitted_at: stringOrNull(review.submittedAt),
	}));
	const commit = isRecord(raw.commits)
		? asArray(raw.commits.nodes).find(isRecord)?.commit
		: null;
	const rollup =
		isRecord(commit) && isRecord(commit.statusCheckRollup)
			? commit.statusCheckRollup
			: null;
	const contexts =
		rollup && isRecord(rollup.contexts) ? asArray(rollup.contexts.nodes) : [];

	return {
		node,
		reviewDecision: mapReviewDecision(restReviews, node.state),
		checks: contexts
			.map(normalizeGraphqlCheckContext)
			.filter((check) => check !== null),
		isInMergeQueue:
			node.state === "OPEN" && !node.isDraft
				? isRecord(raw.mergeQueueEntry)
				: null,
		checksCursor:
			isRecord(rollup?.contexts) && isRecord(rollup.contexts.pageInfo)
				? stringOrNull(rollup.contexts.pageInfo.endCursor)
				: null,
		checksTruncated:
			rollup !== null &&
			isRecord(rollup.contexts) &&
			hasNextPage(rollup.contexts),
	};
}

/**
 * Maps one batched response back to the requested heads, in order. A head the
 * response cannot answer is an `Error`, never "no pull request on this
 * branch": the branch name is shared with every fork, so a full page without
 * the requested head, or a node that cannot be read, proves nothing. Throws
 * when the response is not for these heads at all.
 */
export function parseBatchedPullRequests(
	data: unknown,
	heads: GitHubPullRequestHeadRef[],
): (BatchedPullRequest | null | Error)[] {
	const repository =
		isRecord(data) && isRecord(data.repository) ? data.repository : null;
	if (!repository) {
		throw new Error("Batched pull request lookup returned no repository");
	}
	return heads.map((head, index) => {
		const connection = repository[`h${index}`];
		if (!isRecord(connection) || !Array.isArray(connection.nodes)) {
			throw new Error(
				`Batched pull request lookup returned no result for ${head.branch}`,
			);
		}
		const nodes: unknown[] = connection.nodes;
		const requestedKey = headKey(head.owner, head.repo, head.branch);
		const normalized = nodes.map(normalizeBatchedPullRequest);
		const candidates = normalized.filter(
			(candidate): candidate is BatchedPullRequest =>
				candidate !== null &&
				headKey(
					candidate.node.headRepositoryOwner?.login,
					candidate.node.headRepository?.name,
					candidate.node.headRefName,
				) === requestedKey,
		);
		const open = candidates.find(
			(candidate) => candidate.node.state === "OPEN",
		);
		if (open) return open;
		// A PR from a deleted fork has no head owner and cannot be the request.
		const unreadable = normalized.some((candidate, nodeIndex) => {
			const raw = nodes[nodeIndex];
			return (
				candidate === null &&
				!(isRecord(raw) && raw.headRepositoryOwner === null)
			);
		});
		if (unreadable || hasNextPage(connection)) {
			return new Error(
				`Batched pull request lookup is incomplete for ${head.branch}`,
			);
		}
		return candidates[0] ?? null;
	});
}

function batchedPullRequestsVariables(
	repository: { owner: string; name: string },
	heads: GitHubPullRequestHeadRef[],
): Record<string, string> {
	const variables: Record<string, string> = {
		owner: repository.owner,
		name: repository.name,
	};
	heads.forEach((head, index) => {
		variables[`h${index}`] = head.branch;
	});
	return variables;
}

type RunQuery = (
	query: string,
	variables: Record<string, string>,
) => Promise<unknown>;

export async function fetchBatchedPullRequests(
	runQuery: RunQuery,
	repository: { owner: string; name: string },
	heads: GitHubPullRequestHeadRef[],
) {
	const data = await runQuery(
		batchedPullRequestsQuery(heads.length),
		batchedPullRequestsVariables(repository, heads),
	);
	const results = parseBatchedPullRequests(data, heads);
	const pending = new Map<
		number,
		{ pr: BatchedPullRequest; seen: Set<string> }
	>();
	results.forEach((pr, index) => {
		if (pr && !(pr instanceof Error) && pr.checksTruncated) {
			pending.set(index, { pr, seen: new Set() });
		}
	});

	while (pending.size) {
		const definitions = ["$owner:String!", "$name:String!"];
		const variables: Record<string, string> = {
			owner: repository.owner,
			name: repository.name,
		};
		const selections: string[] = [];
		for (const [index, { pr, seen }] of pending) {
			try {
				variables[`cursor${index}`] = checkRollupCursor(
					seen,
					pr.node.number,
					pr.checksCursor,
				);
			} catch {
				pending.delete(index);
				continue;
			}
			definitions.push(`$sha${index}:GitObjectID!, $cursor${index}:String!`);
			variables[`sha${index}`] = pr.node.headRefOid;
			selections.push(
				`h${index}:object(oid:$sha${index}) { ... on Commit { ${checkFields(`, after:$cursor${index}`)} } }`,
			);
		}
		if (!pending.size) break;
		// The runtime retries unfinished PRs over REST. Keep the completed heads in this batch.
		const page = await runQuery(
			`query(${definitions.join(",")}) { repository(owner:$owner,name:$name) { ${selections.join("\n")} } }`,
			variables,
		).catch(() => null);
		const repo =
			isRecord(page) && isRecord(page.repository) ? page.repository : null;
		for (const [index, { pr }] of pending) {
			const commit = repo?.[`h${index}`];
			const contexts =
				isRecord(commit) && isRecord(commit.statusCheckRollup)
					? commit.statusCheckRollup.contexts
					: null;
			if (
				!isRecord(contexts) ||
				!Array.isArray(contexts.nodes) ||
				!isRecord(contexts.pageInfo) ||
				typeof contexts.pageInfo.hasNextPage !== "boolean"
			) {
				pending.delete(index);
				continue;
			}
			pr.checks.push(
				...contexts.nodes
					.map(normalizeGraphqlCheckContext)
					.filter((node) => node !== null),
			);
			pr.checksCursor = stringOrNull(contexts.pageInfo.endCursor);
			pr.checksTruncated = contexts.pageInfo.hasNextPage;
			if (!pr.checksTruncated) pending.delete(index);
		}
	}
	return results;
}

export async function queryGitHubFromGh(
	execGh: ExecGh,
	query: string,
	variables: Record<string, string>,
) {
	const args = ["api", "graphql", "-f", `query=${query}`];
	for (const [key, value] of Object.entries(variables)) {
		args.push("-f", `${key}=${value}`);
	}
	const raw = await execGh(args);
	return isRecord(raw) ? raw.data : null;
}
