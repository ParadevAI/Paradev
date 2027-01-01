import { db } from "@superset/db/client";
import { members, organizations } from "@superset/db/schema/auth";
import { and, eq, sql } from "drizzle-orm";
import { withOrganizationMembersLock } from "../organization-members-lock";

interface EnrollByEmailDomainDeps {
	addMember: (args: {
		organizationId: string;
		userId: string;
	}) => Promise<unknown>;
	findOrganizations?: (domain: string) => Promise<{ id: string }[]>;
	isMember?: (organizationId: string, userId: string) => Promise<boolean>;
	withLock?: typeof withOrganizationMembersLock;
}

function findOrganizationsByDomain(domain: string) {
	return db.query.organizations.findMany({
		where: sql`${organizations.allowedDomains} @> ARRAY[${domain}]::text[]`,
		columns: { id: true },
	});
}

async function hasMembership(organizationId: string, userId: string) {
	const member = await db.query.members.findFirst({
		where: and(
			eq(members.organizationId, organizationId),
			eq(members.userId, userId),
		),
		columns: { id: true },
	});
	return member !== undefined;
}

export async function enrollByEmailDomain(
	user: { id: string; email: string; emailVerified: boolean },
	{
		addMember,
		findOrganizations = findOrganizationsByDomain,
		isMember = hasMembership,
		withLock = withOrganizationMembersLock,
	}: EnrollByEmailDomainDeps,
): Promise<string | null> {
	if (!user.emailVerified) return null;

	const domain = user.email.split("@")[1]?.toLowerCase();
	if (!domain) return null;

	let enrolledOrganizationId: string | null = null;
	for (const { id: organizationId } of await findOrganizations(domain)) {
		try {
			await withLock(organizationId, () =>
				addMember({ organizationId, userId: user.id }),
			);
			enrolledOrganizationId ??= organizationId;
		} catch (error) {
			console.error(
				`[auto-enroll] Failed to add user ${user.id} to org ${organizationId}:`,
				error,
			);
			// addMember can fail after it creates the member, for example in Stripe.
			if (await isMember(organizationId, user.id)) {
				enrolledOrganizationId ??= organizationId;
			}
		}
	}
	return enrolledOrganizationId;
}
