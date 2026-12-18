import { afterAll, beforeAll, expect, test } from "bun:test";

const { db, dbWs } = await import("@superset/db/client");
const { chatsAgents, chatsGroups, chatsTurns, organizations, users } =
	await import("@superset/db/schema");
const { eq } = await import("drizzle-orm");
const { resolveTurnDev } = await import("./dev-definition");

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const CHAT = crypto.randomUUID();
const DEV = crypto.randomUUID();
let turnId = "";

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Dev Org", slug: `dev-def-${Date.now()}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `dev-def-${Date.now()}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(chatsGroups).values({
		id: CHAT,
		organizationId: ORG,
		kind: "group",
		title: "Standups",
		createdBy: OWNER,
	});
	await db.insert(chatsAgents).values({
		id: DEV,
		organizationId: ORG,
		kind: "custom",
		name: "Standup",
		color: "#F2B23E",
		ownerUserId: OWNER,
		listingSlug: "standup",
		listingVersion: "1",
	});
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: DEV,
			groupId: CHAT,
			userId: OWNER,
			prompt: "go",
			status: "running",
			startedAt: new Date(),
		})
		.returning({ id: chatsTurns.id });
	turnId = turn?.id ?? "";
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
	await dbWs.$client.end?.().catch(() => {});
});

test("a Dev's own skills are the ones in its /agent folder, not its listing's", async () => {
	const { definition, store } = await resolveTurnDev(
		{ devId: DEV, turnId },
		{
			readFiles: async () => [
				{
					path: "skills/retro/SKILL.md",
					content: "---\nname: retro\ndescription: Run the retro.\n---\n",
				},
			],
			readPlugin: async () => null,
		},
	);
	expect(store.devSkills().map((skill) => skill.name)).toEqual(["retro"]);
	expect(
		definition.skills
			.filter((skill) => skill.source === "dev")
			.map((skill) => skill.name),
	).toEqual(["retro"]);
});
