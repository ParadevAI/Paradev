import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const { db } = await import("@superset/db/client");
const {
	chatsAgents,
	chatsGroupAgents,
	chatsGroupMembers,
	chatsGroups,
	chatsMessages,
	chatsTurns,
	organizations,
	users,
} = await import("@superset/db/schema");
const { eq, inArray } = await import("drizzle-orm");
const { readChatAround, searchChats } = await import("./chat-search");

const ORG = crypto.randomUUID();
const ALICE = crypto.randomUUID();
const BOB = crypto.randomUUID();
const suffix = Date.now();
const word = (name: string) => `${name}${suffix.toString(36)}`;

let dev: string;
let oneToOne: string;
let team: string;
let bobsGroup: string;
const at = (minutes: number) => new Date(Date.UTC(2026, 11, 1, 9, minutes));

async function group(
	kind: "direct" | "group",
	title: string,
	people: string[],
): Promise<string> {
	const [row] = await db
		.insert(chatsGroups)
		.values({ organizationId: ORG, kind, title })
		.returning({ id: chatsGroups.id });
	if (!row) throw new Error("the group was not stored");
	await db
		.insert(chatsGroupMembers)
		.values(people.map((userId) => ({ groupId: row.id, userId })));
	await db.insert(chatsGroupAgents).values({ groupId: row.id, agentId: dev });
	return row.id;
}

async function say(
	groupId: string,
	text: string,
	minutes: number,
	author: { authorId: string } | { authorAgentId: string },
) {
	const [row] = await db
		.insert(chatsMessages)
		.values({ groupId, text, createdAt: at(minutes), ...author })
		.returning({ id: chatsMessages.id });
	if (!row) throw new Error("the message was not stored");
	return row.id;
}

const inOneToOne = () => ({ agentId: dev, groupId: oneToOne });
const inTeam = () => ({ agentId: dev, groupId: team });

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Search Org", slug: `search-org-${suffix}` });
	await db.insert(users).values([
		{
			id: ALICE,
			name: "Alice",
			email: `alice-${suffix}@example.com`,
			organizationIds: [ORG],
		},
		{
			id: BOB,
			name: "Bob",
			email: `bob-${suffix}@example.com`,
			organizationIds: [ORG],
		},
	]);
	const [agent] = await db
		.insert(chatsAgents)
		.values({
			organizationId: ORG,
			kind: "personal",
			name: "Juniper",
			color: "#F2B23E",
			ownerUserId: ALICE,
		})
		.returning({ id: chatsAgents.id });
	if (!agent) throw new Error("the Dev was not stored");
	dev = agent.id;
	oneToOne = await group("direct", "Juniper", [ALICE]);
	team = await group("group", "Offsite team", [ALICE, BOB]);
	bobsGroup = await group("group", "Bob's corner", [BOB]);
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, [ALICE, BOB]));
});

describe("searching past chats", () => {
	test("a word said in another chat is found with its chat, author and a snippet around it", async () => {
		const city = word("lisbon");
		const id = await say(
			team,
			`${"We went back and forth on venues for a long while. ".repeat(6)}Then <@user:${ALICE}> decided on ${city} for the offsite.`,
			1,
			{ authorId: BOB },
		);
		const { hits } = await searchChats(inOneToOne(), { query: city });
		expect(hits).toEqual([
			{
				chat: "Offsite team",
				chatId: team,
				messageId: id,
				author: "Bob",
				at: at(1).toISOString(),
				snippet: expect.stringContaining(
					`Then @Alice decided on ${city} for the offsite.`,
				),
			},
		]);
		expect(hits[0]?.snippet.startsWith("…")).toBe(true);
	});

	test("messages with more of the words come first, then the newest", async () => {
		const [budget, venue] = [word("budget"), word("venue")];
		const older = await say(team, `${budget} and ${venue} agreed`, 2, {
			authorId: ALICE,
		});
		const newer = await say(team, `${budget} only`, 3, {
			authorAgentId: dev,
		});
		const newest = await say(team, `the ${budget} again`, 4, {
			authorId: BOB,
		});
		const { hits } = await searchChats(inTeam(), {
			query: `${budget} ${venue}`,
		});
		expect(hits.map((hit) => hit.messageId)).toEqual([older, newest, newer]);
		expect(hits[2]?.author).toBe("Juniper");
	});

	test("a word is matched as the start of a longer word", async () => {
		const id = await say(team, `${word("deploy")}ment is done`, 5, {
			authorId: BOB,
		});
		const { hits } = await searchChats(inTeam(), { query: word("deploy") });
		expect(hits.map((hit) => hit.messageId)).toEqual([id]);
	});

	test("a code full text can't match is found as plain text", async () => {
		const code = `x.${suffix}`;
		const id = await say(team, `the build is at ${code}/b`, 6, {
			authorId: BOB,
		});
		const { hits } = await searchChats(inTeam(), { query: code });
		expect(hits.map((hit) => hit.messageId)).toEqual([id]);
	});

	test("a deleted message and another Dev's private answer are not found", async () => {
		const secret = word("pineapple");
		const id = await say(team, `the ${secret} plan`, 7, { authorId: BOB });
		await db.delete(chatsMessages).where(eq(chatsMessages.id, id));
		const [asker] = await db
			.insert(chatsTurns)
			.values({
				agentId: dev,
				groupId: team,
				prompt: "ask",
				status: "ended",
			})
			.returning({ id: chatsTurns.id });
		await db.insert(chatsTurns).values({
			agentId: dev,
			groupId: team,
			prompt: "What is the plan?",
			parentTurnId: asker?.id,
			startedBy: "ask",
			status: "ended",
			answer: `The ${secret} plan.`,
		});
		expect((await searchChats(inOneToOne(), { query: secret })).hits).toEqual(
			[],
		);
		expect((await searchChats(inTeam(), { query: secret })).hits).toEqual([]);
	});

	test("in a group, a match only in the owner's 1:1 is not found, and opening it from the group is refused", async () => {
		const note = word("passport");
		const id = await say(oneToOne, `my ${note} number is in the drawer`, 8, {
			authorId: ALICE,
		});
		expect(
			(await searchChats(inOneToOne(), { query: note })).hits.map(
				(hit) => hit.messageId,
			),
		).toEqual([id]);
		expect((await searchChats(inTeam(), { query: note })).hits).toEqual([]);
		await expect(readChatAround(inTeam(), { messageId: id })).rejects.toThrow(
			"No such message in the chats you can search here",
		);
	});

	test("in the owner's 1:1, a group the owner left is not searched", async () => {
		const plan = word("garden");
		await say(bobsGroup, `the ${plan} plan`, 9, { authorId: BOB });
		const inTeamToo = await say(team, `the ${plan} plan too`, 10, {
			authorId: BOB,
		});
		expect(
			(await searchChats(inOneToOne(), { query: plan })).hits.map(
				(hit) => hit.messageId,
			),
		).toEqual([inTeamToo]);
	});

	test("in a 1:1 that has someone besides the owner, only that chat is searched", async () => {
		const shared = await group("direct", "Juniper", [ALICE, BOB]);
		const topic = word("ferry");
		await say(team, `the ${topic} times`, 11, { authorId: BOB });
		expect(
			(await searchChats({ agentId: dev, groupId: shared }, { query: topic }))
				.hits,
		).toEqual([]);
	});

	test("a cursor pages on to the next hits", async () => {
		const tag = word("standup");
		const ids: string[] = [];
		for (let minute = 20; minute < 25; minute++)
			ids.push(await say(team, `${tag} ${minute}`, minute, { authorId: BOB }));
		const first = await searchChats(inTeam(), { query: tag, limit: 2 });
		const second = await searchChats(inTeam(), {
			query: tag,
			limit: 2,
			before: first.next ?? "",
		});
		const third = await searchChats(inTeam(), {
			query: tag,
			limit: 2,
			before: second.next ?? "",
		});
		expect(
			[...first.hits, ...second.hits, ...third.hits].map(
				(hit) => hit.messageId,
			),
		).toEqual(ids.reverse());
		expect(third.next).toBeNull();
		expect(
			await searchChats(inTeam(), { query: "!!!", before: first.next ?? "" }),
		).toEqual({ hits: [], next: null });
	});
});

describe("opening a hit", () => {
	test("gives the messages just before and after it, oldest first, by its id or its short id", async () => {
		const thread = word("thread");
		const ids: string[] = [];
		for (let minute = 30; minute < 37; minute++)
			ids.push(
				await say(team, `${thread} ${minute}`, minute, { authorId: BOB }),
			);
		const opened = await readChatAround(inOneToOne(), {
			messageId: ids[3] ?? "",
			before: 2,
			after: 1,
		});
		expect(opened.chat).toBe("Offsite team");
		expect(opened.messages.map((message) => message.id)).toEqual(
			ids.slice(1, 5),
		);
		expect(opened.messages[0]).toMatchObject({
			author: "Bob",
			text: `${thread} 31`,
		});
		const short = await readChatAround(inTeam(), {
			messageId: `#${ids[3]?.slice(0, 8)}`,
			before: 0,
			after: 0,
		});
		expect(short.messages.map((message) => message.id)).toEqual([ids[3]]);
		await expect(
			readChatAround(inTeam(), { messageId: "a".repeat(33) }),
		).rejects.toThrow("No such message in the chats you can search here");
	});

	test("a message in a group the owner left is refused from the owner's 1:1", async () => {
		const id = await say(bobsGroup, "just Bob here", 40, { authorId: BOB });
		await expect(
			readChatAround(inOneToOne(), { messageId: id }),
		).rejects.toThrow("No such message in the chats you can search here");
	});
});
