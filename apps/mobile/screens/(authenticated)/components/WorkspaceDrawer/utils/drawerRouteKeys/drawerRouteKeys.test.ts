import { describe, expect, it } from "bun:test";
import { drawerRouteKeys } from "./drawerRouteKeys";

const WORKSPACE = "workspace/[id]/index";

const keys = (routes: { key: string; name: string; presentation?: string }[]) =>
	drawerRouteKeys(
		routes,
		(key) => routes.find((route) => route.key === key)?.presentation,
		WORKSPACE,
	);

describe("drawerRouteKeys", () => {
	it("offers the drawer on a workspace above Home", () => {
		expect(
			keys([
				{ key: "home", name: "(home)/index" },
				{ key: "ws", name: WORKSPACE },
			]),
		).toEqual(["ws"]);
	});

	it("keeps offering it on a workspace under a sheet", () => {
		expect(
			keys([
				{ key: "home", name: "(home)/index" },
				{ key: "ws", name: WORKSPACE },
				{ key: "sheet", name: "(home)/search", presentation: "formSheet" },
			]),
		).toEqual(["ws"]);
	});

	it("does not offer it on a workspace opened above a sheet", () => {
		expect(
			keys([
				{ key: "home", name: "(home)/index" },
				{ key: "sheet", name: "(home)/search", presentation: "formSheet" },
				{ key: "ws", name: WORKSPACE },
			]),
		).toEqual([]);
	});
});
