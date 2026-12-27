import { expect, test } from "bun:test";
import { workspacePluginAccess } from "./workspacePluginAccess";

const sandbox = {
	status: "ready",
	kind: "sandbox",
	hostId: "cloud",
	url: "https://example.test",
	desktopUrl: null,
	provisioning: false,
} as const;
test("a shared sandbox uses its creator's plugin credentials", () => {
	expect(workspacePluginAccess(sandbox, "creator", "viewer")).toBe("owner");
	expect(workspacePluginAccess(sandbox, "creator", "creator")).toBe("self");
	expect(
		workspacePluginAccess({ ...sandbox, kind: "local" }, undefined, "viewer"),
	).toBe("self");
});
test("withholds personal actions until workspace and identity resolve", () => {
	expect(
		workspacePluginAccess({ status: "loading" }, undefined, "viewer"),
	).toBe("pending");
	expect(workspacePluginAccess(sandbox, undefined, "viewer")).toBe("pending");
	expect(workspacePluginAccess(sandbox, "creator", undefined)).toBe("pending");
});
