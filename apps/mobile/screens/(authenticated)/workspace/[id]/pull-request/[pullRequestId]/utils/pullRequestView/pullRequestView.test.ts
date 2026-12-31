import { expect, test } from "bun:test";
import { pullRequestView } from "./pullRequestView";

const state = {
	hasDetail: false,
	isLoading: false,
	access: null,
	pullNumber: 1,
	hasNoRepo: false,
};

test("a failed poll keeps the loaded pull request", () => {
	expect(pullRequestView({ ...state, hasDetail: true })).toBe("content");
});

test("an unreachable host or API is a failure, not a missing pull request", () => {
	expect(pullRequestView(state)).toBe("failed");
	expect(pullRequestView({ ...state, isLoading: true })).toBe("loading");
	expect(pullRequestView({ ...state, pullNumber: null })).toBe("gone");
});

test("GitHub refusing access replaces what was loaded", () => {
	expect(
		pullRequestView({ ...state, hasDetail: true, access: "no-access" }),
	).toBe("no-access");
});

test("a project that is not on GitHub has no pull request to try again for", () => {
	const noRepo = { ...state, hasNoRepo: true };
	expect(pullRequestView(noRepo)).toBe("gone");
	expect(pullRequestView({ ...noRepo, isLoading: true })).toBe("loading");
});
