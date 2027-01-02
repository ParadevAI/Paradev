import { describe, expect, it, mock } from "bun:test";
import {
	syncWorkspaceWatches,
	type WorkspaceWatch,
} from "./syncWorkspaceWatches";

function setup() {
	const watches = new Map<string, WorkspaceWatch>();
	const hosts = new Map<string, { hostId: string; url: string | null }>();
	const stops = new Map<string, ReturnType<typeof mock>>();
	const watch = mock((url: string, workspaceId: string) => {
		const stop = mock(() => {});
		stops.set(`${workspaceId}@${url}`, stop);
		return stop;
	});
	const sync = (ids: string[]) =>
		syncWorkspaceWatches(
			watches,
			new Set(ids),
			(id) => hosts.get(id) ?? null,
			watch,
		);
	return { hosts, stops, sync, watch, watches };
}

describe("syncWorkspaceWatches", () => {
	it("watches a workspace while it has a live runtime and stops after the last one", () => {
		const { hosts, stops, sync, watch, watches } = setup();
		hosts.set("ws-1", { hostId: "host-1", url: "http://host-1" });

		sync(["ws-1"]);
		sync(["ws-1"]);
		expect(watch).toHaveBeenCalledTimes(1);
		expect(watch).toHaveBeenCalledWith("http://host-1", "ws-1");

		sync([]);
		expect(stops.get("ws-1@http://host-1")).toHaveBeenCalledTimes(1);
		expect(watches.size).toBe(0);
	});

	it("does not watch a workspace on a sandbox host", () => {
		const { hosts, sync, watch, watches } = setup();
		hosts.set("ws-1", { hostId: "sandbox", url: null });

		sync(["ws-1"]);

		expect(watch).not.toHaveBeenCalled();
		expect(watches.get("ws-1")?.url).toBeNull();
	});

	it("moves the watch when the host URL changes", () => {
		const { hosts, stops, sync, watch } = setup();
		hosts.set("ws-1", { hostId: "host-1", url: "http://old" });
		sync(["ws-1"]);

		hosts.set("ws-1", { hostId: "host-1", url: "http://new" });
		sync(["ws-1"]);

		expect(stops.get("ws-1@http://old")).toHaveBeenCalledTimes(1);
		expect(watch).toHaveBeenLastCalledWith("http://new", "ws-1");
	});
});
