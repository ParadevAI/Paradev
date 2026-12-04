import type { db } from "@superset/db/client";
import { githubPullRequests } from "@superset/db/schema";
import { lte } from "drizzle-orm";

export interface WebhookPullRequest {
	number: number;
	node_id: string;
	head: { ref: string; sha: string };
	base: { ref: string };
	title: string;
	html_url: string;
	user: { login?: string; avatar_url?: string } | null;
	state: string;
	draft?: boolean;
	additions?: number;
	deletions?: number;
	changed_files?: number;
	merged_at: string | null;
	closed_at: string | null;
	updated_at: string;
}

export function upsertPullRequestQuery(
	executor: typeof db,
	repo: { id: string; organizationId: string },
	pr: WebhookPullRequest,
) {
	const upstreamUpdatedAt = new Date(pr.updated_at);
	return executor
		.insert(githubPullRequests)
		.values({
			repositoryId: repo.id,
			organizationId: repo.organizationId,
			prNumber: pr.number,
			nodeId: pr.node_id,
			headBranch: pr.head.ref,
			headSha: pr.head.sha,
			baseBranch: pr.base.ref,
			title: pr.title,
			url: pr.html_url,
			authorLogin: pr.user?.login ?? "unknown",
			authorAvatarUrl: pr.user?.avatar_url ?? null,
			state: pr.state,
			isDraft: pr.draft ?? false,
			additions: pr.additions ?? 0,
			deletions: pr.deletions ?? 0,
			changedFiles: pr.changed_files ?? 0,
			checksStatus: "none",
			mergedAt: pr.merged_at ? new Date(pr.merged_at) : null,
			closedAt: pr.closed_at ? new Date(pr.closed_at) : null,
			updatedAt: upstreamUpdatedAt,
		})
		.onConflictDoUpdate({
			target: [githubPullRequests.repositoryId, githubPullRequests.prNumber],
			set: {
				organizationId: repo.organizationId,
				headBranch: pr.head.ref,
				headSha: pr.head.sha,
				baseBranch: pr.base.ref,
				title: pr.title,
				state: pr.state,
				isDraft: pr.draft ?? false,
				additions: pr.additions ?? 0,
				deletions: pr.deletions ?? 0,
				changedFiles: pr.changed_files ?? 0,
				mergedAt: pr.merged_at ? new Date(pr.merged_at) : null,
				closedAt: pr.closed_at ? new Date(pr.closed_at) : null,
				lastSyncedAt: new Date(),
				updatedAt: upstreamUpdatedAt,
			},
			setWhere: lte(githubPullRequests.updatedAt, upstreamUpdatedAt),
		});
}
