import type { EmitterWebhookEvent } from "@octokit/webhooks";
import { Webhooks } from "@octokit/webhooks";
import { db, dbWs } from "@superset/db/client";
import {
	cloudWorkspacePullRequests,
	cloudWorkspaceRepositories,
	cloudWorkspaces,
	githubInstallations,
	githubPullRequests,
	githubRepositories,
} from "@superset/db/schema";
import { queueRulesReapply } from "@superset/trpc/lib/sandbox";
import { nudge } from "@superset/trpc/realtime";
import { and, eq, lte } from "drizzle-orm";

import { env } from "@/env";
import { mergeCheckRun, type StoredCheck } from "./utils/mergeCheckRun";
import {
	upsertPullRequestQuery,
	type WebhookPullRequest,
} from "./utils/upsertPullRequestQuery";

export const webhooks = new Webhooks({ secret: env.GH_WEBHOOK_SECRET });

webhooks.on(
	"installation.deleted",
	async ({ payload }: EmitterWebhookEvent<"installation.deleted">) => {
		console.log(
			"[github/webhook] Installation deleted:",
			payload.installation.id,
		);
		await db
			.delete(githubInstallations)
			.where(
				eq(githubInstallations.installationId, String(payload.installation.id)),
			);
	},
);

webhooks.on(
	"installation.suspend",
	async ({ payload }: EmitterWebhookEvent<"installation.suspend">) => {
		console.log(
			"[github/webhook] Installation suspended:",
			payload.installation.id,
		);
		await db
			.update(githubInstallations)
			.set({ suspended: true, suspendedAt: new Date() })
			.where(
				eq(githubInstallations.installationId, String(payload.installation.id)),
			);
	},
);

webhooks.on(
	"installation.unsuspend",
	async ({ payload }: EmitterWebhookEvent<"installation.unsuspend">) => {
		console.log(
			"[github/webhook] Installation unsuspended:",
			payload.installation.id,
		);
		const installations = await db
			.update(githubInstallations)
			.set({ suspended: false, suspendedAt: null })
			.where(
				eq(githubInstallations.installationId, String(payload.installation.id)),
			)
			.returning({ organizationId: githubInstallations.organizationId });
		for (const { organizationId } of installations) {
			await queueRulesReapply({ organizationId });
		}
	},
);

webhooks.on(
	"installation_repositories.added",
	async ({
		payload,
	}: EmitterWebhookEvent<"installation_repositories.added">) => {
		const [installation] = await db
			.select()
			.from(githubInstallations)
			.where(
				eq(githubInstallations.installationId, String(payload.installation.id)),
			)
			.limit(1);

		if (!installation) {
			console.warn(
				"[github/webhook] Installation not found:",
				payload.installation.id,
			);
			return;
		}

		for (const repo of payload.repositories_added) {
			const [owner, name] = repo.full_name.split("/");
			console.log("[github/webhook] Repository added:", repo.full_name);

			await db
				.insert(githubRepositories)
				.values({
					installationId: installation.id,
					organizationId: installation.organizationId,
					repoId: String(repo.id),
					owner: owner ?? "",
					name: name ?? repo.name,
					fullName: repo.full_name,
					defaultBranch: "main",
					isPrivate: repo.private,
				})
				.onConflictDoUpdate({
					target: [githubRepositories.repoId],
					set: {
						installationId: installation.id,
						organizationId: installation.organizationId,
						owner: owner ?? "",
						name: name ?? repo.name,
						fullName: repo.full_name,
						isPrivate: repo.private,
						updatedAt: new Date(),
					},
				});
		}
	},
);

webhooks.on(
	"installation_repositories.removed",
	async ({
		payload,
	}: EmitterWebhookEvent<"installation_repositories.removed">) => {
		for (const repo of payload.repositories_removed) {
			console.log("[github/webhook] Repository removed:", repo.full_name);
			await db
				.delete(githubRepositories)
				.where(eq(githubRepositories.repoId, String(repo.id)));
		}
	},
);

async function nudgeCloudWorkspacesShowing(
	repo: { id: string; organizationId: string },
	pullRequest: { number: number; headBranch: string },
) {
	const [linked, onBranch] = await Promise.all([
		db
			.select({ id: cloudWorkspacePullRequests.cloudWorkspaceId })
			.from(cloudWorkspacePullRequests)
			.where(
				and(
					eq(cloudWorkspacePullRequests.repositoryId, repo.id),
					eq(cloudWorkspacePullRequests.prNumber, pullRequest.number),
				),
			)
			.limit(1),
		db
			.select({ id: cloudWorkspaces.id })
			.from(cloudWorkspaceRepositories)
			.innerJoin(
				cloudWorkspaces,
				eq(cloudWorkspaceRepositories.cloudWorkspaceId, cloudWorkspaces.id),
			)
			.where(
				and(
					eq(cloudWorkspaceRepositories.repositoryId, repo.id),
					eq(cloudWorkspaces.branch, pullRequest.headBranch),
				),
			)
			.limit(1),
	]);
	if (linked.length > 0 || onBranch.length > 0) {
		nudge(repo.organizationId, "pull_requests");
	}
}

async function upsertPullRequest(
	repo: { id: string; organizationId: string },
	pr: WebhookPullRequest,
) {
	await upsertPullRequestQuery(db, repo, pr);
	await nudgeCloudWorkspacesShowing(repo, {
		number: pr.number,
		headBranch: pr.head.ref,
	});
}

webhooks.on(
	[
		"pull_request.opened",
		"pull_request.synchronize",
		"pull_request.edited",
		"pull_request.reopened",
		"pull_request.ready_for_review",
		"pull_request.converted_to_draft",
	],
	async ({
		payload,
	}: EmitterWebhookEvent<
		| "pull_request.opened"
		| "pull_request.synchronize"
		| "pull_request.edited"
		| "pull_request.reopened"
		| "pull_request.ready_for_review"
		| "pull_request.converted_to_draft"
	>) => {
		const { pull_request: pr, repository } = payload;

		const [repo] = await db
			.select()
			.from(githubRepositories)
			.where(eq(githubRepositories.repoId, String(repository.id)))
			.limit(1);

		if (!repo) {
			console.warn("[github/webhook] Repository not found:", repository.id);
			return;
		}

		console.log(
			`[github/webhook] PR ${payload.action}:`,
			`${repository.full_name}#${pr.number}`,
		);

		await upsertPullRequest(repo, pr);
	},
);

webhooks.on(
	"pull_request.closed",
	async ({ payload }: EmitterWebhookEvent<"pull_request.closed">) => {
		const { pull_request: pr, repository } = payload;

		const [repo] = await db
			.select()
			.from(githubRepositories)
			.where(eq(githubRepositories.repoId, String(repository.id)))
			.limit(1);

		if (!repo) {
			console.warn("[github/webhook] Repository not found:", repository.id);
			return;
		}

		console.log(
			"[github/webhook] PR closed:",
			`${repository.full_name}#${pr.number}`,
		);

		await upsertPullRequest(repo, pr);
	},
);

webhooks.on(
	"pull_request_review.submitted",
	async ({ payload }: EmitterWebhookEvent<"pull_request_review.submitted">) => {
		const { review, pull_request: pr, repository } = payload;

		const [repo] = await db
			.select()
			.from(githubRepositories)
			.where(eq(githubRepositories.repoId, String(repository.id)))
			.limit(1);

		if (!repo) {
			console.warn("[github/webhook] Repository not found:", repository.id);
			return;
		}

		const reviewDecision =
			review.state === "approved"
				? "APPROVED"
				: review.state === "changes_requested"
					? "CHANGES_REQUESTED"
					: null;

		if (!reviewDecision) return;

		console.log(
			`[github/webhook] PR review ${review.state}:`,
			`${repository.full_name}#${pr.number}`,
		);

		const upstreamUpdatedAt = new Date(pr.updated_at);
		const result = await db
			.update(githubPullRequests)
			.set({
				reviewDecision,
				lastSyncedAt: new Date(),
				updatedAt: upstreamUpdatedAt,
			})
			.where(
				and(
					eq(githubPullRequests.repositoryId, repo.id),
					eq(githubPullRequests.prNumber, pr.number),
					lte(githubPullRequests.updatedAt, upstreamUpdatedAt),
				),
			)
			.returning({ id: githubPullRequests.id });

		if (result.length === 0) {
			console.log(
				`[github/webhook] PR not found for review, upserting:`,
				`${repository.full_name}#${pr.number}`,
			);
			await upsertPullRequest(repo, pr);
			await db
				.update(githubPullRequests)
				.set({ reviewDecision })
				.where(
					and(
						eq(githubPullRequests.repositoryId, repo.id),
						eq(githubPullRequests.prNumber, pr.number),
						lte(githubPullRequests.updatedAt, upstreamUpdatedAt),
					),
				);
		}
		await nudgeCloudWorkspacesShowing(repo, {
			number: pr.number,
			headBranch: pr.head.ref,
		});
	},
);

webhooks.on(
	["check_run.created", "check_run.completed", "check_run.rerequested"],
	async ({
		payload,
	}: EmitterWebhookEvent<
		"check_run.created" | "check_run.completed" | "check_run.rerequested"
	>) => {
		const { check_run: checkRun, repository } = payload;

		const [repo] = await db
			.select()
			.from(githubRepositories)
			.where(eq(githubRepositories.repoId, String(repository.id)))
			.limit(1);

		if (!repo) {
			console.warn("[github/webhook] Repository not found:", repository.id);
			return;
		}

		for (const pr of checkRun.pull_requests) {
			console.log(
				`[github/webhook] Check ${checkRun.status}/${checkRun.conclusion}:`,
				`${repository.full_name}#${pr.number} - ${checkRun.name}`,
			);
			const updated = await dbWs.transaction(async (tx) => {
				const [currentPr] = await tx
					.select({
						id: githubPullRequests.id,
						prNumber: githubPullRequests.prNumber,
						headBranch: githubPullRequests.headBranch,
						checks: githubPullRequests.checks,
					})
					.from(githubPullRequests)
					.where(
						and(
							eq(githubPullRequests.repositoryId, repo.id),
							eq(githubPullRequests.prNumber, pr.number),
						),
					)
					.limit(1)
					.for("update");

				if (!currentPr) return null;

				const { checks, checksStatus, changed } = mergeCheckRun(
					(currentPr.checks as StoredCheck[] | null) ?? [],
					checkRun,
				);
				if (!changed) return null;

				await tx
					.update(githubPullRequests)
					.set({ checks, checksStatus, lastSyncedAt: new Date() })
					.where(eq(githubPullRequests.id, currentPr.id));
				return currentPr;
			});

			if (!updated) continue;

			await nudgeCloudWorkspacesShowing(repo, {
				number: updated.prNumber,
				headBranch: updated.headBranch,
			});
		}
	},
);
