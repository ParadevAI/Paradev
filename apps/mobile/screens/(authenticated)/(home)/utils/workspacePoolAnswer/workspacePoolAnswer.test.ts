import { expect, test } from "bun:test";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import { workspacePoolAnswer } from "./workspacePoolAnswer";

const LOADED = { isLoading: false, isLoadingError: false };
const ROSTER_FAILED = { isLoading: false, isLoadingError: true };
const EMPTY = { workspaces: [], isReady: true, failed: false };
const HOST_FAILED = { workspaces: [], isReady: true, failed: true };
const HOST_PENDING = { workspaces: [], isReady: false, failed: false };

const pool = (overrides: Partial<Parameters<typeof workspacePoolAnswer>[0]>) =>
	workspacePoolAnswer({
		roster: LOADED,
		cloud: null,
		hosts: [],
		presenceStatus: "ready",
		...overrides,
	});

test("Home does not call the list empty when the machines or Cloud could not be read", () => {
	expect(pool({ roster: ROSTER_FAILED })).toBe("failed");
	expect(pool({ cloud: { isReady: true, failed: true } })).toBe("failed");
	expect(pool({ cloud: { isReady: true, failed: false } })).toBe("answered");
});

test("Search says loading or failed for an online host that has not listed its workspaces", () => {
	const online = (state: typeof EMPTY) =>
		pool({ hosts: [{ isOnline: true, state }] });
	expect(online(HOST_PENDING)).toBe("loading");
	expect(online(HOST_FAILED)).toBe("failed");
	expect(online(EMPTY)).toBe("answered");
});

test("Search waits for presence, and a host with saved rows needs no answer", () => {
	const offline = { isOnline: false, state: HOST_PENDING };
	expect(pool({ hosts: [offline], presenceStatus: "pending" })).toBe("loading");
	expect(pool({ hosts: [offline], presenceStatus: "unavailable" })).toBe(
		"failed",
	);
	expect(pool({ hosts: [offline] })).toBe("answered");
	const saved = {
		...HOST_FAILED,
		workspaces: [{ id: "saved" } as HostWorkspaceItem],
	};
	expect(pool({ hosts: [{ isOnline: true, state: saved }] })).toBe("answered");
});
