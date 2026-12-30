import { expect, test } from "bun:test";
import type { ChatFiles } from "../chatFiles";
import { createChatStore } from "./chatStore";

function memoryFiles() {
	const held = new Map<string, { value: string; modifiedAt: number }>();
	let clock = 0;
	const files: ChatFiles = {
		read: (path) => held.get(path)?.value ?? null,
		write: (path, value) => {
			clock += 1;
			held.set(path, { value, modifiedAt: clock });
		},
		remove: (path) => held.delete(path),
		list: (directory) => {
			const entries = new Map<string, number>();
			for (const [path, { modifiedAt }] of held) {
				if (!path.startsWith(`${directory}/`)) continue;
				const [name = ""] = path.slice(directory.length + 1).split("/");
				entries.set(name, modifiedAt);
			}
			return [...entries].map(([name, modifiedAt]) => ({ name, modifiedAt }));
		},
		removeDirectory: (directory) => {
			for (const path of held.keys())
				if (path.startsWith(`${directory}/`)) held.delete(path);
		},
	};
	return { files, paths: () => [...held.keys()] };
}

function openStore(account = "ada") {
	const { files, paths } = memoryFiles();
	const store = createChatStore(files, () => {});
	store.openAccount(account);
	const save = (chatId: string, text: string | null = chatId) => {
		store.write("live", chatId, () => text);
		store.flush();
	};
	return { store, files, paths, save };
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

test("saves wait, and only the last one of a chat is encoded", () => {
	const { files } = memoryFiles();
	const waiting: (() => void)[] = [];
	const store = createChatStore(files, (run) => waiting.push(run));
	store.openAccount("ada");
	const encoded: string[] = [];
	for (const text of ["old", "new"]) {
		store.write("live", "s1", () => {
			encoded.push(text);
			return text;
		});
	}
	expect(encoded).toEqual([]);
	expect(waiting).toHaveLength(1);
	waiting[0]?.();
	expect(encoded).toEqual(["new"]);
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

test("a chat with nothing to keep loses its file", () => {
	const { paths, save } = openStore();
	save("s1");
	save("s1", null);
	expect(paths()).toEqual([]);
});

test("sign-out removes every file, what waits to be saved, and answers still on their way", () => {
	const { store, paths, save } = openStore();
	save("s1");
	const lateWrite = store.writer("stored");
	store.write("live", "s2", () => "waiting");
	store.signOut();
	store.write("live", "s3", () => "closed chat");
	store.openAccount("grace");
	lateWrite("s4", () => "late answer");
	store.flush();
	expect(paths()).toEqual([]);
});

test("another account finds nothing of the one before it", () => {
	const { files, paths, save } = openStore("ada");
	save("s1");
	const next = createChatStore(files, () => {});
	next.openAccount("grace");
	expect(next.read("live", "s1")).toBeNull();
	expect(paths()).toEqual([]);
});
