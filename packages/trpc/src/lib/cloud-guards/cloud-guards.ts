import { organizationBilling } from "@superset/auth/billing";
import { db } from "@superset/db/client";
import { users } from "@superset/db/schema";
import { findOrgMembership } from "@superset/db/utils";
import { planIncludesCloudWorkspaces } from "@superset/shared/billing";
import { eq } from "drizzle-orm";
import { userError } from "../../i18n-error";
import type { SandboxCaller } from "../sandbox/api-credential";
import { tokenOrganizationIds } from "../token-organizations";

interface CloudAccessContext {
	principal: { userId: string };
	session: { user: { id: string; email: string } } | null;
	headers?: Headers;
}

/**
 * Gate every cloud-sandbox procedure — workspaces, environments, secrets — on
 * the organization's plan in Autumn. A plan Autumn cannot read resolves to
 * free, so an outage with no last-known plan refuses.
 */
export async function assertCloudAccess(
	ctx: CloudAccessContext,
	organizationId: string | null,
): Promise<void> {
	if (await cloudAccess(ctx, organizationId)) return;

	const account = (await currentEmail(ctx))?.trim().toLowerCase() || "";
	throw userError({
		code: "FORBIDDEN",
		message: `Cloud workspaces are not enabled for ${account || "this account"}. They come with the Team and Ultra plans: upgrade in Settings, Billing.`,
		i18nKey: "serverError.cloudWorkspace.cloudSandboxesAreInternalOnly",
		params: { account: account || "this account" },
	});
}

const cloudAccessByRequest = new WeakMap<
	Headers,
	Map<string, Promise<boolean>>
>();

/**
 * Remembered for the request: the desktop batches one `cloudWorkspace.access`
 * per listed workspace, and on a cold cache each would read Autumn.
 */
export function cloudAccess(
	ctx: Pick<CloudAccessContext, "headers">,
	organizationId: string | null,
): Promise<boolean> {
	if (!organizationId) return Promise.resolve(false);
	if (!ctx.headers) return organizationHasCloud(organizationId);
	let byOrganization = cloudAccessByRequest.get(ctx.headers);
	if (!byOrganization) {
		byOrganization = new Map();
		cloudAccessByRequest.set(ctx.headers, byOrganization);
	}
	const known = byOrganization.get(organizationId);
	if (known) return known;
	const evaluated = organizationHasCloud(organizationId);
	byOrganization.set(organizationId, evaluated);
	return evaluated;
}

async function organizationHasCloud(organizationId: string): Promise<boolean> {
	const planTier = await organizationBilling(organizationId).then(
		(billing) => billing.planTier,
		() => null,
	);
	return planIncludesCloudWorkspaces(planTier);
}

/**
 * The context has already loaded this user's row — `getSession`, or
 * `sessionFromOAuthBearer` for a bearer — so read it there rather than
 * spending a second query on it. Only a session describing somebody else
 * (a cookie and a bearer disagreeing) needs the lookup.
 */
async function currentEmail(ctx: CloudAccessContext): Promise<string | null> {
	const { userId } = ctx.principal;
	if (ctx.session?.user.id === userId) return ctx.session.user.email;
	const user = await db.query.users.findFirst({
		where: eq(users.id, userId),
		columns: { email: true },
	});
	return user?.email ?? null;
}

export interface MemberContext {
	principal: { userId: string };
	session: { session: object } | null;
	activeOrganizationId: string | null;
	sandboxCaller: SandboxCaller | null;
}

/**
 * Whether the caller belongs to the organization. The organization this
 * request already checked, or one a bearer's token lists, needs no query; an
 * organization joined since the token was minted is looked up. A box acts
 * only in its own.
 */
export async function isMember(
	ctx: MemberContext,
	organizationId: string,
): Promise<boolean> {
	if (
		ctx.sandboxCaller &&
		ctx.sandboxCaller.organizationId !== organizationId
	) {
		return false;
	}
	if (organizationId === ctx.activeOrganizationId) return true;
	if (tokenOrganizationIds(ctx.session)?.includes(organizationId)) return true;
	return Boolean(
		await findOrgMembership({ userId: ctx.principal.userId, organizationId }),
	);
}

/**
 * The organization a request acts in. A bearer that names none gets its
 * token's first, as the routes released clients call before naming one expect.
 */
export function organizationOrFirst(ctx: MemberContext): string | null {
	return (
		ctx.activeOrganizationId ?? tokenOrganizationIds(ctx.session)?.[0] ?? null
	);
}

export async function assertMember(
	ctx: MemberContext,
	organizationId: string,
): Promise<void> {
	if (!(await isMember(ctx, organizationId))) {
		throw userError({
			code: "FORBIDDEN",
			message: "Not a member of this organization",
			i18nKey: "serverError.cloudWorkspace.notAMemberOfThisOrganization",
		});
	}
}
