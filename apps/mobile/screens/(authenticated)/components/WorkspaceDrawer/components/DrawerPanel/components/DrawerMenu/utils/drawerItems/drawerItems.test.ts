import { describe, expect, it } from "bun:test";
import type { DrawerWorkspace } from "../../DrawerMenu.types";
import { drawerItems } from "./drawerItems";

const workspace = (id: string, pinned = false): DrawerWorkspace => ({
	id,
	name: id,
	detail: "",
	avatar: { name: id, iconUrl: null },
	attention: null,
	creating: false,
	lastActiveAt: null,
	unreachable: false,
	pinned,
});

const kinds = (workspaces: DrawerWorkspace[]) =>
	drawerItems(workspaces, "Pinned").map((item) =>
		item.kind === "workspace" ? item.workspace.id : item.kind,
	);

describe("drawerItems", () => {
	it("lists unpinned workspaces with no label or divider", () => {
		expect(kinds([workspace("a"), workspace("b")])).toEqual(["a", "b"]);
	});

	it("puts pinned workspaces under a label, then a divider, then the rest", () => {
		expect(kinds([workspace("a", true), workspace("b")])).toEqual([
			"label",
			"a",
			"divider",
			"b",
		]);
	});

	it("draws no divider when every workspace is pinned", () => {
		expect(kinds([workspace("a", true)])).toEqual(["label", "a"]);
	});
});
