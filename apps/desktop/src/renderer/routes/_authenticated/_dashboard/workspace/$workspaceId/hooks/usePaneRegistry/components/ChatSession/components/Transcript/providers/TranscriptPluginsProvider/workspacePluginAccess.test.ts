import { expect, test } from "bun:test";
import {
	environmentBlocks,
	workspacePluginAccess,
} from "./workspacePluginAccess";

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

test("a workspace restriction requires a known allowlist and respects marketplace identity", () => {
	expect(environmentBlocks(null, "mail")).toBe(false);
	expect(environmentBlocks([], "mail")).toBe(true);
	expect(environmentBlocks(["mail@work"], "mail")).toBe(false);
	expect(environmentBlocks(["mail@work"], "mail", "personal")).toBe(true);
	expect(environmentBlocks(["mailing@work"], "mail")).toBe(true);
});
