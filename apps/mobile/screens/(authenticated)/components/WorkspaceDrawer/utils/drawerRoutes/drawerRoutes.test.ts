import { describe, expect, it } from "bun:test";
import { drawerRoutes } from "./drawerRoutes";

const WORKSPACE = "workspace/[id]/index";

type Route = {
	key: string;
	name: string;
	presentation?: string;
	params?: object;
};

const resolve = (routes: Route[], focusedIndex = routes.length - 1) =>
	drawerRoutes(
		routes,
		focusedIndex,
		(key) => routes.find((route) => route.key === key)?.presentation,
		WORKSPACE,
	);

const home: Route = { key: "home", name: "(home)/index" };
const workspace: Route = { key: "ws", name: WORKSPACE, params: { id: "w1" } };
const sheet: Route = {
	key: "sheet",
	name: "(home)/search",
	presentation: "formSheet",
};

describe("drawerRoutes", () => {
	it("offers the drawer on a workspace above Home", () => {
		expect(resolve([home, workspace])).toEqual({
			routeKeys: ["ws"],
			activeWorkspaceId: "w1",
		});
	});

	it("keeps the workspace's menu button under a sheet, with no active workspace", () => {
		expect(resolve([home, workspace, sheet])).toEqual({
			routeKeys: ["ws"],
			activeWorkspaceId: null,
		});
	});

	it("does not offer it on a workspace opened above a sheet", () => {
		expect(resolve([home, sheet, workspace])).toEqual({
			routeKeys: [],
			activeWorkspaceId: null,
		});
	});

	it("has no active workspace on Home", () => {
		expect(resolve([home]).activeWorkspaceId).toBeNull();
	});
});
