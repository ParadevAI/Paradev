import { afterAll, beforeAll, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { connections, organizations, users } from "@superset/db/schema";
import { eq } from "drizzle-orm";
import { advanceGmailHistoryId } from "./state";

const ORG = crypto.randomUUID();
const USER = crypto.randomUUID();
const CONNECTION = crypto.randomUUID();
const suffix = Date.now();

beforeAll(async () => {
	await db.insert(organizations).values({
		id: ORG,
		name: "Gmail State",
		slug: `gmail-state-${suffix}`,
	});
	await db.insert(users).values({
		id: USER,
		name: "Person",
		email: `gmail-state-${suffix}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(connections).values({
		id: CONNECTION,
		organizationId: ORG,
		connectedByUserId: USER,
		connector: "google",
		ownerKind: "user",
		authMethod: "oauth2",
		accessToken: "none",
		externalAccountId: `gmail-state-${suffix}@example.com`,
		externalUserId: "U1",
	});
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, USER));
});

async function gmailState() {
	const [row] = await db
		.select({ state: connections.state })
		.from(connections)
		.where(eq(connections.id, CONNECTION));
	return (row?.state as { gmail?: unknown } | null)?.gmail;
}

test("the history id is set on an empty state and never moves back", async () => {
	await advanceGmailHistoryId(CONNECTION, "100");
	expect(await gmailState()).toEqual({ historyId: "100" });

	await db
		.update(connections)
		.set({
			state: {
				provider: "google",
				gmail: { historyId: "100", watchExpiresAt: 5 },
			},
		})
		.where(eq(connections.id, CONNECTION));
	await advanceGmailHistoryId(CONNECTION, "99");
	await advanceGmailHistoryId(CONNECTION, "1000");
	await advanceGmailHistoryId(CONNECTION, "999");
	expect(await gmailState()).toEqual({ historyId: "1000", watchExpiresAt: 5 });
});
