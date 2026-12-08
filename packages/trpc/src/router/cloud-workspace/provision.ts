import { randomBytes } from "node:crypto";
import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import type { CloudWorkspaceFailureReason } from "@superset/db/enums";
import { cloudWorkspaces, environments } from "@superset/db/schema";
import { cloudUsageRefusalKey } from "@superset/shared/billing";
import type { CloudAgentLaunch } from "@superset/shared/cloud-agent-launch";
import { CLOUD_WORKSPACE_FALLBACK_NAME } from "@superset/shared/cloud-workspace-status";
import {
	CLOUD_WORKSPACE_PROVISION_TRANSACTION,
	FEATURE_FLAGS,
} from "@superset/shared/constants";
import {
	SANDBOX_TEMPLATE_DRIVE_PATTERN,
	sandboxWorkspaceDrive,
} from "@superset/shared/sandbox/contract";
import { eq } from "drizzle-orm";
import { posthog } from "../../lib/analytics";
import { controlTags } from "../../lib/control-log";
import { personFlag } from "../../lib/feature-flags";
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
} from "../../lib/sandbox";
import { currentTemplate } from "../../lib/sandbox/environment-build";
import {
	OVERLAY_ROOT_REGION,
	overlayRootEnabled,
} from "../../lib/sandbox/overlay-root";
import { failChatMovesTo } from "../chat-move/utils/failChatMovesTo";
import { queueChatMovesTo } from "../chat-move/utils/queueChatMove";
import { generateCloudWorkspaceName } from "./generate-name";
import { attachBootSession, authorizeBoot, boxFor, releaseBoot } from "./meter";
import { recordSandboxAwake } from "./sandbox-expiry";
import { recordBootTrace } from "./sandbox-sleep";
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
 * Safe to run twice on the same row: the provider calls are create-if-missing
 * and an already-`awake` row is left alone.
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

/** The fork runs while the claim is built; the box must not be made before it ends. */
async function withDrive<T extends typeof cloudWorkspaces.$inferSelect>(
	row: T,
): Promise<{ row: T; forked: Promise<void> }> {
	const unchanged = { row, forked: Promise.resolve() };
	const [environment, template, overlayRoot, environmentDrive] =
		await Promise.all([
			db.query.environments.findFirst({
				columns: { region: true, sourceKind: true, sourceRef: true },
				where: eq(environments.id, row.environmentId),
			}),
			currentTemplate(row.environmentId),
			overlayRootEnabled(row.organizationId),
			personFlag(
				posthog,
				FEATURE_FLAGS.SANDBOX_DRIVE_ENVIRONMENT,
				row.organizationId,
				{
					organization_id: row.organizationId,
					environment_id: row.environmentId,
					user_id: row.createdByUserId ?? "",
				},
			),
		]);
	if (!environment) return unchanged;
	// An environment saved from a drive has no golden to fall back to.
	const templateOnly = SANDBOX_TEMPLATE_DRIVE_PATTERN.test(
		environment.sourceRef,
	);
	// A missing environment flag leaves the organization flag to decide.
	if (
		!row.workspaceDrive &&
		!templateOnly &&
		!(overlayRoot && environmentDrive !== false)
	) {
		return unchanged;
	}
	// An empty drive would drop what a fork environment's golden installed.
	if (
		!row.workspaceDrive &&
		(environment.region !== OVERLAY_ROOT_REGION ||
			(!template && environment.sourceKind === "fork"))
	) {
		return unchanged;
	}
	const workspaceDrive =
		row.workspaceDrive ?? sandboxWorkspaceDrive(row.providerSandboxId);
	if (!row.workspaceDrive) {
		await db
			.update(cloudWorkspaces)
			.set({ workspaceDrive })
			.where(eq(cloudWorkspaces.id, row.id));
	}
	return {
		row: { ...row, workspaceDrive },
		forked: forkWorkspaceDrive(template, workspaceDrive, environment.region),
	};
}

async function provision(
	input: ProvisionCloudWorkspaceInput,
	span: Sentry.Span,
): Promise<ProvisionCloudWorkspaceOutcome> {
	const found = await db.query.cloudWorkspaces.findFirst({
		where: eq(cloudWorkspaces.id, input.cloudWorkspaceId),
	});
	if (!found) return "skipped";
	if (found.status !== "provisioning") return "skipped";
	let row = found;

	const providerSandboxId = row.providerSandboxId;
	const naming =
		input.namingPrompt === undefined
			? Promise.resolve()
			: generateCloudWorkspaceName(input.namingPrompt).then(
					async (generated) => {
						if (!generated || generated === row.name) return;
						await db
							.update(cloudWorkspaces)
							.set({ name: generated })
							.where(eq(cloudWorkspaces.id, row.id));
						nudge(row.organizationId, "cloud_workspaces");
					},
				);
	let bootId: string | null = null;
	try {
		const drive = await withDrive(found);
		row = drive.row;
		const prepare = async () => {
			const built = await Sentry.startSpan(
				{ name: "claim", op: "sandbox" },
				() =>
					buildSandboxClaim({ row, launch: input.launch, withRepoHooks: true }),
			);
			({ bootId } = await Sentry.startSpan(
				{ name: "authorize boot", op: "billing" },
				() =>
					authorizeBoot({
						organizationId: row.organizationId,
						cloudWorkspaceId: row.id,
						createdByUserId: row.createdByUserId,
						...boxFor(built.claim.vcpus),
						origin: "create",
						traceId: span.spanContext().traceId,
					}),
			));
			return built;
		};
		// Settle both, so a boot authorized beside a failed fork is still released.
		const [fork, prepared] = await Promise.allSettled([
			drive.forked,
			prepare(),
		]);
		if (fork.status === "rejected") throw fork.reason;
		if (prepared.status === "rejected") throw prepared.reason;
		const { claim, environment, agentCredentialDigest, rulesExpireAt } =
			prepared.value;
		if (bootId) span.setAttribute("boot.id", bootId);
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
			set: {
				providerSandboxId: sandbox.providerSandboxId,
				sandboxUrl: sandbox.sandboxUrl,
				bootAgentCredentialDigest: agentCredentialDigest,
			},
		});
		if (!ready) {
			// Archived while the box was being made, or the row was removed with
			// its organization: the box is stopped and left to the cleanup job. A
			// duplicate delivery of this job loses the row to the first one and
			// must leave the box be: the name is per workspace, so it is the same box.
			const current = await db.query.cloudWorkspaces.findFirst({
				where: eq(cloudWorkspaces.id, row.id),
				columns: { status: true },
			});
			if (!current || current.status === "archived") {
				await failChatMovesTo(row, "The cloud workspace was deleted").catch(
					(error) =>
						console.error(
							`[cloud-workspace] could not fail the chat moves into ${row.id}`,
							error,
						),
				);
				await stopSandbox(providerSandboxId);
				if (bootId) await releaseBoot(bootId, "provision_abandoned");
			}
			await naming.catch(() => {});
			return "skipped";
		}
		nudge(row.organizationId, "cloud_workspaces");
		await queueChatMovesTo(row.id).catch((error) =>
			console.error(
				`[cloud-workspace] could not start the chat moving into ${row.id}`,
				error,
			),
		);
		await scheduleRulesRefresh(row.id, rulesExpireAt);
		if (sandbox.expiresAt) {
			await recordSandboxAwake(row.id, {
				expiresAt: sandbox.expiresAt,
				sessionId: sandbox.sessionId,
			});
		}
		await recordBootTrace(
			{ cloudWorkspaceId: row.id, organizationId: row.organizationId, bootId },
			span,
			bootPhases(answer),
		);
		await naming.catch((error) =>
			console.error(`[cloud-workspace] naming failed for ${row.id}`, error),
		);
		return "provisioned";
	} catch (error) {
		await naming.catch(() => {});
		if (bootId) {
			await releaseBoot(bootId, "provision_failed").catch((releaseError) =>
				console.error(
					`[cloud-workspace] could not release boot ${bootId}`,
					releaseError,
				),
			);
		}
		// A failed create only stops the box: it costs storage, not compute,
		// its boot log is a resume away, and the cleanup job deletes it 30
		// days after the failure (rule 1).
		await stopSandbox(providerSandboxId).catch((stopError) => {
			console.error(
				`[cloud-workspace] could not stop sandbox ${providerSandboxId}`,
				stopError,
			);
		});
		await failCloudWorkspace({
			scope: {
				cloudWorkspaceId: row.id,
				organizationId: row.organizationId,
				bootId,
			},
			from: ["provisioning", "awake", "asleep"],
			box: providerSandboxId,
			reason: provisionFailureReason(error),
			error,
		});
		await failChatMovesTo(row, "The cloud workspace could not start").catch(
			(moveError) =>
				console.error(
					`[cloud-workspace] could not fail the chat moves into ${row.id}`,
					moveError,
				),
		);
		console.error(`[cloud-workspace] provisioning failed for ${row.id}`, error);
		return "failed";
	}
}
