import { beforeEach, expect, test } from "bun:test";
import {
	backgroundChats,
	useBackgroundChatsStore,
} from "../../../stores/backgroundChatsStore";
import { usePendingPromptsStore } from "../../../stores/pendingPromptsStore";
import { clearSavedPrompts, keepSavedPrompts } from "./keepSavedPrompts";

const prompt = (value: string) => ({
	commandId: value,
	workspaceId: "workspace",
	content: [{ type: "text" as const, text: value }],
});
const state = () => usePendingPromptsStore.getState();
const queued = (sessionId: string) =>
	state().bySession[sessionId]?.map((entry) => entry.commandId);

function deviceStorage(read: () => Promise<string | null>) {
	const written: string[] = [];
	return {
		written,
		getItem: read,
		setItem: async (_key: string, value: string) => {
			written.push(value);
		},
		removeItem: async (key: string) => {
			if (key === "pending-prompts-v1") written.length = 0;
		},
	};
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

const newStart = () => {
	usePendingPromptsStore.setState(
		usePendingPromptsStore.getInitialState(),
		true,
	);
	useBackgroundChatsStore.setState(
		useBackgroundChatsStore.getInitialState(),
		true,
	);
};
const sentForWithNoScreen = () =>
	backgroundChats(
		state().bySession,
		useBackgroundChatsStore.getState(),
		state().withScreen,
	).map((chat) => chat.sessionId);

beforeEach(newStart);

test("a prompt that was not sent when the app closed is in the queue after the next start", async () => {
	const firstRun = deviceStorage(async () => null);
	const stopFirst = keepSavedPrompts(firstRun, "user");
	await settled();
	state().queue("chat", prompt("waiting"));
	state().hold("chat", "workspace", prompt("on-screen"));
	stopFirst();
	usePendingPromptsStore.setState(
		usePendingPromptsStore.getInitialState(),
		true,
	);

	const stop = keepSavedPrompts(
		deviceStorage(async () => firstRun.written.at(-1) ?? null),
		"user",
	);
	await settled();

	expect(queued("chat")).toEqual(["on-screen", "waiting"]);
	expect(state().ownerId).toBe("user");
	expect(sentForWithNoScreen()).toEqual(["chat"]);
	stop();
});

test("a chat found blocked is not sent for after the next start, and one that only waited too long is", async () => {
	const firstRun = deviceStorage(async () => null);
	const stopFirst = keepSavedPrompts(firstRun, "user");
	await settled();
	state().queue("closed", prompt("for a closed chat"));
	state().queue("slow", prompt("for a slow host"));
	useBackgroundChatsStore.getState().giveUp("closed", "blocked");
	useBackgroundChatsStore.getState().giveUp("slow", "timeout");
	stopFirst();
	newStart();

	const secondRun = deviceStorage(async () => firstRun.written.at(-1) ?? null);
	const stop = keepSavedPrompts(secondRun, "user");
	await settled();

	expect(queued("closed")).toEqual(["for a closed chat"]);
	expect(sentForWithNoScreen()).toEqual(["slow"]);
	expect(JSON.parse(secondRun.written.at(-1) ?? "{}").blocked).toEqual([
		"closed",
	]);
	stop();
});

test("a prompt the box took is not saved any more", async () => {
	const storage = deviceStorage(async () => null);
	const stop = keepSavedPrompts(storage, "user");
	await settled();
	state().queue("chat", prompt("sent"));

	state().removeSent("sent");

	expect(JSON.parse(storage.written.at(-1) ?? "")).toEqual({
		ownerId: "user",
		bySession: {},
		withScreen: {},
		blocked: [],
	});
	stop();
});

test("storage that holds no prompts keeps the prompts of this run", async () => {
	state().queue("chat", prompt("typed before the read ended"));
	const storage = deviceStorage(async () => "not json");
	const stop = keepSavedPrompts(storage, "user");
	await settled();

	expect(queued("chat")).toEqual(["typed before the read ended"]);
	expect(state().ownerId).toBe("user");
	expect(storage.written).toHaveLength(1);
	stop();
});

test("a saved record that could not be read is not written over, and is read again at the next change", async () => {
	const saved = JSON.stringify({
		ownerId: "user",
		bySession: { chat: [prompt("saved by the last run")] },
	});
	let readable = false;
	const storage = deviceStorage(async () => {
		if (!readable) throw new Error("no storage");
		return saved;
	});
	state().queue("chat", prompt("typed before the read ended"));
	const stop = keepSavedPrompts(storage, "user");
	await settled();

	expect(storage.written).toEqual([]);
	expect(queued("chat")).toEqual(["typed before the read ended"]);

	readable = true;
	state().queue("other", prompt("typed later"));
	await settled();

	expect(queued("chat")).toEqual([
		"saved by the last run",
		"typed before the read ended",
	]);
	expect(storage.written).toHaveLength(1);
	stop();
});

test("the prompts one user did not send are not put back for the next user of the device", async () => {
	const firstUser = deviceStorage(async () => null);
	const stopFirst = keepSavedPrompts(firstUser, "first");
	await settled();
	state().queue("chat", prompt("private"));
	stopFirst();

	const stop = keepSavedPrompts(
		deviceStorage(async () => firstUser.written.at(-1) ?? null),
		"second",
	);
	await settled();

	expect(state().bySession).toEqual({});
	stop();
});

test("a saved record that is not in the shape this version writes is ignored", async () => {
	state().queue("chat", prompt("typed before the read ended"));
	const stop = keepSavedPrompts(
		deviceStorage(async () =>
			JSON.stringify({ ownerId: "user", bySession: { chat: "not a list" } }),
		),
		"user",
	);
	await settled();

	expect(queued("chat")).toEqual(["typed before the read ended"]);
	stop();
});

test("sign-out takes the saved prompts off the device, also when no saver runs", async () => {
	const storage = deviceStorage(async () => null);
	await storage.setItem("pending-prompts-v1", "saved by an earlier run");

	await clearSavedPrompts(storage);

	expect(storage.written).toEqual([]);
});
