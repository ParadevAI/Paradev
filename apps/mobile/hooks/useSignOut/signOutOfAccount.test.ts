import { expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import {
	clearWarmTerminals,
	createWarmTerminalWriter,
	readWarmTerminal,
} from "@/lib/terminal/warmTerminalCache";
import { usePendingPromptsStore } from "@/screens/(authenticated)/workspace/[id]/stores/pendingPromptsStore";
import { signOutOfAccount } from "./signOutOfAccount";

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

	await expect(
		signOutOfAccount(client, async () => {
			expect(client.getQueryData(key)).toBeUndefined();
			expect(readWarmTerminal("first")).toBeNull();
			expect(usePendingPromptsStore.getState().bySession).toEqual({});
			throw new Error("offline");
		}),
	).rejects.toThrow("offline");
});

test("a late snapshot from a signed-out terminal cannot restore or overwrite scrollback", async () => {
	const oldView = createWarmTerminalWriter();
	const snapshot = { data: "private", epoch: null, seq: 1 };
	await signOutOfAccount(new QueryClient(), async () => {
		oldView("late", snapshot);
	});
	expect(readWarmTerminal("late")).toBeNull();
	const newView = createWarmTerminalWriter();
	newView("late", { ...snapshot, data: "new" });
	oldView("late", snapshot);
	expect(readWarmTerminal("late")?.data).toBe("new");
	clearWarmTerminals();
});
