import {
	afterEach,
	beforeEach,
	expect,
	type Mock,
	spyOn,
	test,
} from "bun:test";
import {
	chatsGroupChannel,
	chatsUserChannel,
} from "@superset/shared/chats-realtime";
import { postChats } from "./publish";

const GROUP = "33333333-3333-4333-8333-333333333333";
const membersOf = async () => ["ann", "bob"];

let fetched: Mock<typeof fetch>;
let warn: Mock<typeof console.warn>;
beforeEach(() => {
	fetched = spyOn(globalThis, "fetch").mockImplementation(
		(async () => new Response("{}")) as unknown as typeof fetch,
	);
	warn = spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
	fetched.mockRestore();
	warn.mockRestore();
});

const sent = () =>
	fetched.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));

test("a group's event is one request that names its members and says which group it is about", async () => {
	await postChats(
		chatsGroupChannel(GROUP),
		{ type: "dev.updated", dev: { id: "d" } },
		{},
		membersOf,
	);
	expect(sent()).toEqual([
		{
			channel: chatsGroupChannel(GROUP),
			userIds: ["ann", "bob"],
			data: { type: "dev.updated", groupId: GROUP, dev: { id: "d" } },
			ephemeral: false,
		},
	]);
});

test("someone just removed can still be told, and a member with their own copy left out", async () => {
	await postChats(
		chatsGroupChannel(GROUP),
		{ type: "member.left" },
		{ alsoTo: ["cat"], notTo: "ann" },
		membersOf,
	);
	expect(sent()[0].userIds).toEqual(["bob", "cat"]);
});

test("a person's own event goes to their channel as it is", async () => {
	const channel = chatsUserChannel(GROUP);
	await postChats(channel, { type: "groups.changed" }, {}, membersOf);
	expect(sent()).toEqual([
		{ channel, data: { type: "groups.changed" }, ephemeral: false },
	]);
});

test("typing and read markers go to open sockets only; a message is kept for a resume", async () => {
	for (const type of ["typing", "chat.read", "message.created"]) {
		await postChats(chatsGroupChannel(GROUP), { type }, {}, membersOf);
	}
	expect(sent().map((body) => body.ephemeral)).toEqual([true, true, false]);
});

test("a members lookup that fails once is repeated", async () => {
	let calls = 0;
	await postChats(
		chatsGroupChannel(GROUP),
		{ type: "typing" },
		{},
		async () => {
			if (++calls === 1) throw new Error("connection reset");
			return ["ann"];
		},
	);
	expect(sent().map((body) => body.userIds)).toEqual([["ann"]]);
});
