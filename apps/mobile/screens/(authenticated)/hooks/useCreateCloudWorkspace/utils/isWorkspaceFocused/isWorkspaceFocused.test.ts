import { expect, test } from "bun:test";
import { isWorkspaceFocused } from "./isWorkspaceFocused";

const app = (...routes: { name: string; params?: object }[]) => ({
	index: 0,
	routes: [
		{
			name: "(authenticated)",
			state: { index: routes.length - 1, routes },
		},
	],
});
const home = { name: "(home)/index" };
const workspace = { name: "workspace/[id]/index", params: { id: "w1" } };

test("the workspace or one of its sheets is in front", () => {
	expect(isWorkspaceFocused(app(home, workspace), "w1")).toBe(true);
	expect(
		isWorkspaceFocused(
			app(home, workspace, {
				name: "workspace/[id]/actions",
				params: { id: "w1" },
			}),
			"w1",
		),
	).toBe(true);
});

test("another screen or another workspace is in front", () => {
	expect(isWorkspaceFocused(app(workspace, home), "w1")).toBe(false);
	expect(isWorkspaceFocused(app(home, workspace), "w2")).toBe(false);
	expect(isWorkspaceFocused(undefined, "w1")).toBe(false);
});
