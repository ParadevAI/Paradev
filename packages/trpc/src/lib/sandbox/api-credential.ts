/**
 * A box acting for its own workspace. The credential is derived from the same
 * secret the gate uses and never stored, so a box proves which workspace it is
 * without holding anything the API does not already know — and because the
 * firewall adds it on the way out, nothing inside the box can read it.
 *
 * It grants the creator's identity, so what it may do is deliberately narrow:
 * see sandboxMayCall. Anything else is a person's call, from a
 * client they signed into.
 */
import { timingSafeEqual } from "node:crypto";
import { acceptsUserToken } from "@superset/auth/account-access";
import { db } from "@superset/db/client";
import { cloudWorkspaces, members } from "@superset/db/schema";

import { and, eq, isNull } from "drizzle-orm";
import { sandboxCredentialHeader } from "./access";

export interface SandboxCaller {
	workspaceId: string;
	organizationId: string;
	userId: string;
}

/** Everything else `superset` in a box legitimately does, and nothing more. */
export const SANDBOX_ALLOWED_PROCEDURES: ReadonlySet<string> = new Set([
	"attachment.createUpload",
	"attachment.resolve",
	"automation.archive",
	"automation.create",
	"automation.deleteArchived",
	"automation.get",
	"automation.getPrompt",
	"automation.list",
	"automation.listRuns",
	"automation.reportCloudLaunch",
	"automation.runNow",
	"automation.setEnabled",
	"automation.setGroup",
	"automation.setPrompt",
	"automation.unarchive",
	"automation.update",
	"chatHistory.completeTranscriptUpload",
	"chatHistory.createTranscriptUpload",
	"chatHistory.push",
	"chatHistory.syncEnabled",
	"cloudWorkspace.access",
	"cloudWorkspace.addLabel",
	"cloudWorkspace.available",
	"cloudWorkspace.create",
	"cloudWorkspace.delete",
	"cloudWorkspace.forwards",
	"cloudWorkspace.get",
	"cloudWorkspace.hostTicket",
	"cloudWorkspace.linkTask",
	"cloudWorkspace.list",
	"cloudWorkspace.pullRequests",
	"cloudWorkspace.removeLabel",
	"cloudWorkspace.rename",
	"cloudWorkspace.reportPullRequests",
	"cloudWorkspace.restart",
	"cloudWorkspace.setDescription",
	"cloudWorkspace.setMachineSize",
	"cloudWorkspace.setTags",
	"cloudWorkspace.sleep",
	"cloudWorkspace.tickets",
	"cloudWorkspace.unarchive",
	"cloudWorkspace.unlinkTask",
	"connectors.connectApiKey",
	"connectors.get",
	"connectors.status",
	"environment.archive",
	"environment.builds",
	"environment.create",
	"environment.get",
	"environment.list",
	"environment.promote",
	"environment.promotePreview",
	"environment.rebuild",
	"environment.restore",
	"environment.secrets.list",
	"environment.update",
	"githubUser.get",
	"host.cloudWorkspaceAccess",
	"host.list",
	"host.relayEndpoint",
	"integration.github.getInstallation",
	"integration.github.listRepositories",
	"integration.linear.issue",
	"integration.linear.issues",
	"integration.linear.workspace",
	"integration.syncAllowed",
	"integration.triggerOptions",
	"leaderboard.participating",
	"leaderboard.publish",
	"organization.getActive",
	"organization.getByIdFromJwt",
	"organization.members.list",
	"page.assets.upload",
	"page.create",
	"page.get",
	"page.list",
	"page.listPaginated",
	"page.publish",
	"page.pull",
	"page.versions",
	"pageComment.list",
	"pageComment.listForOrganization",
	"pageComment.reply",
	"pageComment.resolve",
	"support.submitFeedback",
	"task.byIdOrSlug",
	"task.create",
	"task.list",
	"task.statuses.list",
	"task.update",
	"taskLabel.list",
	"user.me",
	"user.myOrganization",
	"user.myOrganizations",
	"userSettings.get",
]);

export const sandboxMayCall = (path: string): boolean =>
	path.startsWith("plugins.") || SANDBOX_ALLOWED_PROCEDURES.has(path);

function equal(a: string, b: string): boolean {
	const left = Buffer.from(a);
	const right = Buffer.from(b);
	return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * The workspace a credential is for, without the database: callers that run
 * before authentication use this to tell a box apart from anyone who can type
 * the header name.
 */
async function verifyCredential(header: string | null) {
	if (!header) return null;
	const [workspaceId, , rawVersion] = header.split(".");
	if (!workspaceId) return null;
	const version = rawVersion === undefined ? undefined : Number(rawVersion);
	if (version !== undefined && !Number.isSafeInteger(version)) return null;
	return equal(header, await sandboxCredentialHeader(workspaceId, version))
		? { workspaceId, version }
		: null;
}
export async function sandboxCredentialWorkspaceId(header: string | null) {
	return (await verifyCredential(header))?.workspaceId ?? null;
}

/**
 * The workspace a request comes from, or null. The creator must still be a
 * member of the workspace's organization: a box outlives the person's access
 * to the org otherwise.
 */
export async function resolveSandboxCaller(
	header: string | null,
): Promise<SandboxCaller | null> {
	const credential = await verifyCredential(header);
	if (!credential) return null;
	const { workspaceId, version } = credential;
	const row = await db.query.cloudWorkspaces.findFirst({
		where: and(
			eq(cloudWorkspaces.id, workspaceId),
			isNull(cloudWorkspaces.deletedAt),
		),
	});
	if (
		!row?.createdByUserId ||
		!(await acceptsUserToken({
			sub: row.createdByUserId,
			accessVersion: version,
		}))
	)
		return null;
	const membership = await db.query.members.findFirst({
		where: and(
			eq(members.userId, row.createdByUserId),
			eq(members.organizationId, row.organizationId),
		),
	});
	if (!membership) return null;
	return {
		workspaceId: row.id,
		organizationId: row.organizationId,
		userId: row.createdByUserId,
	};
}
