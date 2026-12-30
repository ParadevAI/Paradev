import { randomBytes } from "node:crypto";
import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import type { CloudWorkspaceFailureReason } from "@superset/db/enums";
import {
	cloudWorkspaces,
	DRIVE_VERSION,
	environments,
} from "@superset/db/schema";
import { withConnectionLock } from "@superset/db/utils";
import { cloudUsageRefusalKey } from "@superset/shared/billing";
import type { CloudAgentLaunch } from "@superset/shared/cloud-agent-launch";
import { CLOUD_WORKSPACE_FALLBACK_NAME } from "@superset/shared/cloud-workspace-status";
import { CLOUD_WORKSPACE_PROVISION_TRANSACTION } from "@superset/shared/constants";
import { sandboxWorkspaceDrive } from "@superset/shared/sandbox/contract";
import { and, eq } from "drizzle-orm";
import { organizationWorkspaceDriveBytes } from "../../lib/billing/plan";
import { controlTags } from "../../lib/control-log";
import { nudge } from "../../lib/realtime";
import {
	bootPhases,
	buildSandboxClaim,
	forkWorkspaceDrive,
	provisionSandbox,
	SandboxNotReadyError,
	scheduleRulesRefresh,
	settleSandbox,
	stopSandbox,
	waitForDriveDetached,
} from "../../lib/sandbox";
import { newWorkspaceTemplate } from "../../lib/sandbox/environment-build";
import { failChatMovesTo } from "../chat-move/utils/failChatMovesTo";
import { queueChatMovesTo } from "../chat-move/utils/queueChatMove";
import { admitBurst, CREATE_BURST } from "./burst-limit";
import { generateCloudWorkspaceName } from "./generate-name";
import { attachBootSession, authorizeBoot, boxFor, releaseBoot } from "./meter";
import { recordSandboxAwake } from "./sandbox-expiry";
import { recordBootTrace, recordSandboxAsleep } from "./sandbox-sleep";
import { failCloudWorkspace, transitionCloudWorkspace } from "./transition";

export const FALLBACK_NAME = CLOUD_WORKSPACE_FALLBACK_NAME;

/** Derived from the row id so the name is stable and collision-free. */
export function sandboxNameFor(cloudWorkspaceId: string): string {
	return `ws-${cloudWorkspaceId.replaceAll("-", "").slice(0, 24)}`;
}

/**
 * A later box for the same row. Vercel refuses a deleted sandbox's name
 * with `image_not_ready` for a few minutes after the delete.
 */
export function nextSandboxNameFor(cloudWorkspaceId: string): string {
	const prefix = cloudWorkspaceId.replaceAll("-", "").slice(0, 16);
	return `ws-${prefix}${randomBytes(4).toString("hex")}`;
}

export interface ProvisionCloudWorkspaceInput {
	/** Absent on backstops queued before jobs carried their box name. */
	providerSandboxId?: string;
	cloudWorkspaceId: string;
	/**
	 * Set only when the user didn't type a name, in which case the row holds
	 * `FALLBACK_NAME` and this is what the workspace gets named from.
	 */
	namingPrompt?: string;
	/** A built-in agent to run once the sandbox is up; see cloud-agent-launch. */
	launch?: CloudAgentLaunch;
}

function provisionFailureReason(error: unknown): CloudWorkspaceFailureReason {
	switch (cloudUsageRefusalKey(error)) {
		case "serverError.cloudWorkspace.usageLimitReached":
			return "usage_limit";
		case "serverError.cloudWorkspace.cloudNeedsPaidPlan":
			return "needs_paid_plan";
	}
	return error instanceof SandboxNotReadyError
		? "host_not_ready"
		: "create_failed";
}

export type ProvisionCloudWorkspaceOutcome =
	| "provisioned"
	| "skipped"
	| "failed";

/**
 * Everything a cloud workspace needs after its row exists: a sandbox with
 * its identity written and boot started, its boot bound to the box's
 * session, the managed environment pushed once host-service answers, and
 * only then the `awake` status that makes it openable.
 *
 * Runs detached from the create that asked for it, so it owns the row's
 * terminal state: it must leave `awake` or `failed` behind. The name is
 * generated alongside, off the sandbox's critical path: the box never
 * learns it, the API's row is what carries it.
 *
 * A redelivery must leave a box another delivery made awake alone.
 */
export async function provisionCloudWorkspace(
	input: ProvisionCloudWorkspaceInput,
): Promise<ProvisionCloudWorkspaceOutcome> {
	const outcome = await Sentry.startSpan(
		{
			name: CLOUD_WORKSPACE_PROVISION_TRANSACTION,
			op: "job",
			forceTransaction: true,
			attributes: { "cloud_workspace.id": input.cloudWorkspaceId },
		},
		(span) => provision(input, span),
	);
	// The job runs after its request has answered, so nothing else flushes
	// the transaction before the runtime moves on.
	await Sentry.flush(2_000).catch(() => false);
	return outcome;
}

class WorkspaceTemplateMissingError extends Error {
	constructor(environmentId: string) {
		super(`environment ${environmentId} has no template for new workspaces`);
		this.name = "WorkspaceTemplateMissingError";
	}
}

/** An environment that forks a golden with no template: a workspace from it would have no drive. */
export async function workspaceTemplateMissing(environment: {
	id: string;
	sourceKind: string;
}): Promise<boolean> {
	return (
		environment.sourceKind === "fork" &&
		!(await newWorkspaceTemplate(environment.id))
	);
}

/** The fork runs while the claim is built; the box must not be made before it ends. */
async function withDrive<T extends typeof cloudWorkspaces.$inferSelect>(
	row: T,
): Promise<{ row: T; forked: Promise<void> } | null> {
	const unchanged = { row, forked: Promise.resolve() };
	const environment = await db.query.environments.findFirst({
		columns: { region: true, sourceKind: true },
		where: eq(environments.id, row.environmentId),
	});
	if (!environment) return unchanged;
	const template = await newWorkspaceTemplate(row.environmentId);
	const maxSize = template
		? undefined
		: await organizationWorkspaceDriveBytes(row.organizationId);
	if (row.workspaceDrive) {
		return {
			row,
			forked: forkWorkspaceDrive(
				template,
				row.workspaceDrive,
				environment.region,
				maxSize,
			),
		};
	}
	// An empty drive would drop what a fork environment's golden installed.
	if (!template && environment.sourceKind === "fork") {
		throw new WorkspaceTemplateMissingError(row.environmentId);
	}
	const workspaceDrive = sandboxWorkspaceDrive(row.providerSandboxId);
	const [assigned] = await db
		.update(cloudWorkspaces)
		.set({ workspaceDrive, version: DRIVE_VERSION })
		.where(
			and(
				eq(cloudWorkspaces.id, row.id),
				eq(cloudWorkspaces.status, "provisioning"),
				eq(cloudWorkspaces.providerSandboxId, row.providerSandboxId),
			),
		)
		.returning({ id: cloudWorkspaces.id });
	if (!assigned) return null;
	return {
		row: { ...row, workspaceDrive, version: DRIVE_VERSION },
		forked: forkWorkspaceDrive(
			template,
			workspaceDrive,
			environment.region,
			maxSize,
		),
	};
}

export function withProvisionLock<T>(
	id: string,
	work: () => Promise<T>,
): Promise<T> {
	return withConnectionLock(`cloud-provision:${id}`, work);
}

async function stillProvisioning(row: typeof cloudWorkspaces.$inferSelect) {
	const current = await db.query.cloudWorkspaces.findFirst({
		where: eq(cloudWorkspaces.id, row.id),
		columns: { status: true, providerSandboxId: true, workspaceDrive: true },
	});
	return (
		current?.status === "provisioning" &&
		current.providerSandboxId === row.providerSandboxId &&
		current.workspaceDrive === row.workspaceDrive
	);
}

async function provision(
	input: ProvisionCloudWorkspaceInput,
	span: Sentry.Span,
): Promise<ProvisionCloudWorkspaceOutcome> {
	const row = await db.query.cloudWorkspaces.findFirst({
		where: eq(cloudWorkspaces.id, input.cloudWorkspaceId),
	});
	if (row?.status !== "provisioning") return "skipped";

	const providerSandboxId = row.providerSandboxId;
	// Only creates carried a launch or naming prompt before jobs named their box.
	const expectedBox =
		input.providerSandboxId ??
		(input.launch || input.namingPrompt !== undefined
			? sandboxNameFor(row.id)
			: undefined);
	if (expectedBox !== undefined && expectedBox !== providerSandboxId) {
		return "skipped";
	}
	const naming =
		input.namingPrompt === undefined
			? Promise.resolve()
			: generateCloudWorkspaceName(input.namingPrompt)
					.then(async (generated) => {
						if (!generated || generated === row.name) return;
						await db
							.update(cloudWorkspaces)
							.set({ name: generated })
							.where(
								and(
									eq(cloudWorkspaces.id, row.id),
									eq(cloudWorkspaces.providerSandboxId, providerSandboxId),
								),
							);
						nudge(row.organizationId, "cloud_workspaces");
					})
					.catch((error) =>
						console.error(
							`[cloud-workspace] naming failed for ${row.id}`,
							error,
						),
					);
	try {
		return await provisionBox(row, input, span);
	} finally {
		await naming;
	}
}

async function provisionBox(
	found: typeof cloudWorkspaces.$inferSelect,
	input: ProvisionCloudWorkspaceInput,
	span: Sentry.Span,
): Promise<ProvisionCloudWorkspaceOutcome> {
	let bootId: string | null = null;
	let creationStarted = false;
	let preparedClaim: Awaited<ReturnType<typeof buildSandboxClaim>>;
	const providerSandboxId = found.providerSandboxId;
	let row = found;
	const fail = async (error: unknown) => {
		try {
			await failCloudWorkspace({
				scope: {
					cloudWorkspaceId: row.id,
					organizationId: row.organizationId,
					bootId,
				},
				from: ["provisioning"],
				box: providerSandboxId,
				reason: provisionFailureReason(error),
				error,
			});
		} finally {
			await cleanupProvision(row, bootId, "provision_failed", creationStarted);
		}
		console.error(`[cloud-workspace] provisioning failed for ${row.id}`, error);
		return "failed" as const;
	};

	try {
		if (
			row.workspaceDrive &&
			row.workspaceDrive !== sandboxWorkspaceDrive(providerSandboxId)
		) {
			// A previous create can have claimed the drive without appearing in the provider listing yet.
			if (!(await withProvisionLock(row.id, () => stillProvisioning(row)))) {
				return "skipped";
			}
			const detached = await waitForDriveDetached(
				row.workspaceDrive,
				undefined,
				providerSandboxId,
			);
			if (!(await stillProvisioning(row))) {
				return "skipped";
			}
			if (!detached)
				throw new Error(
					`Workspace drive ${row.workspaceDrive} is still attached`,
				);
		}
		const drive = await withDrive(found);
		if (!drive) {
			return "skipped";
		}
		row = drive.row;
		const [fork, prepared] = await Promise.allSettled([
			drive.forked,
			Sentry.startSpan({ name: "claim", op: "sandbox" }, () =>
				buildSandboxClaim({ row, launch: input.launch, withRepoHooks: true }),
			),
		]);
		if (fork.status === "rejected") throw fork.reason;
		if (prepared.status === "rejected") throw prepared.reason;
		preparedClaim = prepared.value;
	} catch (error) {
		return withProvisionLock(row.id, () => fail(error));
	}
	const { claim, environment, agentCredentialDigest, rulesExpireAt } =
		preparedClaim;
	await admitBurst(
		{ cloudWorkspaceId: row.id, organizationId: row.organizationId },
		claim.vcpus,
		CREATE_BURST,
	);
	const created = await withProvisionLock(row.id, async () => {
		try {
			// A duplicate can be refused because the creator already holds the remaining balance.
			if (!(await stillProvisioning(row))) return null;
			({ bootId } = await Sentry.startSpan(
				{ name: "authorize boot", op: "billing" },
				() =>
					authorizeBoot({
						organizationId: row.organizationId,
						cloudWorkspaceId: row.id,
						createdByUserId: row.createdByUserId,
						...boxFor(claim.vcpus),
						origin: "create",
						traceId: span.spanContext().traceId,
					}),
			));
			if (bootId) span.setAttribute("boot.id", bootId);
			if (!(await stillProvisioning(row))) {
				if (bootId)
					await releaseBoot(bootId, "provision_abandoned", {
						onlyUnattached: true,
					});
				return null;
			}
			creationStarted = true;
			const sandbox = await Sentry.startSpan(
				{ name: "create", op: "sandbox" },
				() =>
					provisionSandbox({
						name: providerSandboxId,
						environment,
						claim,
						bootId,
					}),
			);
			// Bound before settle: a backstop rerun after this instance dies must
			// find the session taken, so its own boot is released at once.
			if (bootId) {
				await attachBootSession({ bootId, providerSandboxId }).catch((error) =>
					Sentry.captureException(error, {
						tags: controlTags({
							cloudWorkspaceId: row.id,
							organizationId: row.organizationId,
							bootId,
						}),
					}),
				);
			}
			// `awake` is what tells a client to open the box: a client that finds
			// host-service not yet listening wakes it, which boots it a second time.
			const answer = await Sentry.startSpan(
				{ name: "settle", op: "sandbox" },
				() =>
					settleSandbox({
						providerSandboxId,
						hostTarget: sandbox.hostTarget,
						claim,
					}),
			);
			const ready = await transitionCloudWorkspace({
				id: row.id,
				from: ["provisioning"],
				to: "awake",
				box: providerSandboxId,
				set: {
					sandboxUrl: sandbox.sandboxUrl,
					bootAgentCredentialDigest: agentCredentialDigest,
				},
			});
			if (!ready) {
				await cleanupProvision(
					row,
					bootId,
					"provision_abandoned",
					creationStarted,
				);
				return null;
			}
			return { sandbox, answer };
		} catch (error) {
			return fail(error);
		}
	});
	if (created === "failed") return "failed";
	if (!created) {
		return "skipped";
	}
	const { sandbox, answer } = created;
	nudge(row.organizationId, "cloud_workspaces");
	await queueChatMovesTo(row.id).catch((error) =>
		console.error(
			`[cloud-workspace] could not start the chat moving into ${row.id}`,
			error,
		),
	);
	await scheduleRulesRefresh(row.id, rulesExpireAt);
	if (sandbox.expiresAt) {
		await recordSandboxAwake(
			row.id,
			{
				expiresAt: sandbox.expiresAt,
				sessionId: sandbox.sessionId,
			},
			providerSandboxId,
		);
	}
	await recordBootTrace(
		{ cloudWorkspaceId: row.id, organizationId: row.organizationId, bootId },
		span,
		bootPhases(answer),
	);

	return "provisioned";
}

async function cleanupProvision(
	row: typeof cloudWorkspaces.$inferSelect,
	bootId: string | null,
	cause: "provision_abandoned" | "provision_failed",
	creationStarted: boolean,
) {
	const current = await db.query.cloudWorkspaces.findFirst({
		where: eq(cloudWorkspaces.id, row.id),
		columns: { status: true, providerSandboxId: true },
	});
	const sameBox = current?.providerSandboxId === row.providerSandboxId;
	// Before the create call an archived box belongs to a previous delivery, still available for undo.
	const live =
		sameBox &&
		current.status !== "failed" &&
		(current.status !== "archived" || !creationStarted);
	if (live && cause === "provision_abandoned") return;

	// A duplicate can own the session that the winning delivery uses.
	const release = bootId
		? releaseBoot(bootId, cause, { onlyUnattached: live }).catch((error) =>
				console.error(
					`[cloud-workspace] could not release boot ${bootId}`,
					error,
				),
			)
		: undefined;
	if (live) return release;

	const moves =
		!current || sameBox
			? failChatMovesTo(
					row,
					current?.status === "failed"
						? "The cloud workspace could not start"
						: "The cloud workspace was deleted",
				).catch((error) =>
					console.error(
						`[cloud-workspace] could not fail the chat moves into ${row.id}`,
						error,
					),
				)
			: undefined;
	// Retention owns deletion, including boxes no row names after an undo.
	const [stopped] = await Promise.all([
		stopSandbox(row.providerSandboxId).catch((error) => {
			console.error(
				`[cloud-workspace] could not stop sandbox ${row.providerSandboxId}`,
				error,
			);
		}),
		release,
		moves,
	]);
	if (sameBox && stopped?.sessionId) {
		await recordSandboxAsleep(row.id, {
			box: row.providerSandboxId,
			sessionId: stopped.sessionId,
		});
	}
}
