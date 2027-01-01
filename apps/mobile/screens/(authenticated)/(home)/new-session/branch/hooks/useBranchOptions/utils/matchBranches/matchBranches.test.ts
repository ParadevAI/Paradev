import { expect, test } from "bun:test";
import { matchBranches } from "./matchBranches";

const page = {
	defaultBranch: "main",
	items: ["main", "feat/Login", "feat/logout", "fix/relay"].map((name) => ({
		name,
	})),
};

test("the default branch is named once, apart from the rest", () => {
	expect(matchBranches(page, "", 50)).toEqual({
		defaultBranch: "main",
		branches: ["feat/Login", "feat/logout", "fix/relay"],
	});
});

test("a search ignores case, hides a default that does not match, and runs before the limit", () => {
	expect(matchBranches(page, "LOG", 50)).toEqual({
		defaultBranch: null,
		branches: ["feat/Login", "feat/logout"],
	});
	expect(matchBranches(page, "relay", 1).branches).toEqual(["fix/relay"]);
});
