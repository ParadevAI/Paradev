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
	expect(workspacePluginAccess(sandbox, "creator", "viewer", true)).toBe(
		"owner",
	);
	expect(workspacePluginAccess(sandbox, "creator", "creator", true)).toBe(
		"self",
	);
	expect(
		workspacePluginAccess(
			{ ...sandbox, kind: "local" },
			undefined,
			"viewer",
			true,
		),
	).toBe("self");
});
test("withholds personal actions until workspace and identity resolve", () => {
	expect(
		workspacePluginAccess({ status: "loading" }, undefined, "viewer", true),
	).toBe("pending");
	expect(workspacePluginAccess(sandbox, undefined, "viewer", true)).toBe(
		"pending",
	);
	expect(workspacePluginAccess(sandbox, "creator", undefined, true)).toBe(
		"pending",
	);
});

test("a workspace restriction requires a known allowlist and respects marketplace identity", () => {
	expect(environmentBlocks(null, "mail")).toBe(false);
	expect(environmentBlocks([], "mail")).toBe(true);
	expect(environmentBlocks(["mail@work"], "mail", "work")).toBe(false);
	expect(environmentBlocks(["mail@work"], "mail")).toBe(true);
	expect(environmentBlocks(["mail@work"], "mail", "personal")).toBe(true);
	expect(environmentBlocks(["mailing@work"], "mail")).toBe(true);
});

test("a sandbox owner cannot manage plugins until its policy is available", () => {
	expect(workspacePluginAccess(sandbox, "creator", "creator", false)).toBe(
		"pending",
	);
	expect(workspacePluginAccess(sandbox, "creator", "creator", true)).toBe(
		"self",
	);
});
