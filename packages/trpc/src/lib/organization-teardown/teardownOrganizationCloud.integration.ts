import { afterAll, beforeAll, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsGroupAgents,
	chatsGroups,
	chatsSessions,
	organizations,
	users,
} from "@superset/db/schema";
import { eq, inArray } from "drizzle-orm";
import { setChatsTurnRuntime } from "../../router/chats/turns/runtime";
import { memoryBoxes } from "../../router/chats/turns/scripted";
import { teardownOrganizationCloud } from "./teardownOrganizationCloud";

const ORG = crypto.randomUUID();
const OTHER = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const destroyed: string[] = [];
const deletedLogs: string[] = [];

beforeAll(async () => {
	await db.insert(organizations).values(
		[ORG, OTHER].map((id) => ({
			id,
			name: "Teardown",
			slug: `teardown-${id}`,
		})),
	);
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `${OWNER}@example.com`,
		organizationIds: [ORG, OTHER],
	});
	setChatsTurnRuntime({
		boxes: {
			...memoryBoxes(),
			destroy: async (id: string) => {
				destroyed.push(id);
			},
		},
		functionTurns: {
			deleteSessionLog: async (id: string) => {
				deletedLogs.push(id);
			},
		},
	} as never);
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(inArray(organizations.id, [ORG, OTHER]));
	await db.delete(users).where(eq(users.id, OWNER));
});

async function devWithSessions(organizationId: string) {
	const [group] = await db
		.insert(chatsGroups)
		.values({ organizationId, kind: "direct", title: "Scout" })
		.returning();
	const [dev] = await db
		.insert(chatsAgents)
		.values({
			organizationId,
			kind: "custom",
			name: "Scout",
			color: "#F2B23E",
			ownerUserId: OWNER,
		})
		.returning();
	if (!group || !dev) throw new Error("no Dev");
	await db
		.insert(chatsGroupAgents)
		.values({ groupId: group.id, agentId: dev.id });
	const place = { agentId: dev.id, groupId: group.id };
	const [chat] = await db
		.insert(chatsSessions)
		.values({ ...place, kind: "chat" })
		.returning();
	if (!chat) throw new Error("no session");
	const [helper] = await db
		.insert(chatsSessions)
		.values({ ...place, kind: "helper", parentSessionId: chat.id })
		.returning();
	if (!helper) throw new Error("no helper session");
	return { id: dev.id, sessions: [chat.id, helper.id] };
}

test("an organization's Devs go with their boxes and every session log; another organization's stay", async () => {
	const dev = await devWithSessions(ORG);
	const kept = await devWithSessions(OTHER);

	expect(
		await teardownOrganizationCloud(ORG, {
			deps: { providerCallsAllowed: () => true, settle: async () => {} },
		}),
	).toBe("done");

	expect(destroyed).toEqual([dev.id]);
	expect(deletedLogs.sort()).toEqual(dev.sessions.sort());
	const left = await db
		.select({ id: chatsAgents.id })
		.from(chatsAgents)
		.where(inArray(chatsAgents.id, [dev.id, kept.id]));
	expect(left).toEqual([{ id: kept.id }]);
});
