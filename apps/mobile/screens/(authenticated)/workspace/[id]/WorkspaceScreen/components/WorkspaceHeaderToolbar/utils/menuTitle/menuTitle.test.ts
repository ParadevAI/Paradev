import { expect, test } from "bun:test";
import { menuTitle } from "./menuTitle";

test("keeps a short title", () => {
	expect(menuTitle("claude")).toBe("claude");
});

test("cuts a long title to one line with an ellipsis", () => {
	expect(menuTitle("Workspace migration and mobile fixes")).toBe(
		"Workspace mig…",
	);
});

test("joins lines and drops the space before the ellipsis", () => {
	expect(menuTitle("Fix the\nmobile header")).toBe("Fix the mobil…");
});

test("does not split an emoji", () => {
	expect(menuTitle("🚀".repeat(20))).toBe(`${"🚀".repeat(13)}…`);
});

test("shows only the folder of a shell's user@host:path title", () => {
	expect(menuTitle("ubuntu@b20271e6-0c7:/workspace")).toBe("workspace");
	expect(menuTitle("me@mac:~/code/paradev")).toBe("paradev");
	expect(menuTitle("me@mac:~")).toBe("~");
	expect(menuTitle("me@mac:/")).toBe("/");
});

test("keeps a title that is not a shell prompt", () => {
	expect(menuTitle("vim a@b:c d")).toBe("vim a@b:c d");
});
