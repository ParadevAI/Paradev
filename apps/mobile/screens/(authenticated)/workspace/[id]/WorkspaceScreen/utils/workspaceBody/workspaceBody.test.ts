import { expect, test } from "bun:test";
import { workspaceBody } from "./workspaceBody";

test("the first body that can show wins, so a chat or a wait is never the terminal", () => {
	const none = {
		incompatible: false,
		launch: false,
		chat: false,
		storedChat: false,
		pending: false,
		terminal: false,
	};
	expect(workspaceBody(none)).toBe("other");
	expect(workspaceBody({ ...none, terminal: true })).toBe("terminal");
	expect(workspaceBody({ ...none, pending: true, terminal: true })).toBe(
		"pending",
	);
	expect(workspaceBody({ ...none, storedChat: true, terminal: true })).toBe(
		"stored-chat",
	);
	expect(workspaceBody({ ...none, chat: true, storedChat: true })).toBe("chat");
	expect(workspaceBody({ ...none, launch: true, terminal: true })).toBe(
		"launch",
	);
	expect(workspaceBody({ ...none, incompatible: true, launch: true })).toBe(
		"incompatible",
	);
});
