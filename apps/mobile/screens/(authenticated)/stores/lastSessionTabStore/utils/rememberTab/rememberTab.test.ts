import { expect, test } from "bun:test";
import { rememberTab } from "./rememberTab";

const empty = { tabByWorkspace: {}, kindByWorkspace: {} };

test("a tab keeps its kind until another tab of unknown kind replaces it", () => {
	const seen = rememberTab(empty, "w1", "chat-1", "chat", 100);
	const reopened = rememberTab(seen, "w1", "chat-1", null, 100);
	const switched = rememberTab(reopened, "w1", "term-1", null, 100);

	expect(reopened.kindByWorkspace).toEqual({ w1: "chat" });
	expect(switched).toEqual({
		tabByWorkspace: { w1: "term-1" },
		kindByWorkspace: {},
	});
});

test("evicting a workspace drops its kind too", () => {
	let state = rememberTab(empty, "w1", "chat-1", "chat", 1);
	state = rememberTab(state, "w2", "term-1", "terminal", 1);

	expect(state).toEqual({
		tabByWorkspace: { w2: "term-1" },
		kindByWorkspace: { w2: "terminal" },
	});
});
