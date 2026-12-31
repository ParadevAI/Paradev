import { expect, test } from "bun:test";
import { toolCall } from "../../../../fixtures";
import { toolTitle } from "./toolTitle";

const shell = (command: string, title = command) =>
	toolCall("tool", { title, toolKind: "execute", rawInput: { command } });

test("a shell command that only reads is titled as that read", () => {
	expect(toolTitle(shell("cat package.json"))).toEqual({
		kind: "intent",
		intent: { verb: "read", path: "package.json" },
	});
});

test("a command loses its shell wrapper and a description stays", () => {
	expect(toolTitle(shell("/bin/zsh -lc 'bun test'"))).toEqual({
		kind: "text",
		text: "bun test",
	});
	expect(toolTitle(shell("bun test", "Run the unit tests"))).toEqual({
		kind: "text",
		text: "Run the unit tests",
	});
});

test("an edit of one file is titled by that file", () => {
	const edit = toolCall("tool", {
		title: "Write /repo/src/login.ts",
		toolKind: "edit",
		content: [
			{ type: "diff", path: "/repo/src/login.ts", oldText: null, newText: "a" },
		],
	});
	expect(toolTitle(edit)).toMatchObject({
		kind: "change",
		change: { kind: "added", name: "login.ts" },
	});
});
