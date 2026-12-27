import { afterAll, beforeAll, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { connections, organizations, users } from "@superset/db/schema";
import { eq, inArray } from "drizzle-orm";
import { linearTriggerOptions } from "./trigger-options";

const ORG = crypto.randomUUID();
const ASKER = crypto.randomUUID();
const OTHER = crypto.randomUUID();
const THEIRS = crypto.randomUUID();
const suffix = Date.now();

beforeAll(async () => {
	await db.insert(organizations).values({
		id: ORG,
		name: "Linear Options",
		slug: `linear-options-${suffix}`,
	});
	await db.insert(users).values(
		[ASKER, OTHER].map((id, index) => ({
			id,
			name: `Person ${index}`,
			email: `linear-options-${index}-${suffix}@example.com`,
			organizationIds: [ORG],
		})),
	);
	await db.insert(connections).values({
		id: THEIRS,
		organizationId: ORG,
		connectedByUserId: OTHER,
		connector: "linear",
		ownerKind: "user",
		authMethod: "oauth2",
		accessToken: "none",
		externalAccountId: `linear-${suffix}`,
		externalUserId: "U1",
	});
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, [ASKER, OTHER]));
});

test("an account's lists are read only for the person who connected it", async () => {
	const teamsFor = (userId: string) =>
		linearTriggerOptions
			.teams({ organizationId: ORG, userId, connectionId: THEIRS })
			.then(
				() => "no account",
				() => "the account was used",
			);
	expect(await teamsFor(OTHER)).toBe("the account was used");
	expect(await teamsFor(ASKER)).toBe("no account");
});
