import { db } from "@superset/db/client";
import {
	automationRuns,
	cloudWorkspaces,
	environments,
	members,
} from "@superset/db/schema";
import {
	CLOUD_AGENT_PROMPT_MAX_LENGTH,
	supportsCloudAgentChat,
} from "@superset/shared/cloud-agent-launch";
import {
	SUPERSET_LAUNCH_SOURCE_HEADER,
	SUPERSET_USER_ID_HEADER,
} from "@superset/shared/host-routing";
import { and, eq } from "drizzle-orm";
import { resolveMachineSize } from "../../lib/billing/plan";
import { cloudAccess } from "../../lib/cloud-guards";
import {
	boxVcpus,
	environmentRepositoryRows,
	primaryRepository,
	sandboxHostSecretFor,
} from "../../lib/sandbox";
import { acpChatEnabled } from "../../lib/user-settings";
import {
	AUTOMATION_CREATE,
	sendCloudWorkspaceCreated,
	sendCloudWorkspaceCreateFailed,
} from "../cloud-workspace/activation";
import { isBurstRefusal } from "../cloud-workspace/burst-limit";
import { assertMayBoot } from "../cloud-workspace/meter";
import { startCloudWorkspace } from "../cloud-workspace/start";
import { failCloudWorkspace } from "../cloud-workspace/transition";
import { wakeCloudWorkspace } from "../cloud-workspace/wake";
import {
	hasRepeatedWakeFailures,
	WakeReadinessError,
} from "../cloud-workspace/wake-readiness";
import type { DispatchableAutomation } from "./dispatch";
import { launchAgentSession } from "./hostSession";
import {
	HostTimeoutError,
	hostServiceMutation,
	hostServiceQuery,
} from "./relay-client";
import {
	type AgentRunResult,
	nonForkPullRequest,
	type PreviousRunSession,
	pinCreatedWorkspace,
	previousRunSession,
	RunFailure,
	type RunWorkspace,
	replacePin,
} from "./run";

export const CLOUD_DISPATCH_DEADLINE_MS = 30_000;

const STRANDED_PROVISIONING_MS = 10 * 60_000;

type CloudWorkspaceRow = typeof cloudWorkspaces.$inferSelect;

type RunInCloudArgs = {
	automation: DispatchableAutomation;
	runId: string;
	prompt: string;
	event: {
		provider: string;
		repositoryId: string | null;
		payload: unknown;
	} | null;
	placed: (workspace: RunWorkspace | null) => void;
};

type Launch =
	| {
			kind: "pinned";
			row: CloudWorkspaceRow;
			hostTarget: string;
			headers: Record<string, string>;
			previous: PreviousRunSession | undefined;
	  }
	| { kind: "new"; environmentId: string; branch: string | undefined };

/**
 * Runs the agent in the pinned cloud workspace, woken and reached directly (a sandbox is never on
 * the relay). With no pin, or a pin that is gone, a new workspace starts and becomes the pin.
 */
export async function runInCloud(
	args: RunInCloudArgs,
): Promise<AgentRunResult | null> {
	// The deadline bounds getting ready; sending the agent or starting the box is never cut off.
	const launch = await withDeadline(
		prepareLaunch(args),
		CLOUD_DISPATCH_DEADLINE_MS,
		args.automation.cloudWorkspaceId,
	);
	const { automation, prompt, placed, runId } = args;

	const chat = await acpChatEnabled(automation.ownerUserId);
	if (launch.kind === "pinned") {
		const target = { baseUrl: launch.hostTarget, headers: launch.headers };
		return launchAgentSession(
			{
				mutation: <TOutput>(procedure: string, input: object) =>
					sandboxAnswer(
						hostServiceMutation<object, TOutput>(target, procedure, input),
					),
				query: <TOutput>(procedure: string, input: object) =>
					sandboxAnswer(
						hostServiceQuery<object, TOutput>(target, procedure, input),
					),
			},
			{
				workspaceId: launch.row.id,
				agent: automation.agent,
				model: automation.model,
				prompt,
				chat: chat && supportsCloudAgentChat(automation.agent),
				previous: launch.previous,
			},
		);
	}

	const created = await startCloudWorkspace({
		organizationId: automation.organizationId,
		userId: automation.ownerUserId,
		environmentId: launch.environmentId,
		name: automation.name.slice(0, 200),
		branch: launch.branch,
		launch: {
			agent: automation.agent,
			model: automation.model ?? undefined,
			prompt,
			automationRunId: runId,
		},
		chat,
		tags: automation.tags,
		machineSize: automation.machineSize
			? (
					await resolveMachineSize(
						automation.organizationId,
						automation.machineSize,
					)
				)?.name
			: undefined,
		beforeProvision: async (workspaceId) => {
			placed({ cloudWorkspaceId: workspaceId });
			const bound = await db
				.update(automationRuns)
				.set({ cloudWorkspaceId: workspaceId })
				.where(
					and(
						eq(automationRuns.id, runId),
						eq(automationRuns.organizationId, automation.organizationId),
						eq(automationRuns.status, "dispatching"),
					),
				)
				.returning({ id: automationRuns.id });
			if (bound.length === 0)
				throw new RunFailure("automation run is no longer dispatching", null);
		},
	}).catch((error: unknown) => {
		sendCloudWorkspaceCreateFailed({
			userId: automation.ownerUserId,
			organizationId: automation.organizationId,
			origin: AUTOMATION_CREATE,
			error,
		});
		throw error;
	});
	placed({ cloudWorkspaceId: created.id });
	void sendCloudWorkspaceCreated({
		userId: automation.ownerUserId,
		workspace: created,
		origin: AUTOMATION_CREATE,
		agent: automation.agent,
		projectId: automation.v2ProjectId,
	});
	if (automation.cloudWorkspaceId) {
		await replacePin(
			automation.id,
			{ cloudWorkspaceId: automation.cloudWorkspaceId },
			created.id,
		);
	} else if (automation.reuseWorkspace) {
		await pinCreatedWorkspace(automation.id, { cloudWorkspaceId: created.id });
	}
	return null;
}

/** A sandbox that goes silent is a cloud workspace that was not ready, not a device to check. */
export function sandboxAnswer<T>(call: Promise<T>): Promise<T> {
	return call.catch((err) => {
		if (!(err instanceof HostTimeoutError)) throw err;
		throw new RunFailure(err.message, "cloud_not_ready");
	});
}

export async function withDeadline<T>(
	work: Promise<T>,
	deadlineMs = CLOUD_DISPATCH_DEADLINE_MS,
	workspaceId?: string | null,
): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const elapsed = Symbol("deadline");
	const deadline = new Promise<typeof elapsed>((resolve) => {
		timer = setTimeout(() => resolve(elapsed), deadlineMs);
	});
	const result = await Promise.race([work, deadline]).finally(() =>
		clearTimeout(timer),
	);
	if (result !== elapsed) return result;
	const repeated =
		workspaceId &&
		(await hasRepeatedWakeFailures(workspaceId).catch(() => false));
	throw new RunFailure(
		`the cloud workspace should have started but did not answer within ${deadlineMs / 1000} seconds`,
		"cloud_not_ready",
		!repeated,
	);
}

async function prepareLaunch({
	automation,
	prompt,
	event,
	placed,
}: RunInCloudArgs): Promise<Launch> {
	await assertOwnerMayUseCloud(automation);

	if (automation.cloudWorkspaceId) {
		placed({ cloudWorkspaceId: automation.cloudWorkspaceId });
	}
	const pinned = automation.cloudWorkspaceId
		? await reachablePin(automation.cloudWorkspaceId)
		: null;
	if (pinned) {
		const previous = automation.continueAgentSession
			? await previousRunSession(automation.id, {
					cloudWorkspaceId: pinned.row.id,
				})
			: undefined;
		const headers = {
			authorization: `Bearer ${await sandboxHostSecretFor(pinned.row.id)}`,
			[SUPERSET_USER_ID_HEADER]: automation.ownerUserId,
			[SUPERSET_LAUNCH_SOURCE_HEADER]: "automation",
		};
		// Listing the agents adds the built-in ones. Without this, `agents.run` fails
		// on a box that never ran an agent.
		await fetch(`${pinned.hostTarget}/trpc/settings.agentConfigs.list`, {
			headers,
			signal: AbortSignal.timeout(10_000),
		});
		return { kind: "pinned", ...pinned, headers, previous };
	}

	placed(null);
	if (!automation.environmentId) {
		throw new RunFailure(
			"the automation has no environment to start a cloud workspace from",
			"cloud_environment_unusable",
		);
	}
	if (prompt.length > CLOUD_AGENT_PROMPT_MAX_LENGTH) {
		throw new RunFailure(
			`the prompt is ${prompt.length} characters; a new cloud workspace takes at most ${CLOUD_AGENT_PROMPT_MAX_LENGTH}`,
			null,
		);
	}
	return {
		kind: "new",
		environmentId: automation.environmentId,
		branch: event
			? await pullRequestBranch(event, automation.environmentId)
			: undefined,
	};
}

async function assertOwnerMayUseCloud(
	automation: DispatchableAutomation,
): Promise<void> {
	const [membership] = await db
		.select({ id: members.id })
		.from(members)
		.where(
			and(
				eq(members.userId, automation.ownerUserId),
				eq(members.organizationId, automation.organizationId),
			),
		)
		.limit(1);
	if (!membership) {
		throw new RunFailure(
			"the automation's owner is no longer a member of this organization",
			"cloud_access_denied",
		);
	}
	const { enabled } = await cloudAccess(
		{ principal: { userId: automation.ownerUserId }, session: null },
		automation.organizationId,
	);
	if (!enabled) {
		throw new RunFailure(
			"the automation's owner can no longer use cloud workspaces",
			"cloud_access_denied",
		);
	}
}

/** The pinned cloud workspace, awake, or null when it is gone. */
export async function reachablePin(
	cloudWorkspaceId: string,
): Promise<{ row: CloudWorkspaceRow; hostTarget: string } | null> {
	const row = await db.query.cloudWorkspaces.findFirst({
		where: eq(cloudWorkspaces.id, cloudWorkspaceId),
	});
	if (!row || row.status === "archived" || row.status === "failed") {
		return null;
	}
	if (row.status === "provisioning") {
		if (Date.now() - row.updatedAt.getTime() > STRANDED_PROVISIONING_MS) {
			const failed = await failCloudWorkspace({
				box: row.providerSandboxId,
				scope: { cloudWorkspaceId: row.id, organizationId: row.organizationId },
				from: ["provisioning"],
				reason: "create_failed",
				error: new Error("A pinned workspace stayed in provisioning"),
			});
			return failed ? null : reachablePin(cloudWorkspaceId);
		}
		throw new RunFailure(
			"the pinned cloud workspace is still provisioning",
			"cloud_not_ready",
			true,
		);
	}
	if (row.status === "asleep") {
		await assertMayBoot(row.organizationId, await boxVcpus(row));
	}
	const { hostTarget } = await wakeCloudWorkspace(row, {
		caller: "automation.dispatch",
	}).catch((error) => {
		if (error instanceof WakeReadinessError) {
			throw new RunFailure(error.message, "cloud_not_ready", error.retryable);
		}
		if (!isBurstRefusal(error)) throw error;
		throw new RunFailure(
			"too many cloud workspaces are starting at once",
			"cloud_not_ready",
			true,
		);
	});
	return { row, hostTarget };
}

/** The event's pull request branch, only when the event is about the environment's primary repository. */
async function pullRequestBranch(
	event: { provider: string; repositoryId: string | null; payload: unknown },
	environmentId: string,
): Promise<string | undefined> {
	const pullRequest = nonForkPullRequest(event);
	if (!pullRequest?.headRef || event.repositoryId === null) return undefined;
	const environment = await db.query.environments.findFirst({
		where: eq(environments.id, environmentId),
		columns: { primaryRepositoryId: true },
	});
	const primary = primaryRepository(
		await environmentRepositoryRows(environmentId),
		environment?.primaryRepositoryId,
	);
	return primary?.repoId === event.repositoryId
		? pullRequest.headRef
		: undefined;
}
