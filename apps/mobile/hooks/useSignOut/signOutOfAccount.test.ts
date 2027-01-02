import { afterEach, beforeEach, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import {
	clearWarmTerminals,
	createWarmTerminalWriter,
	readWarmTerminal,
} from "@/lib/terminal/warmTerminalCache";
import { usePendingPromptsStore } from "@/screens/(authenticated)/workspace/[id]/stores/pendingPromptsStore";
import { signOutOfAccount } from "./signOutOfAccount";

function deviceStorage() {
	const removed: string[] = [];
	return {
		removed,
		getItem: async () => null,
		setItem: async () => {},
		removeItem: async (key: string) => {
			removed.push(key);
		},
	};
}
const signedIn = () =>
	usePendingPromptsStore.setState(
		usePendingPromptsStore.getInitialState(),
		true,
	);

beforeEach(signedIn);
afterEach(signedIn);

test("the outgoing account's data is gone before an offline logout can expose sign-in", async () => {
	const client = new QueryClient();
	const key = ["cloud", "user", "myOrganizations", "first"];
	client.setQueryData(key, ["private"]);
	const rememberWarmTerminal = createWarmTerminalWriter();
	rememberWarmTerminal("first", { data: "private", epoch: null, seq: 0 });
	usePendingPromptsStore.getState().queue("chat", {
		commandId: "command",
		workspaceId: "workspace",
		content: [{ type: "text", text: "private" }],
	});

	const storage = deviceStorage();

	await expect(
		signOutOfAccount(
			client,
			async () => {
				expect(client.getQueryData(key)).toBeUndefined();
				expect(readWarmTerminal("first")).toBeNull();
				expect(usePendingPromptsStore.getState().bySession).toEqual({});
				expect(storage.removed).toEqual(["pending-prompts-v1"]);
				throw new Error("offline");
			},
			storage,
		),
	).rejects.toThrow("offline");
});

test("a chat screen still open under another screen at sign-out cannot put its unsent prompt back", async () => {
	const prompt = {
		commandId: "command",
		content: [{ type: "text" as const, text: "private" }],
	};
	usePendingPromptsStore.getState().hold("chat", "workspace", prompt);

	await signOutOfAccount(new QueryClient(), async () => {}, deviceStorage());
	usePendingPromptsStore.getState().queueFirst("chat", "workspace", [prompt]);

	expect(usePendingPromptsStore.getState().bySession).toEqual({});
	expect(usePendingPromptsStore.getState().withScreen).toEqual({});
});

test("a late snapshot from a signed-out terminal cannot restore or overwrite scrollback", async () => {
	const oldView = createWarmTerminalWriter();
	const snapshot = { data: "private", epoch: null, seq: 1 };
	await signOutOfAccount(
		new QueryClient(),
		async () => {
			oldView("late", snapshot);
		},
		deviceStorage(),
	);
	expect(readWarmTerminal("late")).toBeNull();
	const newView = createWarmTerminalWriter();
	newView("late", { ...snapshot, data: "new" });
	oldView("late", snapshot);
	expect(readWarmTerminal("late")?.data).toBe("new");
	clearWarmTerminals();
});
