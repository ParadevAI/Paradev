import { afterAll, beforeAll, expect, test } from "bun:test";
import { stub } from "../../../test/stub";

const objectStore = new Map<string, Uint8Array>();
stub(await import("../../lib/r2"), {
	getObject: async (key: string) =>
		objectStore.has(key) ? new Response(objectStore.get(key)) : null,
	headObject: async (key: string) => {
		const body = objectStore.get(key);
		return body ? { sizeBytes: body.length, contentType: null } : null;
	},
	putObject: async ({ key, body }: { key: string; body: Uint8Array }) => {
		objectStore.set(key, body);
	},
	deleteObjects: async (keys: string[]) => {
		for (const key of keys) objectStore.delete(key);
	},
	listObjects: async (prefix: string) =>
		[...objectStore.keys()]
			.filter((key) => key.startsWith(prefix))
			.map((key) => ({ key, lastModified: undefined })),
	presignedGetUrl: async (key: string) => `https://storage.test/${key}`,
	presignedPutUrl: async ({ key }: { key: string }) => ({
		url: `https://storage.test/${key}`,
		headers: {},
	}),
});

const published: { channel: string; type: string }[] = [];
stub(await import("./publish"), {
	publishChats: (channel: string, data: { type: string }) => {
		published.push({ channel, type: data.type });
	},
});

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../lib/analytics");
let chatsFlag: boolean | "unreachable" = true;
stub(posthog, {
	isFeatureEnabled: () =>
		chatsFlag === "unreachable"
			? Promise.reject(new Error("PostHog is down"))
			: Promise.resolve(chatsFlag),
});
const {
	chatsAgentSeedFiles,
	chatsAgents,
	chatsSessions,
	chatsTurns,
	files,
	members,
	organizations,
	users,
} = await import("@superset/db/schema");
const { chatsGroupChannel } = await import("@superset/shared/chats-realtime");
const { fileOriginalKey } = await import("@superset/shared/usercontent");
const { eq, inArray } = await import("drizzle-orm");
const { attachmentRouter } = await import("../attachment");
const { chatsRouter } = await import("./chats");
const { forgetChatsFlagAnswers } = await import("./utils/chatsProcedure");
const { setChatsTurnRuntime } = await import("./turns/runtime");
const { memoryBoxes } = await import("./turns/scripted");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const MEMBER = crypto.randomUUID();
const OUTSIDER = crypto.randomUUID();
const PEOPLE = [OWNER, MEMBER, OUTSIDER];
const suffix = Date.now();
const COLOR = "#F2B23E";

const callerFor = (userId: string) =>
	createCallerFactory(
		createTRPCRouter({ chats: chatsRouter, attachment: attachmentRouter }),
	)(
		createTRPCContext({
			session: {
				user: { id: userId, email: `${userId}@example.com` },
				session: { activeOrganizationId: ORG },
			} as never,
			auth: {} as never,
			headers: new Headers(),
		}),
	);
const owner = callerFor(OWNER);
const member = callerFor(MEMBER);
const outsider = callerFor(OUTSIDER);

const code = (call: Promise<unknown>) =>
	call.then(
		() => "OK",
		(error: { code?: string }) => error.code,
	);

/** A group the owner made, with the member added to it. */
async function sharedGroup() {
	const created = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Launch",
	});
	await owner.chats.addMember({ groupId: created.group.id, userId: MEMBER });
	return created;
}

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Chats Org", slug: `chats-org-${suffix}` });
	await db.insert(users).values(
		PEOPLE.map((id, index) => ({
			id,
			name: `Person ${index}`,
			email: `chats-${index}-${suffix}@example.com`,
			organizationIds: [ORG],
		})),
	);
	await db.insert(members).values(
		PEOPLE.map((userId) => ({
			id: crypto.randomUUID(),
			organizationId: ORG,
			userId,
			role: "member",
			createdAt: new Date(),
		})),
	);
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, PEOPLE));
});

test("a group comes with its own Dev, and a non-member cannot tell it exists", async () => {
	const created = await sharedGroup();
	expect(created.dev.kind).toBe("group");
	expect(created.groupDev.devId).toBe(created.dev.id);
	expect(
		await code(
			outsider.chats.sendMessage({ groupId: created.group.id, text: "hi" }),
		),
	).toBe("NOT_FOUND");
});

test("a send repeated with its clientId posts once", async () => {
	const { group } = await sharedGroup();
	published.length = 0;
	const send = () =>
		member.chats.sendMessage({
			groupId: group.id,
			text: "hello",
			clientId: "local-1",
		});
	const first = await send();
	const again = await send();
	expect(again.message.id).toBe(first.message.id);
	expect(published).toEqual([
		{ channel: chatsGroupChannel(group.id), type: "message.created" },
	]);
});

test("only a group's owner renames or deletes it", async () => {
	const { group } = await sharedGroup();
	expect(
		await code(member.chats.renameGroup({ groupId: group.id, title: "Mine" })),
	).toBe("FORBIDDEN");
	expect(await code(member.chats.deleteGroup({ groupId: group.id }))).toBe(
		"FORBIDDEN",
	);
	expect(await code(owner.chats.deleteGroup({ groupId: group.id }))).toBe("OK");
});

test("a group deleted while its Dev works takes the Dev's session logs with it", async () => {
	const { group, dev } = await sharedGroup();
	const [session] = await db
		.insert(chatsSessions)
		.values({ agentId: dev.id, groupId: group.id, kind: "chat" })
		.returning({ id: chatsSessions.id });
	await db
		.insert(chatsTurns)
		.values({ agentId: dev.id, groupId: group.id, status: "running" });
	const deleted: string[] = [];
	setChatsTurnRuntime({
		boxes: memoryBoxes(),
		functionTurns: {
			deleteSessionLog: async (sessionId: string) => {
				deleted.push(sessionId);
			},
		},
	} as never);
	try {
		expect(await code(owner.chats.deleteGroup({ groupId: group.id }))).toBe(
			"OK",
		);
	} finally {
		setChatsTurnRuntime(null);
	}
	expect(deleted).toEqual([session?.id ?? ""]);
});

test("a group deleted while its Dev works in another chat too leaves the Dev's box up", async () => {
	const { group } = await sharedGroup();
	const mine = await owner.chats.createDev({
		organizationId: ORG,
		name: "Both",
		color: COLOR,
		description: "Works in two chats",
	});
	const devId = mine.dev.id;
	await owner.chats.addDevToGroup({ groupId: group.id, devId });
	const [there] = await db
		.insert(chatsSessions)
		.values({ agentId: devId, groupId: group.id, kind: "chat" })
		.returning({ id: chatsSessions.id });
	await db.insert(chatsTurns).values(
		[group.id, mine.group.id].map((groupId) => ({
			agentId: devId,
			groupId,
			runtime: "function" as const,
			status: "running" as const,
			startedAt: new Date(),
		})),
	);
	await db
		.update(chatsAgents)
		.set({ status: "running", boxId: "box_1" })
		.where(eq(chatsAgents.id, devId));
	const stopped: string[] = [];
	const boxes = memoryBoxes({
		commands: () => ({
			run: async ({ env }) => {
				stopped.push(JSON.stringify(env));
				return { exitCode: 0, stdout: "[]", stderr: "" };
			},
			readFile: async () => null,
			writeFile: async () => {},
		}),
	});
	await boxes.wake(devId, { boxId: "box_1", credential: "", env: {} });
	setChatsTurnRuntime({ boxes } as never);
	try {
		await owner.chats.deleteGroup({ groupId: group.id });
	} finally {
		setChatsTurnRuntime(null);
	}
	expect(await boxes.status(devId)).not.toBeNull();
	expect(stopped.join()).toContain(there?.id ?? "no session");
	const [agent] = await db
		.select({ status: chatsAgents.status, boxId: chatsAgents.boxId })
		.from(chatsAgents)
		.where(eq(chatsAgents.id, devId));
	expect(agent).toEqual({ status: "running", boxId: "box_1" });
});

test("a bootstrap names the turns running now in the person's chats, so an app that just started can follow them", async () => {
	const { group, dev } = await sharedGroup();
	const [running] = await db
		.insert(chatsTurns)
		.values({
			agentId: dev.id,
			groupId: group.id,
			status: "running",
			startedAt: new Date(),
		})
		.returning({ id: chatsTurns.id });
	await db.insert(chatsTurns).values({
		agentId: dev.id,
		groupId: group.id,
		status: "running",
		startedAt: new Date(Date.now() - 24 * 3_600_000),
	});
	const seen = await member.chats.bootstrap({ organizationId: ORG });
	expect(
		seen.runningTurns?.filter((turn) => turn.groupId === group.id),
	).toEqual([{ turnId: running?.id ?? "", devId: dev.id, groupId: group.id }]);
	const other = await outsider.chats.bootstrap({ organizationId: ORG });
	expect(other.runningTurns?.some((turn) => turn.groupId === group.id)).toBe(
		false,
	);
});

test("the owner removes people and others leave; their Devs go with them", async () => {
	const { group } = await sharedGroup();
	const mine = await member.chats.createDev({
		organizationId: ORG,
		name: "Helper",
		color: COLOR,
		description: "Helps",
	});
	await member.chats.addDevToGroup({ groupId: group.id, devId: mine.dev.id });
	const target = { groupId: group.id, userId: MEMBER };
	expect(
		await code(member.chats.removeMember({ groupId: group.id, userId: OWNER })),
	).toBe("FORBIDDEN");
	expect(await code(member.chats.removeMember(target))).toBe("OK");
	const after = await owner.chats.bootstrap({ organizationId: ORG });
	const left = after.groups.find((entry) => entry.id === group.id);
	expect(left?.members.map((person) => person.id)).toEqual([OWNER]);
	expect(
		after.groupDevs.some(
			(link) => link.groupId === group.id && link.devId === mine.dev.id,
		),
	).toBe(false);
	expect(
		await code(member.chats.sendMessage({ groupId: group.id, text: "hi" })),
	).toBe("NOT_FOUND");
	expect(
		await code(owner.chats.removeMember({ groupId: group.id, userId: OWNER })),
	).toBe("BAD_REQUEST");
});

test("an owner who leaves hands the group to the longest-standing member", async () => {
	const { group } = await sharedGroup();
	expect(
		await code(owner.chats.removeMember({ groupId: group.id, userId: OWNER })),
	).toBe("OK");
	const after = await member.chats.bootstrap({ organizationId: ORG });
	const kept = after.groups.find((entry) => entry.id === group.id);
	expect(kept?.members).toEqual([
		expect.objectContaining({ id: MEMBER, role: "owner" }),
	]);
	expect(await code(member.chats.deleteGroup({ groupId: group.id }))).toBe(
		"OK",
	);
});

test("a Dev is changed by its owner; a member who shares a group with it is refused, anyone else hears not found", async () => {
	const { group } = await sharedGroup();
	const made = await owner.chats.createDev({
		organizationId: ORG,
		name: "Reviewer",
		color: COLOR,
		description: "Reads pull requests",
	});
	await owner.chats.addDevToGroup({ groupId: group.id, devId: made.dev.id });
	const patch = { devId: made.dev.id, name: "Critic" };
	expect(await code(member.chats.updateDev(patch))).toBe("FORBIDDEN");
	expect(await code(outsider.chats.updateDev(patch))).toBe("NOT_FOUND");
	expect((await owner.chats.updateDev(patch)).name).toBe("Critic");
});

test("a member who does not own a Dev sees the names of its plugins, never its settings", async () => {
	const { group } = await sharedGroup();
	const made = await owner.chats.createDev({
		organizationId: ORG,
		name: "Tracker",
		color: COLOR,
		description: "Files issues",
	});
	await owner.chats.addDevToGroup({ groupId: group.id, devId: made.dev.id });
	await owner.chats.updateDev({
		devId: made.dev.id,
		paradevAccess: true,
		plugins: ["linear", "github"],
	});
	const seen = (
		await member.chats.bootstrap({ organizationId: ORG })
	).devs.find((dev) => dev.id === made.dev.id);
	expect(seen?.pluginNames).toEqual(["linear", "github"]);
	expect(seen).not.toHaveProperty("plugins");
	expect(seen).not.toHaveProperty("paradevAccess");
	const own = (await owner.chats.bootstrap({ organizationId: ORG })).devs.find(
		(dev) => dev.id === made.dev.id,
	);
	expect(own).toMatchObject({
		paradevAccess: true,
		plugins: ["linear", "github"],
		pluginNames: ["linear", "github"],
	});
});

test("deleting a Dev a person made takes its 1:1 with it; a personal Dev stays", async () => {
	const personal = await owner.chats.createPersonalDev({
		organizationId: ORG,
		name: "Scout",
		color: COLOR,
	});
	const made = await owner.chats.createDev({
		organizationId: ORG,
		name: "Notes",
		color: COLOR,
		description: "Writes release notes",
	});
	expect(await code(owner.chats.deleteDev({ devId: personal.dev.id }))).toBe(
		"BAD_REQUEST",
	);
	await owner.chats.deleteDev({ devId: made.dev.id });
	const after = await owner.chats.bootstrap({ organizationId: ORG });
	expect(after.groups.some((group) => group.id === made.group.id)).toBe(false);
	expect(after.groups.some((group) => group.id === personal.group.id)).toBe(
		true,
	);
});

test("a shared file opens for the chat's members only, and goes when its message is deleted", async () => {
	const { group } = await sharedGroup();
	const bytes = new TextEncoder().encode("notes");
	const { fileId } = await member.attachment.createUpload({
		name: "notes.txt",
		contentType: "text/plain",
		sizeBytes: bytes.length,
	});
	const unsent = { groupId: group.id, fileId, clientId: "local-file" };
	expect(await code(member.chats.sendFile(unsent))).toBe("BAD_REQUEST");

	objectStore.set(fileOriginalKey(fileId), bytes);
	const sent = await member.chats.sendFile({ ...unsent, text: "see this" });
	expect(sent.file.name).toBe("notes.txt");
	expect(sent.message.text).toBe("see this");
	expect(await code(owner.chats.fileLink({ fileId }))).toBe("OK");
	expect(await code(outsider.chats.fileLink({ fileId }))).toBe("NOT_FOUND");

	await member.chats.deleteMessage({ messageId: sent.message.id });
	expect(objectStore.has(fileOriginalKey(fileId))).toBe(false);
	expect(await db.select().from(files).where(eq(files.id, fileId))).toEqual([]);
});

test("a Dev from the directory is one of your own or one added to a group, once each, with its listing's instructions", async () => {
	const { listings } = await owner.chats.registry();
	expect(listings.map((listing) => listing.slug)).toContain("researcher");
	const page = await owner.chats.registryListing({ slug: "researcher" });
	expect(page.listing.instructions).toContain("# Researcher");

	const mine = await owner.chats.installListing({
		organizationId: ORG,
		slug: "researcher",
		target: { kind: "you" },
		name: "Scholar",
	});
	expect(mine.dev).toMatchObject({
		kind: "custom",
		name: "Scholar",
		listing: { slug: "researcher", version: "1.0.0" },
	});
	expect(
		await db
			.select({ path: chatsAgentSeedFiles.path })
			.from(chatsAgentSeedFiles)
			.where(eq(chatsAgentSeedFiles.agentId, mine.dev.id)),
	).toEqual([{ path: "AGENTS.md" }]);
	const again = { organizationId: ORG, slug: "researcher" };
	expect(
		await code(
			owner.chats.installListing({ ...again, target: { kind: "you" } }),
		),
	).toBe("CONFLICT");
	expect(
		await code(
			owner.chats.installListing({
				organizationId: ORG,
				slug: "planner",
				target: { kind: "you" },
			}),
		),
	).toBe("BAD_REQUEST");

	const { group } = await sharedGroup();
	const target = { kind: "group" as const, groupId: group.id };
	const added = await member.chats.installListing({ ...again, target });
	expect(added.dev).toMatchObject({ kind: "added", groupId: group.id });
	expect(await code(owner.chats.installListing({ ...again, target }))).toBe(
		"CONFLICT",
	);
	expect(await code(outsider.chats.installListing({ ...again, target }))).toBe(
		"NOT_FOUND",
	);
	const removal = { groupId: group.id, devId: added.dev.id };
	await owner.chats.removeDevFromGroup(removal);
	const after = await owner.chats.bootstrap({ organizationId: ORG });
	expect(after.devs.some((dev) => dev.id === added.dev.id)).toBe(false);
});

test("with chats turned off for the person, every call is refused", async () => {
	chatsFlag = false;
	forgetChatsFlagAnswers();
	try {
		expect(await code(owner.chats.bootstrap({ organizationId: ORG }))).toBe(
			"FORBIDDEN",
		);
		expect(
			await code(
				owner.chats.createGroup({ organizationId: ORG, title: "Off" }),
			),
		).toBe("FORBIDDEN");
	} finally {
		chatsFlag = true;
		forgetChatsFlagAnswers();
	}
	expect(await code(owner.chats.bootstrap({ organizationId: ORG }))).toBe("OK");
});

test("while the flag cannot be read calls are refused, and work again once it can", async () => {
	const logged = console.error;
	console.error = () => {};
	chatsFlag = "unreachable";
	forgetChatsFlagAnswers();
	try {
		expect(await code(owner.chats.bootstrap({ organizationId: ORG }))).toBe(
			"FORBIDDEN",
		);
	} finally {
		chatsFlag = true;
		console.error = logged;
	}
	expect(await code(owner.chats.bootstrap({ organizationId: ORG }))).toBe("OK");
});
