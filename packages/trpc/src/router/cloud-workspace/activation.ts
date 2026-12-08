import { waitUntil } from "@vercel/functions";
import { isI18nErrorCause } from "../../i18n-error";
import { posthog } from "../../lib/analytics";
import type { TRPCContext } from "../../trpc";
import { priorCloudWorkspaceDays } from "./prior-cloud-days";

const FAILURE_REASONS: Record<string, string> = {
	"serverError.cloudWorkspace.cloudSandboxesAreInternalOnly": "needs_paid_plan",
	"serverError.cloudWorkspace.cloudNeedsPaidPlan": "needs_paid_plan",
	"serverError.cloudWorkspace.usageLimitReached": "usage_limit",
	"serverError.cloudWorkspace.environmentNotFound": "environment_unavailable",
	"serverError.cloudWorkspace.machineSizeNotAvailable": "machine_size",
	"serverError.cloudWorkspace.environmentHasNoRepositories": "no_repos",
	"serverError.cloudWorkspace.githubRepositoryOutOfReach": "repo_access",
};

export function cloudCreateFailureReason(error: unknown): string {
	const cause = (error as { cause?: unknown } | null)?.cause;
	return (isI18nErrorCause(cause) && FAILURE_REASONS[cause.i18nKey]) || "other";
}

type CreateContext = Pick<
	TRPCContext,
	"client" | "agentCaller" | "sandboxCaller"
>;

export function cloudActivationTracking(
	ctx: CreateContext,
	{ userId, organizationId }: { userId: string; organizationId: string },
) {
	const person =
		!ctx.agentCaller &&
		!ctx.sandboxCaller &&
		!ctx.client?.agent &&
		!ctx.client?.telemetryOff;
	const base = {
		host_kind: "cloud",
		source: "api",
		surface: ctx.client?.product ?? "web",
	};
	const groups = { organization: organizationId };

	return {
		failed(error: unknown): never {
			if (person) {
				posthog.capture({
					distinctId: userId,
					event: "workspace_create_failed",
					properties: { ...base, reason: cloudCreateFailureReason(error) },
					groups,
				});
				waitUntil(posthog.flush().catch(() => {}));
			}
			throw error;
		},

		created(): Promise<void> {
			if (!person) return Promise.resolve();
			const sent = priorCloudWorkspaceDays(userId)
				.then((days) => {
					posthog.capture({
						distinctId: userId,
						event: "workspace_created",
						properties: { ...base, prior_cloud_workspace_days: days },
						groups,
					});
					return posthog.flush();
				})
				.catch((error) =>
					console.error(
						"[cloud-workspace] could not send the create to analytics",
						error,
					),
				);
			waitUntil(sent);
			return sent;
		},
	};
}
