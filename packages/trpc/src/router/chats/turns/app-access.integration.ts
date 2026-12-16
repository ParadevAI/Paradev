import { afterAll, beforeAll, expect, test } from "bun:test";

const { db, dbWs } = await import("@superset/db/client");
const {
	chatsAgents,
	chatsGroupAgents,
	chatsGroups,
	chatsTurns,
	organizations,
	users,
} = await import("@superset/db/schema");
const { eq } = await import("drizzle-orm");
const { appCaller, paradevCaller } = await import("./app-access");
const { generateBoxKeys, signBoxCredential, signTurnToken } = await import(
	"./box-tokens"
);

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const CHAT = crypto.randomUUID();
const OWN_DEV = crypto.randomUUID();
const GROUP_DEV = crypto.randomUUID();
const keys = await generateBoxKeys();

async function runningTurn(agentId: string) {
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId,
			groupId: CHAT,
			userId: OWNER,
			prompt: "go",
			status: "running",
			startedAt: new Date(),
		})
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("no turn");
	return turn.id;
}

async function turnHeaders(agentId: string) {
	const { token } = await signTurnToken(keys, {
		turnId: await runningTurn(agentId),
		agentId,
		groupId: CHAT,
	});
	return new Headers({ "x-dev-turn": token, "x-dev-chat": CHAT });
}

const refusal = (headers: Headers, app?: string) =>
	appCaller(keys, headers, app).then(
		() => null,
		(error: { code: string }) => error.code,
	);

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Turn Org", slug: `turn-org-${Date.now()}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `turn-${Date.now()}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(chatsGroups).values({
		id: CHAT,
		organizationId: ORG,
		kind: "group",
		title: "Turns",
		createdBy: OWNER,
	});
	await db.insert(chatsAgents).values([
		{
			id: OWN_DEV,
			organizationId: ORG,
			kind: "custom",
			name: "Own",
			color: "#F2B23E",
			ownerUserId: OWNER,
			paradevAccess: true,
			plugins: ["linear"],
		},
		{
			id: GROUP_DEV,
			organizationId: ORG,
			kind: "group",
			name: "Group",
			color: "#F2B23E",
			groupId: CHAT,
		},
	]);
	await db.insert(chatsGroupAgents).values([
		{ groupId: CHAT, agentId: OWN_DEV },
		{ groupId: CHAT, agentId: GROUP_DEV },
	]);
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
	await dbWs.$client.end?.().catch(() => {});
});

test("a turn token passes the same app grants as the box credential", async () => {
	const headers = await turnHeaders(OWN_DEV);
	expect(await paradevCaller(keys, headers)).toEqual({
		agentId: OWN_DEV,
		organizationId: ORG,
		ownerUserId: OWNER,
		askedByUserId: OWNER,
		groupId: CHAT,
		app: "paradev",
	});
	expect(await appCaller(keys, headers, "linear")).toMatchObject({
		app: "linear",
	});
	expect(await refusal(headers, "github")).toBe("not_selected");
	expect(await refusal(await turnHeaders(GROUP_DEV))).toBe("no_apps");
});

test("the box credential still reaches the apps", async () => {
	await runningTurn(OWN_DEV);
	const boxId = `box-${crypto.randomUUID()}`;
	await db
		.update(chatsAgents)
		.set({ boxId })
		.where(eq(chatsAgents.id, OWN_DEV));
	const credential = await signBoxCredential(keys, { agentId: OWN_DEV, boxId });
	expect(
		await paradevCaller(
			keys,
			new Headers({ "x-dev-box": credential, "x-dev-chat": CHAT }),
		),
	).toMatchObject({ agentId: OWN_DEV, ownerUserId: OWNER, groupId: CHAT });
});
