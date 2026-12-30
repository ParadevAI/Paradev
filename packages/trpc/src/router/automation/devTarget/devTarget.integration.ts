import { afterAll, beforeAll, expect, test } from "bun:test";
import { stub } from "../../../../test/stub";

stub(await import("../../chats/publish"), { publishChats: () => {} });

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
const { THREADS_FLAG } = await import("../../chats/threads/flag");
stub(posthog, {
	isFeatureEnabled: (flag: string) => Promise.resolve(flag !== THREADS_FLAG),
});
const {
	accountBanEvents,
	chatsAgents,
	chatsGroupAgents,
	chatsGroupMembers,
	chatsGroups,
	members,
	organizations,
	users,
} = await import("@superset/db/schema");
const { and, eq } = await import("drizzle-orm");
const { checkDevRuns } = await import("./devTarget");

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const STAYS = crypto.randomUUID();
const suffix = Date.now();

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Dev target", slug: `dev-target-${suffix}` });
	await db.insert(users).values(
		[OWNER, STAYS].map((id) => ({
			id,
			name: "Person",
			email: `${id}@example.com`,
			organizationIds: [ORG],
		})),
	);
	await db.insert(members).values(
		[OWNER, STAYS].map((userId) => ({
			id: crypto.randomUUID(),
			organizationId: ORG,
			userId,
			role: "member",
			createdAt: new Date(),
		})),
	);
});

afterAll(async () => {
	await db.delete(accountBanEvents).where(eq(accountBanEvents.userId, OWNER));
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
	await db.delete(users).where(eq(users.id, STAYS));
});

async function sharedChat() {
	const [group] = await db
		.insert(chatsGroups)
		.values({ organizationId: ORG, kind: "group", title: "Support" })
		.returning();
	if (!group) throw new Error("no group");
	await db.insert(chatsGroupMembers).values([
		{ groupId: group.id, userId: OWNER },
		{ groupId: group.id, userId: STAYS, role: "owner" },
	]);
	return group.id;
}

async function devIn(
	groupId: string,
	of: { ownerUserId: string } | { groupId: string },
) {
	const [dev] = await db
		.insert(chatsAgents)
		.values({
			organizationId: ORG,
			kind: "ownerUserId" in of ? "custom" : "group",
			name: "Scout",
			color: "#F2B23E",
			...of,
		})
		.returning();
	if (!dev) throw new Error("no Dev");
	await db.insert(chatsGroupAgents).values({ groupId, agentId: dev.id });
	return { devAgentId: dev.id, devGroupId: groupId };
}

test("a person's Dev stops running automations once its owner is out of the organization; the group's Dev goes on", async () => {
	const groupId = await sharedChat();
	const theirs = await devIn(groupId, { ownerUserId: OWNER });
	const ofGroup = await devIn(groupId, { groupId });
	expect(await checkDevRuns(theirs)).toMatchObject({ ok: true });

	const event = { userId: OWNER, actorId: STAYS, reason: "test" };
	await db.insert(accountBanEvents).values({ ...event, banned: true });
	expect(await checkDevRuns(theirs)).toMatchObject({
		ok: false,
		code: "FORBIDDEN",
	});
	expect(await checkDevRuns(ofGroup)).toMatchObject({ ok: true });
	await db.insert(accountBanEvents).values({ ...event, banned: false });
	expect(await checkDevRuns(theirs)).toMatchObject({ ok: true });

	await db
		.delete(members)
		.where(and(eq(members.organizationId, ORG), eq(members.userId, OWNER)));

	expect(await checkDevRuns(theirs)).toMatchObject({
		ok: false,
		code: "FORBIDDEN",
	});
	expect(await checkDevRuns(ofGroup)).toMatchObject({ ok: true });
});
