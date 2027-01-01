import { expect, spyOn, test } from "bun:test";
import { memoryCacheFiles } from "@/lib/testing/memoryCacheFiles";
import { createChatStore } from "./chatStore";

const DAY_MS = 24 * 60 * 60 * 1000;

function openStore() {
	let time = 100 * DAY_MS;
	const now = () => time;
	const { files, paths } = memoryCacheFiles(now);
	const deferred: (() => Promise<void>)[] = [];
	const start = () => {
		const next = createChatStore(files, (run) => deferred.push(run), now);
		next.openAccount("ada");
		return next;
	};
	const store = start();
	const runDeferred = async () => {
		for (const run of deferred.splice(0)) await run();
	};
	return {
		store,
		start,
		files,
		paths,
		deferred,
		runDeferred,
		wait: (ms: number) => {
			time += ms;
		},
		save: (chatId: string, text: string | null = chatId) => {
			time += 1;
			store.write("live", chatId, null, () => text);
			store.flush();
		},
	};
}

test("a chat is one file, which the next app start reads", () => {
	const { files, paths, save } = openStore();
	save("s1", "one");
	save("s2", "two");

	const restarted = createChatStore(files, () => {});
	expect(restarted.read("live", "s1")).toBeNull();
	restarted.openAccount("ada");
	expect(restarted.read("live", "s1")).toBe("one");
	expect(restarted.read("stored", "s1")).toBeNull();
	expect(paths()).toHaveLength(2);
});

test("a save waits, a read does not run it, and only the last one of a chat is encoded", async () => {
	const { store, runDeferred } = openStore();
	const encoded: string[] = [];
	for (const text of ["old", "new"]) {
		store.write("live", "s1", null, () => {
			encoded.push(text);
			return text;
		});
	}
	expect(store.read("live", "s1")).toBeNull();
	expect(encoded).toEqual([]);
	await runDeferred();
	expect(encoded).toEqual(["new"]);
	expect(store.read("live", "s1")).toBe("new");
});

test("a chat that did not change since its last save is not written again", async () => {
	const { store, runDeferred, files } = openStore();
	let encodes = 0;
	const write = (version: string) =>
		store.write("live", "s1", version, () => {
			encodes += 1;
			return version;
		});
	write("e1:1");
	await runDeferred();
	write("e1:1");
	await runDeferred();
	expect(encodes).toBe(1);

	write("e1:2");
	await runDeferred();
	expect(encodes).toBe(2);

	store.remove("live", "s1");
	write("e1:2");
	await runDeferred();
	expect(files.readSync("chat-copies/ada/live/s1.json")).toBe("e1:2");
});

test("a flush during a save keeps the newer text", async () => {
	const { store, runDeferred } = openStore();
	store.write("live", "s1", "e1:1", () => "old");
	const saving = runDeferred();
	store.write("live", "s1", "e1:2", () => "new");
	store.flush();
	await saving;
	expect(store.read("live", "s1")).toBe("new");
});

test("only the 20 chats saved last are kept", () => {
	const { store, paths, save } = openStore();
	for (let index = 0; index < 21; index += 1) save(`s${index}`);
	save("s1");
	save("s21");

	expect(paths()).toHaveLength(20);
	expect(store.read("live", "s0")).toBeNull();
	expect(store.read("live", "s1")).toBe("s1");
	expect(store.read("live", "s2")).toBeNull();
});

test("an app start removes the chats not saved for 14 days", async () => {
	const { start, paths, save, wait, runDeferred } = openStore();
	save("old");
	wait(13 * DAY_MS);
	save("recent");
	wait(2 * DAY_MS);
	start();
	await runDeferred();
	expect(paths()).toEqual(["chat-copies/ada/live/recent.json"]);
});

test("a chat with nothing to keep loses its file", () => {
	const { paths, save } = openStore();
	save("s1");
	save("s1", null);
	expect(paths()).toEqual([]);
});

test("sign-out removes every file, the saves that wait or run, and answers still on their way", async () => {
	const { store, paths, save, runDeferred } = openStore();
	save("s1");
	const lateWrite = store.writer("stored");
	store.write("live", "s2", null, () => "being saved");
	const saving = runDeferred();
	store.signOut();
	store.write("live", "s3", null, () => "closed chat");
	store.openAccount("grace");
	lateWrite("s4", null, () => "late answer");
	await saving;
	store.flush();
	expect(paths()).toEqual([]);
});

test("another account finds nothing of the one before it", () => {
	const { files, paths, save } = openStore();
	save("s1");
	const next = createChatStore(files, () => {});
	next.openAccount("grace");
	expect(next.read("live", "s1")).toBeNull();
	expect(paths()).toEqual([]);
});

test("a disk that fails stops neither a sign-in nor a sign-out", () => {
	const warn = spyOn(console, "warn").mockImplementation(() => {});
	const fail = () => {
		throw new Error("disk is full");
	};
	const store = createChatStore(
		{
			...memoryCacheFiles().files,
			readSync: fail,
			writeSync: fail,
			list: fail,
			remove: fail,
			removeDirectory: fail,
		},
		() => {},
	);
	store.openAccount("ada");
	store.write("live", "s1", null, () => "text");
	store.flush();
	expect(store.read("live", "s1")).toBeNull();
	store.remove("live", "s1");
	store.signOut();
	expect(store.hasAccount()).toBe(false);
	warn.mockRestore();
});
