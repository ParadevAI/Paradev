import { expect, test } from "bun:test";
import { pathInWorktree } from "./pathInWorktree";

test("only a path inside the worktree is shortened", () => {
	expect(pathInWorktree("/repo/src/app.ts", "/repo")).toBe("src/app.ts");
	expect(pathInWorktree("/repo/src/app.ts", "/repo/")).toBe("src/app.ts");
	expect(pathInWorktree("C:\\repo\\app.ts", "C:\\repo")).toBe("app.ts");
	expect(pathInWorktree("/repo-2/a.log", "/repo")).toBe("/repo-2/a.log");
	expect(pathInWorktree("/repo/src/app.ts", null)).toBe("/repo/src/app.ts");
	expect(pathInWorktree("src/app.ts", "/repo")).toBe("src/app.ts");
});
