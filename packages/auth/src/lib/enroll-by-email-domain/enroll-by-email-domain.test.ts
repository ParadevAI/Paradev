import { expect, test } from "bun:test";
import { enrollByEmailDomain } from "./enroll-by-email-domain";

async function enroll(emailVerified: boolean) {
	const added: string[] = [];
	const enrolledOrganizationId = await enrollByEmailDomain(
		{ id: "user-1", email: "maya@Northwind.dev", emailVerified },
		{
			findOrganizations: async (domain) =>
				domain === "northwind.dev" ? [{ id: "org-1" }] : [],
			addMember: async ({ organizationId }) => added.push(organizationId),
			isMember: async () => false,
			withLock: (_organizationId, add) => add(),
		},
	);
	return { added, enrolledOrganizationId };
}

test("an unverified email does not join by domain", async () => {
	expect(await enroll(false)).toEqual({
		added: [],
		enrolledOrganizationId: null,
	});
});

test("a verified email joins by domain", async () => {
	expect(await enroll(true)).toEqual({
		added: ["org-1"],
		enrolledOrganizationId: "org-1",
	});
});
