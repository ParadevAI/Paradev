import { waitUntil } from "@vercel/functions";
import { isI18nErrorCause } from "../../i18n-error";
import { posthog } from "../../lib/analytics";
import type { TRPCContext } from "../../trpc";
import { environmentSource } from "./environment-source";
import { priorCloudWorkspaceDays } from "./prior-cloud-days";

const FAILURE_REASONS = new Map([
	[
		"serverError.cloudWorkspace.cloudSandboxesAreInternalOnly",
		"needs_paid_plan",
	],
	["serverError.cloudWorkspace.cloudNeedsPaidPlan", "needs_paid_plan"],
	["serverError.cloudWorkspace.usageLimitReached", "usage_limit"],
	["serverError.cloudWorkspace.environmentNotFound", "environment_unavailable"],
	["serverError.cloudWorkspace.machineSizeNotAvailable", "machine_size"],
	["serverError.cloudWorkspace.environmentHasNoRepositories", "no_repos"],
	["serverError.cloudWorkspace.environmentHasNoTemplate", "no_template"],
	[
		"serverError.cloudWorkspace.environmentPredatesDrives",
		"environment_unavailable",
	],
	["serverError.cloudWorkspace.githubRepositoryOutOfReach", "repo_access"],
]);

export function cloudCreateFailureReason(error: unknown): string {
	const cause = (error as { cause?: unknown } | null)?.cause;
	return (
		(isI18nErrorCause(cause) && FAILURE_REASONS.get(cause.i18nKey)) || "other"
	);
}

export interface CloudCreateOrigin {
	trigger: "user" | "agent" | "automation" | "agent_task";
	surface: string;
}

export const AUTOMATION_CREATE: CloudCreateOrigin = {
	trigger: "automation",
	surface: "automation",
};
export const DEV_TASK_CREATE: CloudCreateOrigin = {
	trigger: "agent_task",
	surface: "dev",
};

const MCP_ORIGINS = new Map<string, CloudCreateOrigin>([
	["slack-agent", { trigger: "user", surface: "slack" }],
	["dev", DEV_TASK_CREATE],
]);

type CreateContext = Pick<
	TRPCContext,
	"client" | "agentCaller" | "sandboxCaller"
>;

export function cloudCreateOrigin(
	ctx: CreateContext,
	{ fromOnboarding, move }: { fromOnboarding: boolean; move: boolean },
): CloudCreateOrigin {
	if (ctx.agentCaller) {
		return (
			MCP_ORIGINS.get(ctx.agentCaller.label ?? "") ?? {
				trigger: "agent",
				surface: "mcp",
			}
		);
	}
	const surface = ctx.client?.product ?? "web";
	if (ctx.sandboxCaller || ctx.client?.agent) {
		return { trigger: "agent", surface };
	}
	if (move) return { trigger: "user", surface: "move" };
	return { trigger: "user", surface: fromOnboarding ? "onboarding" : surface };
}

interface CreatedCloudWorkspace {
	id: string;
	organizationId: string;
	environmentId: string;
	branch: string;
	createdAt: Date;
}

export function sendCloudWorkspaceCreated({
	userId,
	workspace,
	origin,
	agent,
	projectId = null,
}: {
	userId: string;
	workspace: CreatedCloudWorkspace;
	origin: CloudCreateOrigin;
	agent: string | null;
	projectId?: string | null;
}): Promise<void> {
	const sent = Promise.all([
		priorCloudWorkspaceDays(userId, workspace.createdAt),
		environmentSource(workspace.environmentId).catch(() => ({
			projectId: null,
			repositoryId: null,
		})),
	])
		.then(([days, source]) => {
			posthog.capture({
				distinctId: userId,
				event: "workspace_created",
				properties: {
					workspace_id: workspace.id,
					organization_id: workspace.organizationId,
					project_id: projectId ?? source.projectId,
					environment_id: workspace.environmentId,
					repository_id: source.repositoryId,
					branch: workspace.branch,
					host_kind: "cloud",
					source: "api",
					trigger: origin.trigger,
					surface: origin.surface,
					prior_cloud_workspace_days: days,
					agent,
					...(origin.surface === "onboarding"
						? { $set: { pro_onboarding_used: true } }
						: {}),
				},
				groups: { organization: workspace.organizationId },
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
}

export function sendCloudWorkspaceCreateFailed({
	userId,
	organizationId,
	origin,
	error,
}: {
	userId: string;
	organizationId: string;
	origin: CloudCreateOrigin;
	error: unknown;
}): void {
	posthog.capture({
		distinctId: userId,
		event: "workspace_create_failed",
		properties: {
			host_kind: "cloud",
			source: "api",
			trigger: origin.trigger,
			surface: origin.surface,
			reason: cloudCreateFailureReason(error),
		},
		groups: { organization: organizationId },
	});
	waitUntil(posthog.flush().catch(() => {}));
}

export function cloudActivationTracking(
	ctx: CreateContext,
	{
		userId,
		organizationId,
		fromOnboarding,
		move,
	}: {
		userId: string;
		organizationId: string;
		fromOnboarding: boolean;
		move: boolean;
	},
) {
	const send = !ctx.client?.telemetryOff;
	const origin = cloudCreateOrigin(ctx, { fromOnboarding, move });

	return {
		failed(error: unknown): never {
			if (send) {
				sendCloudWorkspaceCreateFailed({
					userId,
					organizationId,
					origin,
					error,
				});
			}
			throw error;
		},

		created(
			workspace: CreatedCloudWorkspace,
			{ agent, projectId }: { agent: string | null; projectId: string | null },
		) {
			if (!send) return Promise.resolve();
			return sendCloudWorkspaceCreated({
				userId,
				workspace,
				origin,
				agent,
				projectId,
			});
		},
	};
}
