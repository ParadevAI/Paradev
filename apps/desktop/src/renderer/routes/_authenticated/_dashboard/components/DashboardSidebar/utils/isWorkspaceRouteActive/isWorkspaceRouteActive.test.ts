import { describe, expect, it } from "bun:test";
import { isWorkspaceRouteActive } from "./isWorkspaceRouteActive";

function state(pathname: string, resolvedPathname?: string) {
	return {
		isLoading: resolvedPathname !== undefined,
		location: { pathname },
		resolvedLocation: resolvedPathname
			? { pathname: resolvedPathname }
			: undefined,
	} as Parameters<typeof isWorkspaceRouteActive>[0];
}

describe("isWorkspaceRouteActive", () => {
	it("matches the workspace route and its child routes", () => {
		expect(isWorkspaceRouteActive(state("/workspace/a"), "a")).toBe(true);
		expect(isWorkspaceRouteActive(state("/workspace/a/files"), "a")).toBe(true);
	});

	it("does not match a workspace whose id only shares a prefix", () => {
		expect(isWorkspaceRouteActive(state("/workspace/ab"), "a")).toBe(false);
	});

	it("matches the page on screen while a navigation loads", () => {
		const loading = state("/workspace/b", "/workspace/a");
		expect(isWorkspaceRouteActive(loading, "a")).toBe(true);
		expect(isWorkspaceRouteActive(loading, "b")).toBe(false);
	});
});
