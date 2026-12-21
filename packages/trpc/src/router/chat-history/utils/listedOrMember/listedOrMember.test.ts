import { describe, expect, test } from "bun:test";
import { listedOrMember } from "./listedOrMember";

function ctxWith(
	activeOrganizationId: string | null,
	organizationIds?: string[],
) {
	return {
		activeOrganizationId,
		session: {
			user: { id: "user-1" },
			session: { activeOrganizationId, organizationIds },
		},
	} as unknown as Parameters<typeof listedOrMember>[0];
}

describe("listedOrMember", () => {
	test("an organization the session lists needs no membership read", async () => {
		let reads = 0;
		const verify = async () => {
			reads++;
			return "org-1";
		};
		expect(await listedOrMember(ctxWith("org-1", ["org-1"]), verify)).toBe(
			"org-1",
		);
		expect(reads).toBe(0);
	});

	test("an organization the session does not list is read from the database", async () => {
		let reads = 0;
		const verify = async () => {
			reads++;
			throw new Error("Not a member of this organization");
		};
		await expect(
			listedOrMember(ctxWith("org-2", ["org-1"]), verify),
		).rejects.toThrow("Not a member");
		await expect(listedOrMember(ctxWith("org-2"), verify)).rejects.toThrow(
			"Not a member",
		);
		expect(reads).toBe(2);
	});
});
