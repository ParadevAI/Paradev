import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import {
	cloudWorkspaces,
	cloudWorkspaceTags,
	DRIVE_VERSION,
	environments,
	tasks,
} from "@superset/db/schema";
import {
	type CloudAgentLaunch,
	describeCloudAgentLaunch,
	supportsCloudAgentChat,
} from "@superset/shared/cloud-agent-launch";
import { CLOUD_WORKSPACE_START_TRANSACTION } from "@superset/shared/constants";
import { waitUntil } from "@vercel/functions";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { anchorAttachments } from "../../lib/attachments";
import { resolveMachineSize } from "../../lib/billing/plan";
import { logControl } from "../../lib/control-log";
import {
	githubRepositoriesOutOfReach,
	githubUserTokenFor,
} from "../../lib/github-user";
import { nudge } from "../../lib/realtime";
import {
	environmentRepositoryRows,
	primaryRepository,
	recordWorkspaceRepositories,
	workspaceBranchName,
} from "../../lib/sandbox";
import { pushWorkspaceAccess } from "../../lib/workspace-access";
import { userError } from "../../trpc";
import { recordCloudWorkspaceActivity } from "./activity";
import { publishCloudWorkspaceJob } from "./jobs";
import { assertMayBoot } from "./meter";
import {
	FALLBACK_NAME,
	type ProvisionCloudWorkspaceInput,
	provisionCloudWorkspace,
	sandboxNameFor,
	workspaceTemplateMissing,
} from "./provision";
import { queuedLaunch } from "./queued-launch";
import { linkTask } from "./record";
import { transitionCloudWorkspace } from "./transition";

/** An environment this user may start a workspace from, or a user-facing NOT_FOUND. */
export async function loadUsableEnvironment(args: {
	organizationId: string;
	userId: string;
	environmentId: string;
}) {
	const environment = await db.query.environments.findFirst({
		where: and(
			eq(environments.id, args.environmentId),
			eq(environments.organizationId, args.organizationId),
			isNull(environments.archivedAt),
		),
	});
	if (
		!environment ||
		(environment.scope === "personal" &&
			environment.createdByUserId !== args.userId)
	) {
		throw userError({
			code: "NOT_FOUND",
			message: "Environment not found in this organization",
			i18nKey: "serverError.cloudWorkspace.environmentNotFound",
		});
	}
	return environment;
}

/** A workspace provisioned on an environment from before drives would have none, and could never wake. */
export function assertEnvironmentHasDrives(environment: {
	version: number;
}): void {
	if (environment.version >= DRIVE_VERSION) return;
	throw userError({
		code: "PRECONDITION_FAILED",
		message:
			"This environment uses the old storage layout, so it can no longer start workspaces. Create a new environment, then start the workspace from it",
		i18nKey: "serverError.cloudWorkspace.environmentPredatesDrives",
	});
}

export function machineSizeNotAvailable(name: string | undefined) {
	return userError({
		code: "BAD_REQUEST",
		message: `Machine size "${name}" is not available for this organization`,
		i18nKey: "serverError.cloudWorkspace.machineSizeNotAvailable",
	});
}

export async function assertMachineSizeOffered(
	organizationId: string,
	name: string | null | undefined,
): Promise<void> {
	if (!name) return;
	if (!(await resolveMachineSize(organizationId, name))) {
		throw machineSizeNotAvailable(name);
	}
}

/**
 * Records a cloud workspace and provisions its sandbox after the response.
 *
 * Returns as soon as the row exists — in `provisioning`, with no sandbox
 * behind it yet — because the caller never waits on a sandbox: a person opens
 * the workspace on this id and watches the provisioning screen, and an
 * automation's run is done once `launch` is queued for first boot.
 *
 * The row is still written **before** anything is provisioned, so a crash
 * mid-provision leaves a `provisioning` row we can reconcile, rather than
 * an orphaned sandbox nothing references.
 */
export async function startCloudWorkspace(args: StartCloudWorkspaceInput) {
	try {
		return await Sentry.startSpan(
			{
				name: CLOUD_WORKSPACE_START_TRANSACTION,
				op: "function",
				forceTransaction: true,
			},
			async (span) => {
				const row = await start(args);
				span.setAttribute("cloud_workspace.id", row.id);
				return row;
			},
		);
	} finally {
		waitUntil(Sentry.flush(2_000).catch(() => false));
	}
}

export interface StartCloudWorkspaceInput {
	organizationId: string;
	userId: string;
	environmentId: string;
	/** Omitted when nobody typed one; then the prompt names it. */
	name?: string;
	prompt?: string;
	/** What the person typed, kept on the record when it differs from the agent's prompt. */
	typedPrompt?: string;
	/** Omitted = the repo's default branch. */
	branch?: string;
	launch?: CloudAgentLaunch;
	/** Opens `launch` as a chat when its agent supports one. */
	chat?: boolean;
	taskIds?: string[];
	attachmentFileIds?: string[];
	machineSize?: string;
	/** Normalized workspace tags, filed under `userId`. */
	tags?: string[];
	beforeProvision?: (workspaceId: string) => Promise<void>;
	/** The caller's own id for the workspace; an id already taken fails the create. */
	id?: string;
}

async function bootableMachineSize(
	args: StartCloudWorkspaceInput,
	environmentMachineSize: string | null,
) {
	const size =
		(await resolveMachineSize(
			args.organizationId,
			args.machineSize ?? environmentMachineSize,
		)) ??
		(args.machineSize
			? null
			: await resolveMachineSize(args.organizationId, undefined));
	if (!size) throw machineSizeNotAvailable(args.machineSize);
	await assertMayBoot(args.organizationId, size.vcpus);
	return size.name;
}

async function reachableRepositories(args: StartCloudWorkspaceInput) {
	// A workspace is started from an environment, and the environment's
	// repositories are its checkouts.
	const repositories = await environmentRepositoryRows(args.environmentId);
	if (repositories.length === 0) {
		throw userError({
			code: "BAD_REQUEST",
			message:
				"This environment has no repositories. Create an environment with repositories in Settings, then start the workspace from it",
			i18nKey: "serverError.cloudWorkspace.environmentHasNoRepositories",
		});
	}
	// A connected person's workspace acts as them on GitHub, so a
	// repository they cannot see would fail to clone later; say so now.
	const githubToken = await githubUserTokenFor(args.userId);
	if (githubToken) {
		const outOfReach = await githubRepositoriesOutOfReach({
			token: githubToken,
			repositories,
		});
		if (outOfReach.length > 0) {
			throw userError({
				code: "FORBIDDEN",
				message: `Your GitHub account cannot reach ${outOfReach.join(", ")}`,
				i18nKey: "serverError.cloudWorkspace.githubRepositoryOutOfReach",
			});
		}
	}
	return repositories;
}

async function start(args: StartCloudWorkspaceInput) {
	const openAsChat =
		args.chat === true && supportsCloudAgentChat(args.launch?.agent);
	const environment = await loadUsableEnvironment(args);
	assertEnvironmentHasDrives(environment);
	const [machineSize, repositories, templateMissing] = await Promise.all([
		bootableMachineSize(args, environment.machineSize),
		reachableRepositories(args),
		workspaceTemplateMissing(environment),
	]);
	if (templateMissing) {
		throw userError({
			code: "PRECONDITION_FAILED",
			message:
				"This environment's current build has no template for new workspaces. Restore an earlier build in the environment's history, then start the workspace again",
			i18nKey: "serverError.cloudWorkspace.environmentHasNoTemplate",
		});
	}
	const primary = primaryRepository(
		repositories,
		environment.primaryRepositoryId,
	) as (typeof repositories)[number];
	const branch = args.branch ?? primary.defaultBranch;

	// The id is generated here rather than by the database so the sandbox
	// name can be derived before the insert. A placeholder would briefly
	// leave two rows sharing ("vercel", ""), which the unique constraint
	// rejects whenever two creates overlap.
	const id = args.id ?? crypto.randomUUID();
	const providerSandboxId = sandboxNameFor(id);
	const name = args.name ?? FALLBACK_NAME;
	const [row] = await db
		.insert(cloudWorkspaces)
		.values({
			id,
			organizationId: args.organizationId,
			name,
			machineSize,
			branch: workspaceBranchName({ id, name }),
			baseBranch: branch,
			provider: "vercel",
			providerSandboxId,
			status: "provisioning",
			environmentId: environment.id,
			createdByUserId: args.userId,
			prompt: (args.typedPrompt ?? args.prompt)?.trim() || null,
		})
		.onConflictDoNothing()
		.returning();
	if (!row) {
		throw userError({
			code: "INTERNAL_SERVER_ERROR",
			message: "Could not record cloud workspace",
			i18nKey: "serverError.cloudWorkspace.couldNotRecordCloudWorkspace",
		});
	}
	await recordWorkspaceRepositories({
		cloudWorkspaceId: row.id,
		repositories,
	});
	if (args.tags?.length) {
		await db.insert(cloudWorkspaceTags).values(
			args.tags.map((tag) => ({
				cloudWorkspaceId: row.id,
				tag,
				createdByUserId: args.userId,
			})),
		);
	}
	const actor = { kind: "user" as const, userId: args.userId };
	await recordCloudWorkspaceActivity(db, row.id, actor, { event: "created" });
	if (args.taskIds?.length) {
		const ownTasks = await db
			.select({ id: tasks.id })
			.from(tasks)
			.where(
				and(
					inArray(tasks.id, args.taskIds),
					eq(tasks.organizationId, args.organizationId),
					isNull(tasks.deletedAt),
				),
			);
		for (const task of ownTasks) {
			await linkTask({ cloudWorkspaceId: row.id, taskId: task.id, actor });
		}
	}
	await anchorAttachments({
		parentKind: "cloud_workspace",
		parentId: row.id,
		organizationId: args.organizationId,
		fileIds: args.attachmentFileIds ?? [],
	}).catch((error) => {
		console.error(
			`[cloud-workspace] could not keep the prompt's files for ${row.id}`,
			error,
		);
	});

	// Naming reads the prompt, and only when nobody typed a name.
	const job = {
		providerSandboxId,
		cloudWorkspaceId: row.id,
		...(args.name ? {} : { namingPrompt: args.prompt ?? "" }),
		...(args.launch ? { launch: queuedLaunch(args.launch, openAsChat) } : {}),
	};

	pushWorkspaceAccess(row.organizationId, row.id);
	try {
		await args.beforeProvision?.(row.id);
	} catch (error) {
		const archived = await transitionCloudWorkspace({
			id: row.id,
			from: ["provisioning"],
			box: providerSandboxId,
			to: "archived",
		});
		if (archived) {
			logControl(
				"workspace.archived",
				{ cloudWorkspaceId: row.id, organizationId: row.organizationId },
				{ trigger: "move_failed" },
			);
		}
		throw error;
	}
	nudge(row.organizationId, "cloud_workspaces");
	queueProvision(job);
	return {
		...row,
		initialLaunch: await describeCloudAgentLaunch(job.launch),
	};
}

// Longer than the longest maxDuration of a route that starts a workspace (800 s),
// so the backstop never runs while the inline provision is alive: two at once
// can stop the box the first one made.
const PROVISION_BACKSTOP_DELAY_SECONDS = 15 * 60;

/** Provisions in this request, with a delayed job that retries a run whose instance died. */
export function queueProvision(job: ProvisionCloudWorkspaceInput): void {
	waitUntil(
		publishCloudWorkspaceJob({
			path: "/api/cloud-workspaces/provision",
			body: job,
			delaySeconds: PROVISION_BACKSTOP_DELAY_SECONDS,
			runLocally: provisionCloudWorkspace,
		}).catch((error) =>
			console.error(
				`[cloud-workspace] could not queue the provision backstop for ${job.cloudWorkspaceId}`,
				error,
			),
		),
	);
	waitUntil(
		provisionCloudWorkspace(job).catch((error) =>
			console.error(
				`[cloud-workspace] provisioning threw for ${job.cloudWorkspaceId}`,
				error,
			),
		),
	);
}
